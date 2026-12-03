import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { MARKET_DATA_CACHE_TTL } from '../shared/marketDataConfig.js'
import { calculateTechnicalIndicators } from '../src/analytics/technicalIndicators.js'
import { analyzeMarket } from '../src/analytics/marketAnalysis.js'
import { calculateFinancialMetrics, compareComparablePeriods, calculateTtmMetrics } from '../src/analytics/financialMetrics.js'
import { normalizeSecCompanyFacts, normalizeSecTickerDirectory, padCik } from './secEdgarProvider.js'

const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1'
const ALPACA_BASE_URL = 'https://data.alpaca.markets/v2'
const ALPACA_ASSETS_URL = 'https://paper-api.alpaca.markets/v2/assets'
const CACHE_TYPES = Object.freeze({
  search: 'search',
  quote: 'quote',
  profile: 'companyProfile',
  fundamentals: 'fundamentals',
  earnings: 'earnings',
  financials: 'financials',
  secTickerDirectory: 'secTickerDirectory',
  secCompanyFacts: 'secCompanyFacts',
  secSubmissions: 'secSubmissions',
  news: 'news',
  analystData: 'analystData',
  coverage: 'coverage',
  symbolDirectory: 'symbolDirectory',
  marketStatus: 'marketStatus',
})
const HISTORY_RANGES = Object.freeze({
  '1D': { timeframe: '5Min', days: 1, cacheType: 'alpacaIntradayPrices' },
  '1W': { timeframe: '15Min', days: 7, cacheType: 'alpacaIntradayPrices' },
  '1M': { timeframe: '1Hour', days: 31, cacheType: 'alpacaIntradayPrices' },
  '3M': { timeframe: '1Day', days: 92, cacheType: 'alpacaDailyPrices' },
  '6M': { timeframe: '1Day', days: 183, cacheType: 'alpacaDailyPrices' },
  '1Y': { timeframe: '1Day', days: 366, cacheType: 'alpacaDailyPrices' },
  '5Y': { timeframe: '1Week', days: 1827, cacheType: 'alpacaDailyPrices' },
})
const MAX_BACKOFF_MS = 60_000
const MAX_CACHE_ENTRIES = 500
const MAX_REQUESTS_PER_MINUTE = 50
const MAX_ALPACA_REQUESTS_PER_MINUTE = 180
const MARKET_GET_ROUTES = new Set([
  '/api/market/search',
  '/api/market/status',
  '/api/market/universe',
  '/api/market/universe/enrich',
  '/api/market/quote',
  '/api/market/profile',
  '/api/market/fundamentals',
  '/api/market/earnings',
  '/api/market/analyst',
  '/api/market/coverage',
  '/api/market/financials',
  '/api/market/news',
  '/api/market/analyst',
  '/api/market/coverage',
  '/api/market/history',
])

function jsonResponse(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  response.end(JSON.stringify(body))
}

function allowedMethods(pathname) {
  if (MARKET_GET_ROUTES.has(pathname)) return ['GET']
  if (pathname === '/api/screener/run') return ['POST']
  const sessionRoute = pathname.match(/^\/api\/screener\/session\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(next|resume|cancel)|\/page\/(\d+))?$/i)
  if (!sessionRoute) return null
  if (sessionRoute[2] !== undefined) return ['GET']
  if (sessionRoute[1]) return ['POST']
  return ['DELETE']
}

function validSymbol(value) {
  return typeof value === 'string' && /^[A-Z][A-Z0-9.-]{0,9}$/.test(value)
}

function buildEndpoint(path, params) {
  const url = new URL(`${FINNHUB_BASE_URL}${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
  }
  return url
}

function buildAlpacaEndpoint(symbol, params) {
  const url = new URL(`${ALPACA_BASE_URL}/stocks/${encodeURIComponent(symbol)}/bars`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
  }
  return url
}

function normalizeAlpacaBars(bars) {
  if (!Array.isArray(bars)) return []
  return bars.map((bar) => ({
    timestamp: typeof bar?.t === 'string' && Number.isFinite(Date.parse(bar.t))
      ? new Date(bar.t).toISOString()
      : null,
    open: Number.isFinite(bar?.o) ? bar.o : null,
    high: Number.isFinite(bar?.h) ? bar.h : null,
    low: Number.isFinite(bar?.l) ? bar.l : null,
    close: Number.isFinite(bar?.c) ? bar.c : null,
    volume: Number.isFinite(bar?.v) && bar.v >= 0 ? bar.v : null,
  })).filter((bar) => (
    bar.timestamp !== null
    && bar.open !== null
    && bar.high !== null
    && bar.low !== null
    && bar.close !== null
    && bar.volume !== null
    && bar.high >= Math.max(bar.open, bar.close)
    && bar.low <= Math.min(bar.open, bar.close)
  )).sort((left, right) => Date.parse(left.timestamp) - Date.parse(right.timestamp))
}

export function createMarketApiServer({
  apiKey = process.env.FINNHUB_API_KEY,
  alpacaApiKey = process.env.ALPACA_API_KEY,
  alpacaSecretKey = process.env.ALPACA_SECRET_KEY,
  secContactEmail = process.env.SEC_CONTACT_EMAIL,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  const cache = new Map()
  const inFlight = new Map()
  const screeningSessions = new Map()
  let screeningRunReservations = 0
  const requestTimes = []
  let blockedUntil = 0
  let failureCount = 0
  const alpacaRequestTimes = []
  let alpacaBlockedUntil = 0
  let alpacaFailureCount = 0
  let secNextRequestAt = 0
  let secBlockedUntil = 0
  let secFailureCount = 0

  async function fetchSecJson(url) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(secContactEmail ?? '').trim())) {
      const error = new Error('SEC financial data requires a valid server-side SEC_CONTACT_EMAIL.')
      error.code = 'PROVIDER_NOT_CONFIGURED'
      error.status = 503
      throw error
    }
    if (secBlockedUntil > now()) {
      const error = new Error('SEC EDGAR is temporarily rate limited. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }
    const scheduledAt = Math.max(now(), secNextRequestAt)
    secNextRequestAt = scheduledAt + 250
    const delay = scheduledAt - now()
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))

    let response
    try {
      response = await fetchImpl(url, {
        headers: {
          'User-Agent': `MarketPilot/1.0 (${String(secContactEmail).trim()})`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      const error = new Error('SEC EDGAR could not be reached.')
      error.code = 'UPSTREAM_UNAVAILABLE'
      error.status = 502
      throw error
    }
    if (response.status === 403 || response.status === 429) {
      secFailureCount += 1
      const retryAfter = Number(response.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, MAX_BACKOFF_MS)
        : Math.min(1000 * (2 ** (secFailureCount - 1)), MAX_BACKOFF_MS)
      secBlockedUntil = now() + backoff
      const error = new Error(response.status === 429
        ? 'SEC EDGAR rate limit reached. Please wait before retrying.'
        : 'SEC EDGAR denied the request. Verify the configured User-Agent and fair-access policy.')
      error.code = response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_FORBIDDEN'
      error.status = response.status
      throw error
    }
    if (!response.ok) {
      const error = new Error('SEC EDGAR returned an unsuccessful response.')
      error.code = 'UPSTREAM_ERROR'
      error.status = 502
      throw error
    }
    secFailureCount = 0
    secBlockedUntil = 0
    try {
      return await response.json()
    } catch {
      const error = new Error('SEC EDGAR returned an invalid JSON response.')
      error.code = 'INVALID_PROVIDER_RESPONSE'
      error.status = 502
      throw error
    }
  }

  async function getSecFinancials(symbol, period) {
    let directory
    try {
      directory = await cachedFetch(
        'secTickerDirectory',
        CACHE_TYPES.secTickerDirectory,
        async () => normalizeSecTickerDirectory(await fetchSecJson('https://www.sec.gov/files/company_tickers_exchange.json')),
      )
    } catch (error) {
      error.secStage = 'ticker-directory'
      throw error
    }
    const mapping = directory.data.find((item) => item.ticker === symbol)
    if (!mapping) {
      const error = new Error('The SEC ticker directory does not contain this symbol.')
      error.code = 'SEC_CIK_NOT_FOUND'
      error.status = 404
      throw error
    }
    const cik = padCik(mapping.cik)
    let latestAnnualAccession = null
    let latestQuarterAccession = null
    try {
      const submissions = await cachedFetch(
        `secSubmissions:${cik}`,
        CACHE_TYPES.secSubmissions,
        () => fetchSecJson(`https://data.sec.gov/submissions/CIK${cik}.json`),
      )
      const recent = submissions.data?.filings?.recent ?? submissions.data?.recent ?? null
      if (recent && Array.isArray(recent.form) && Array.isArray(recent.accessionNumber)) {
        for (let index = 0; index < recent.form.length; index += 1) {
          const form = String(recent.form[index] ?? '').toUpperCase()
          if (!latestAnnualAccession && /^10-K\/?A?$/.test(form)) {
            latestAnnualAccession = recent.accessionNumber[index] ?? null
          }
          if (!latestQuarterAccession && /^10-Q\/?A?$/.test(form)) {
            latestQuarterAccession = recent.accessionNumber[index] ?? null
          }
          if (latestAnnualAccession && latestQuarterAccession) break
        }
      }
    } catch {
      latestAnnualAccession = null
    }
    const facts = await cachedFetch(
      `secCompanyFacts:${cik}:${latestAnnualAccession ?? 'unknown'}:${latestQuarterAccession ?? 'unknown'}:v3`,
      CACHE_TYPES.secCompanyFacts,
      () => fetchSecJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`),
    )
    const normalized = normalizeSecCompanyFacts(facts.data)
    const data = period === 'quarterly' ? normalized.quarterly : normalized.annual
    if (data.length === 0) {
      const error = new Error(`SEC reported ${period} financial statements are not available for this symbol.`)
      error.code = 'SEC_DATA_UNAVAILABLE'
      error.status = 404
      throw error
    }
    return {
      data,
      metadata: {
        provider: 'SEC EDGAR',
        sourceType: 'reported filing',
        ticker: symbol,
        companyName: mapping.companyName,
        cik,
        timestamp: facts.metadata.timestamp,
        stale: facts.metadata.stale || directory.metadata.stale,
        warning: facts.metadata.warning ?? directory.metadata.warning ?? null,
        cacheTimestamp: facts.metadata.timestamp,
        normalizedSchemaVersion: 3,
        latestAnnualAccession: normalized.annual?.[0]?.accessionNumber ?? null,
        latestAnnualDate: normalized.annual?.[0]?.filedAt ?? null,
        latestQuarterAccession: normalized.quarterly?.[0]?.accessionNumber ?? null,
        latestQuarterDate: normalized.quarterly?.[0]?.filedAt ?? null,
        fetchedAt: facts.metadata.timestamp,
      },
    }
  }

  async function fetchFinnhub(path, params) {
    if (!apiKey) {
      const error = new Error('Market data provider is not configured on the server.')
      error.code = 'PROVIDER_NOT_CONFIGURED'
      error.status = 503
      throw error
    }
    if (blockedUntil > now()) {
      const error = new Error('The market-data provider is temporarily rate limited. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }
    while (requestTimes.length && requestTimes[0] <= now() - 60_000) requestTimes.shift()
    if (requestTimes.length >= MAX_REQUESTS_PER_MINUTE) {
      blockedUntil = requestTimes[0] + 60_000
      const error = new Error('MarketPilot has reached its provider request budget. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }

    let response
    requestTimes.push(now())
    try {
      response = await fetchImpl(buildEndpoint(path, params), {
        headers: { 'X-Finnhub-Token': apiKey },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      failureCount += 1
      blockedUntil = now() + Math.min(1000 * (2 ** (failureCount - 1)), MAX_BACKOFF_MS)
      const error = new Error('The market-data provider could not be reached.')
      error.code = 'UPSTREAM_UNAVAILABLE'
      error.status = 502
      throw error
    }

    if (response.status === 429) {
      const retryAfterSeconds = Number(response.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.min(retryAfterSeconds * 1000, MAX_BACKOFF_MS)
        : Math.min(1000 * (2 ** failureCount), MAX_BACKOFF_MS)
      failureCount += 1
      blockedUntil = now() + backoff
      const error = new Error('The market-data provider rate limit has been reached. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }

    if (!response.ok) {
      if (response.status >= 500) {
        failureCount += 1
        blockedUntil = now() + Math.min(1000 * (2 ** (failureCount - 1)), MAX_BACKOFF_MS)
      }
      const error = new Error(response.status === 403
        ? 'This data is unavailable for the current provider entitlement.'
        : 'The market-data provider rejected the request.')
      error.code = response.status === 403 ? 'DATA_UNAVAILABLE' : 'UPSTREAM_ERROR'
      error.status = response.status === 403 ? 403 : 502
      throw error
    }

    failureCount = 0
    blockedUntil = 0
    try {
      return await response.json()
    } catch {
      const error = new Error('The market-data provider returned an invalid response.')
      error.code = 'INVALID_PROVIDER_RESPONSE'
      error.status = 502
      throw error
    }
  }

  async function fetchAlpacaBars(symbol, rangeConfig, start, end) {
    if (!alpacaApiKey || !alpacaSecretKey) {
      const error = new Error('Alpaca market data is not configured on the server.')
      error.code = 'PROVIDER_NOT_CONFIGURED'
      error.status = 503
      throw error
    }
    if (alpacaBlockedUntil > now()) {
      const error = new Error('Alpaca market data is temporarily rate limited. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }
    while (alpacaRequestTimes.length && alpacaRequestTimes[0] <= now() - 60_000) alpacaRequestTimes.shift()
    if (alpacaRequestTimes.length >= MAX_ALPACA_REQUESTS_PER_MINUTE) {
      alpacaBlockedUntil = alpacaRequestTimes[0] + 60_000
      const error = new Error('MarketPilot has reached its Alpaca request budget. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }

    alpacaRequestTimes.push(now())
    let response
    try {
      response = await fetchImpl(buildAlpacaEndpoint(symbol, {
        timeframe: rangeConfig.timeframe,
        start,
        end,
        limit: 10_000,
        adjustment: 'split',
        feed: 'iex',
        sort: 'asc',
      }), {
        headers: {
          'APCA-API-KEY-ID': alpacaApiKey,
          'APCA-API-SECRET-KEY': alpacaSecretKey,
        },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      alpacaFailureCount += 1
      alpacaBlockedUntil = now() + Math.min(1000 * (2 ** (alpacaFailureCount - 1)), MAX_BACKOFF_MS)
      const error = new Error('Alpaca market data could not be reached.')
      error.code = 'UPSTREAM_UNAVAILABLE'
      error.status = 502
      throw error
    }

    if (response.status === 429) {
      const retryAfterSeconds = Number(response.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.min(retryAfterSeconds * 1000, MAX_BACKOFF_MS)
        : Math.min(1000 * (2 ** alpacaFailureCount), MAX_BACKOFF_MS)
      alpacaFailureCount += 1
      alpacaBlockedUntil = now() + backoff
      const error = new Error('Alpaca market data rate limit reached. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }

    if (!response.ok) {
      if (response.status >= 500) {
        alpacaFailureCount += 1
        alpacaBlockedUntil = now() + Math.min(1000 * (2 ** (alpacaFailureCount - 1)), MAX_BACKOFF_MS)
      }
      const error = new Error(response.status === 403
        ? 'Alpaca data is unavailable for the current market-data entitlement.'
        : 'Alpaca rejected the market-data request.')
      error.code = response.status === 403 ? 'DATA_UNAVAILABLE' : 'UPSTREAM_ERROR'
      error.status = response.status === 403 ? 403 : 502
      throw error
    }

    alpacaFailureCount = 0
    alpacaBlockedUntil = 0
    let body
    try {
      body = await response.json()
    } catch {
      const error = new Error('Alpaca returned an invalid market-data response.')
      error.code = 'INVALID_PROVIDER_RESPONSE'
      error.status = 502
      throw error
    }
    return normalizeAlpacaBars(body?.bars)
  }

  async function fetchAlpacaAssets() {
    if (!alpacaApiKey || !alpacaSecretKey) {
      const error = new Error('Alpaca market data is not configured on the server.')
      error.code = 'PROVIDER_NOT_CONFIGURED'
      error.status = 503
      throw error
    }
    if (alpacaBlockedUntil > now()) {
      const error = new Error('Alpaca market data is temporarily rate limited. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }
    while (alpacaRequestTimes.length && alpacaRequestTimes[0] <= now() - 60_000) alpacaRequestTimes.shift()
    if (alpacaRequestTimes.length >= MAX_ALPACA_REQUESTS_PER_MINUTE) {
      alpacaBlockedUntil = alpacaRequestTimes[0] + 60_000
      const error = new Error('MarketPilot has reached its Alpaca request budget. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }

    const url = new URL(ALPACA_ASSETS_URL)
    url.searchParams.set('status', 'active')
    url.searchParams.set('asset_class', 'us_equity')
    alpacaRequestTimes.push(now())
    let response
    try {
      response = await fetchImpl(url, {
        headers: {
          'APCA-API-KEY-ID': alpacaApiKey,
          'APCA-API-SECRET-KEY': alpacaSecretKey,
        },
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      alpacaFailureCount += 1
      alpacaBlockedUntil = now() + Math.min(1000 * (2 ** (alpacaFailureCount - 1)), MAX_BACKOFF_MS)
      const error = new Error('Alpaca market data could not be reached.')
      error.code = 'UPSTREAM_UNAVAILABLE'
      error.status = 502
      throw error
    }

    if (response.status === 429) {
      const retryAfterSeconds = Number(response.headers.get('retry-after'))
      const backoff = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? Math.min(retryAfterSeconds * 1000, MAX_BACKOFF_MS)
        : Math.min(1000 * (2 ** alpacaFailureCount), MAX_BACKOFF_MS)
      alpacaFailureCount += 1
      alpacaBlockedUntil = now() + backoff
      const error = new Error('Alpaca market data rate limit reached. Please wait before retrying.')
      error.code = 'RATE_LIMITED'
      error.status = 429
      throw error
    }
    if (!response.ok) {
      if (response.status >= 500) {
        alpacaFailureCount += 1
        alpacaBlockedUntil = now() + Math.min(1000 * (2 ** (alpacaFailureCount - 1)), MAX_BACKOFF_MS)
      }
      const error = new Error(response.status === 403
        ? 'This data is unavailable for the current provider entitlement.'
        : 'Alpaca rejected the market-data request.')
      error.code = response.status === 403 ? 'DATA_UNAVAILABLE' : 'UPSTREAM_ERROR'
      error.status = response.status === 403 ? 403 : 502
      throw error
    }

    alpacaFailureCount = 0
    alpacaBlockedUntil = 0
    let assets
    try {
      assets = await response.json()
    } catch {
      const error = new Error('Alpaca returned an invalid assets response.')
      error.code = 'INVALID_PROVIDER_RESPONSE'
      error.status = 502
      throw error
    }
    const exchanges = new Map([
      ['NASDAQ', 'NASDAQ'],
      ['NYSE', 'NYSE'],
      ['AMEX', 'NYSE American'],
      ['NYSE AMERICAN', 'NYSE American'],
      ['NYSEAMERICAN', 'NYSE American'],
      ['ARCA', 'NYSE ARCA'],
      ['NYSEARCA', 'NYSE ARCA'],
    ])
    return (Array.isArray(assets) ? assets : [])
      .filter((asset) => {
        const status = String(asset?.status ?? '').toLowerCase()
        const assetClass = String(asset?.class ?? asset?.asset_class ?? '').toLowerCase()
        const exchange = String(asset?.exchange ?? '').toUpperCase()
        return status === 'active'
          && assetClass === 'us_equity'
          && exchanges.has(exchange)
          && typeof asset?.symbol === 'string'
          && validSymbol(asset.symbol.toUpperCase())
      })
      .map((asset) => {
        const rawType = asset.type ?? asset.security_type ?? asset.securityType ?? null
        const type = typeof rawType === 'string'
          ? rawType.toLowerCase().includes('etf') ? 'ETF'
            : rawType.toLowerCase().includes('common') || rawType.toLowerCase() === 'stock' ? 'Common Stock'
              : rawType
          : null
        return {
          symbol: asset.symbol.toUpperCase(),
          companyName: typeof asset.name === 'string' && asset.name.trim() ? asset.name.trim() : asset.symbol.toUpperCase(),
          exchange: exchanges.get(String(asset.exchange).toUpperCase()),
          securityType: type,
          tradable: typeof asset.tradable === 'boolean' ? asset.tradable : null,
          status: 'active',
          assetClass: 'us_equity',
          currency: typeof asset.currency === 'string' && asset.currency ? asset.currency.toUpperCase() : null,
        }
      })
      .sort((left, right) => left.symbol.localeCompare(right.symbol))
  }

  async function cachedFetch(key, cacheType, fetcher) {
    const cached = cache.get(key)
    if (cached && cached.expiresAt > now()) {
      return { data: cached.data, metadata: { timestamp: cached.timestamp, stale: false } }
    }
    if (inFlight.has(key)) return inFlight.get(key)

    const pending = Promise.resolve().then(fetcher).then((data) => {
      const timestamp = new Date(now()).toISOString()
      for (const [cacheKey, entry] of cache) {
        if (entry.expiresAt <= now()) cache.delete(cacheKey)
      }
      cache.set(key, {
        data,
        timestamp,
        expiresAt: now() + MARKET_DATA_CACHE_TTL[cacheType],
      })
      while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value)
      return { data, metadata: { timestamp, stale: false } }
    }).catch((error) => {
      if (cached) {
        return {
          data: cached.data,
          metadata: {
            timestamp: cached.timestamp,
            stale: true,
            warning: error.message,
          },
        }
      }
      throw error
    }).finally(() => inFlight.delete(key))
    inFlight.set(key, pending)
    return pending
  }

  async function fetchUniverseMetrics(symbols, includeTechnical, includeEarnings, includeSec) {
    const results = []
    for (let offset = 0; offset < symbols.length; offset += 4) {
      const batch = symbols.slice(offset, offset + 4)
      const batchResults = await Promise.all(batch.map(async (symbol) => {
        try {
          const [quoteResult, fundamentalsResult] = await Promise.allSettled([
            cachedFetch(`quote:${symbol}`, CACHE_TYPES.quote, () => fetchFinnhub('/quote', { symbol })),
            cachedFetch(`fundamentals:${symbol}`, CACHE_TYPES.fundamentals, () => fetchFinnhub('/stock/metric', { symbol, metric: 'all' })),
          ])
          const quote = quoteResult.status === 'fulfilled' ? quoteResult.value : null
          const fundamentals = fundamentalsResult.status === 'fulfilled' ? fundamentalsResult.value : null
          let technical = null
          let technicalError = null
          let earnings = null
          let earningsError = null
          let secFundamentals = null
          let secMetadata = null
          let secError = null
          if (includeEarnings) {
            try {
              const earningsResult = await cachedFetch(
                `earnings:${symbol}`,
                CACHE_TYPES.earnings,
                () => fetchFinnhub('/stock/earnings', { symbol, limit: 4 }),
              )
              earnings = earningsResult.data
            } catch (error) {
              earningsError = {
                code: error.code ?? 'MARKET_DATA_ERROR',
                message: error.message ?? 'Earnings data is unavailable.',
              }
            }
          }
          if (includeTechnical && quote && Number.isFinite(quote.data?.c)) {
            try {
              const config = HISTORY_RANGES['1Y']
              const end = new Date(now()).toISOString()
              const start = new Date(now() - config.days * 24 * 60 * 60 * 1000).toISOString()
              const bars = await cachedFetch(
                `alpacaHistory:${symbol}:1Y`,
                config.cacheType,
                () => fetchAlpacaBars(symbol, config, start, end),
              )
              const indicators = calculateTechnicalIndicators(bars.data)
              const closes = bars.data.map((bar) => bar.close)
              const periodReturn = (observations) => (
                closes.length > observations && closes.at(-observations - 1) > 0
                  ? closes.at(-1) / closes.at(-observations - 1) - 1
                  : null
              )
              technical = {
                ...indicators,
                return1m: periodReturn(21),
                return3m: periodReturn(63),
                return6m: periodReturn(126),
                return1y: periodReturn(252),
                stale: bars.metadata.stale,
              }
            } catch (error) {
              technicalError = {
                code: error.code ?? 'MARKET_DATA_ERROR',
                message: error.message ?? 'Technical data is unavailable.',
              }
            }
          }
          if (includeSec) {
            try {
              const secResult = await getSecFinancials(symbol, 'annual')
              const quarterlyResult = await getSecFinancials(symbol, 'quarterly').catch(() => null)
              const annualRows = compareComparablePeriods(secResult.data, 'annual')
              const quarterlyRows = compareComparablePeriods(quarterlyResult?.data ?? [], 'quarterly')
              const allRows = calculateFinancialMetrics([...secResult.data, ...(quarterlyResult?.data ?? [])])
              const latestAnnual = annualRows[0] ?? null
              const latestQuarter = quarterlyRows[0] ?? null
              const latest = allRows.find((row) => row.periodType === 'quarterly') ?? allRows[0] ?? null
              const ttm = calculateTtmMetrics(quarterlyResult?.data ?? [])
              const marketCap = fundamentals?.data?.metric?.marketCapitalization
              secFundamentals = {
                ...(latestAnnual?.revenueYoy != null || latestQuarter?.revenueYoy != null
                  ? { revenueGrowth: latestQuarter?.revenueYoy ?? latestAnnual?.revenueYoy } : {}),
                ...(latestAnnual?.revenueCagr3Y != null ? { revenueGrowth3Y: latestAnnual.revenueCagr3Y } : {}),
                ...(latestAnnual?.revenueCagr5Y != null ? { revenueGrowth5Y: latestAnnual.revenueCagr5Y } : {}),
                ...(latestQuarter?.dilutedEPSYoy != null || latestAnnual?.dilutedEPSYoy != null
                  ? { epsGrowth: latestQuarter?.dilutedEPSYoy ?? latestAnnual?.dilutedEPSYoy } : {}),
                ...(latestAnnual?.dilutedEPSCagr3Y != null ? { epsGrowth3Y: latestAnnual.dilutedEPSCagr3Y } : {}),
                ...(latestAnnual?.dilutedEPSCagr5Y != null ? { epsGrowth5Y: latestAnnual.dilutedEPSCagr5Y } : {}),
                ...(ttm?.freeCashFlowTtm != null || latestAnnual?.freeCashFlow != null
                  ? { freeCashFlow: ttm?.freeCashFlowTtm ?? latestAnnual.freeCashFlow } : {}),
                ...(latestQuarter?.freeCashFlowYoy != null || latestAnnual?.freeCashFlowYoy != null
                  ? { freeCashFlowGrowth: latestQuarter?.freeCashFlowYoy ?? latestAnnual?.freeCashFlowYoy } : {}),
                ...(latestQuarter?.operatingIncomeYoy != null || latestAnnual?.operatingIncomeYoy != null
                  ? { operatingIncomeGrowth: latestQuarter?.operatingIncomeYoy ?? latestAnnual?.operatingIncomeYoy } : {}),
                ...(latestQuarter?.netIncomeYoy != null || latestAnnual?.netIncomeYoy != null
                  ? { netIncomeGrowth: latestQuarter?.netIncomeYoy ?? latestAnnual?.netIncomeYoy } : {}),
                ...((ttm?.grossProfitTtm != null && ttm.revenueTtm) || latestAnnual?.grossMargin != null
                  ? { grossMargin: ttm?.grossProfitTtm != null && ttm.revenueTtm ? ttm.grossProfitTtm / ttm.revenueTtm : latestAnnual.grossMargin } : {}),
                ...((ttm?.operatingIncomeTtm != null && ttm.revenueTtm) || latestAnnual?.operatingMargin != null
                  ? { operatingMargin: ttm?.operatingIncomeTtm != null && ttm.revenueTtm ? ttm.operatingIncomeTtm / ttm.revenueTtm : latestAnnual.operatingMargin } : {}),
                ...((ttm?.netIncomeTtm != null && ttm.revenueTtm) || latestAnnual?.netMargin != null
                  ? { netMargin: ttm?.netIncomeTtm != null && ttm.revenueTtm ? ttm.netIncomeTtm / ttm.revenueTtm : latestAnnual.netMargin } : {}),
                ...(latest?.netDebt != null ? { netDebt: latest.netDebt } : {}),
                ...(latest?.currentRatio != null ? { currentRatio: latest.currentRatio } : {}),
                ...(latest?.debtEquity != null ? { debtEquity: latest.debtEquity } : {}),
                ...(latest?.cash != null ? { cash: latest.cash } : {}),
                ...(latest?.totalDebt != null ? { totalDebt: latest.totalDebt } : {}),
                ...(ttm?.roeTtm != null ? { roe: ttm.roeTtm } : {}),
                ...(ttm?.freeCashFlowTtm != null && Number.isFinite(marketCap) && marketCap > 0
                  ? { fcfYield: ttm.freeCashFlowTtm / (marketCap * 1_000_000) } : {}),
                dataSources: { reportedFinancials: 'SEC EDGAR' },
              }
              secMetadata = {
                ...secResult.metadata,
                stale: secResult.metadata.stale === true || quarterlyResult?.metadata?.stale === true,
              }
            } catch (error) {
              secError = {
                code: error.code ?? 'SEC_UNAVAILABLE',
                message: error.message ?? 'SEC financial enrichment is unavailable.',
              }
            }
          }
          return {
            symbol,
            status: quote && fundamentals ? 'evaluated' : 'unavailable',
            data: quote || fundamentals || technical ? {
              quote: quote?.data ?? null,
              fundamentals: fundamentals?.data ?? null,
              secFundamentals,
              technical,
              earnings,
            } : null,
            metadata: {
              quote: quote?.metadata ?? null,
              fundamentals: fundamentals?.metadata ?? null,
              stale: Boolean(quote?.metadata.stale || fundamentals?.metadata.stale || technical?.stale || secMetadata?.stale),
              technicalError,
              earningsError,
              sec: secMetadata,
              secError,
            },
            error: !quote || !fundamentals ? {
              code: quoteResult.status === 'rejected' ? quoteResult.reason.code
                : fundamentalsResult.status === 'rejected' ? fundamentalsResult.reason.code : 'DATA_UNAVAILABLE',
              message: 'One or more required Finnhub metrics are unavailable.',
            } : null,
          }
        } catch (error) {
          return {
            symbol,
            status: 'unavailable',
            error: {
              code: error.code ?? 'MARKET_DATA_ERROR',
              message: error.message ?? 'Market data could not be loaded.',
            },
          }
        }
      }))
      results.push(...batchResults)
    }
    return results
  }

  const SCREENING_METRICS = {
    price: { field: 'price' },
    dailyChangePercent: { field: 'dailyChangePercent' },
    marketCap: { field: 'marketCap' },
    enterpriseValue: { field: 'enterpriseValue' },
    week52Return: { field: 'week52Return' },
    distanceFrom52WeekHigh: { field: 'distanceFrom52WeekHigh' },
    distanceFrom52WeekLow: { field: 'distanceFrom52WeekLow' },
    trailingPE: { field: 'trailingPe' },
    forwardPE: { field: 'forwardPe' },
    peg: { field: 'peg' },
    priceSales: { field: 'priceSales' },
    priceBook: { field: 'priceBook' },
    evEbitda: { field: 'evEbitda' },
    earningsYield: { field: 'earningsYield' },
    revenueGrowthYoY: { field: 'revenueGrowth' },
    revenueCagr3Y: { field: 'revenueGrowth3Y' },
    revenueCagr5Y: { field: 'revenueGrowth5Y' },
    epsGrowthYoY: { field: 'epsGrowth' },
    epsCagr3Y: { field: 'epsGrowth3Y' },
    epsCagr5Y: { field: 'epsGrowth5Y' },
    operatingIncomeGrowth: { field: 'operatingIncomeGrowth' },
    netIncomeGrowth: { field: 'netIncomeGrowth' },
    fcfGrowth: { field: 'freeCashFlowGrowth' },
    grossMargin: { field: 'grossMargin' },
    operatingMargin: { field: 'operatingMargin' },
    netMargin: { field: 'netMargin' },
    roe: { field: 'roe' },
    roa: { field: 'roa' },
    roic: { field: 'roic' },
    operatingCashFlow: { field: 'operatingCashFlow' },
    freeCashFlow: { field: 'freeCashFlow' },
    fcfYield: { field: 'fcfYield' },
    cashConversion: { field: 'cashConversion' },
    cash: { field: 'cash' },
    totalDebt: { field: 'totalDebt' },
    netDebt: { field: 'netDebt' },
    netDebtEbitda: { field: 'netDebtEbitda' },
    debtEquity: { field: 'debtEquity' },
    currentRatio: { field: 'currentRatio' },
    quickRatio: { field: 'quickRatio' },
    dividendYield: { field: 'dividendYield' },
    dividendPayoutRatio: { field: 'dividendPayoutRatio' },
    dividendGrowth: { field: 'dividendGrowth5Y' },
    shareCountChange: { field: 'sharesOutstandingGrowth' },
    rsi: { field: 'rsi14' },
    relativeVolume: { field: 'relativeVolume' },
    return1M: { field: 'return1m' },
    return3M: { field: 'return3m' },
    return6M: { field: 'return6m' },
    return1Y: { field: 'return1y' },
    epsSurprise: { field: 'epsSurprisePercent' },
    revenueSurprise: { field: 'revenueSurprisePercent' },
    consecutiveEpsBeats: { field: 'epsConsecutiveBeats' },
    marketPilotSignal: { field: 'signal', state: true },
    valuationStatus: { field: 'valuationStatus', state: true },
    growthStatus: { field: 'growthStatus', state: true },
    profitabilityStatus: { field: 'profitabilityStatus', state: true },
    financialHealthStatus: { field: 'financialHealthStatus', state: true },
    momentumStatus: { field: 'momentumStatus', state: true },
    trendStatus: { field: 'trendStatus', state: true },
    riskStatus: { field: 'riskStatus', state: true },
    priceVsSma20: { field: 'priceVsSma20', state: true },
    priceVsSma50: { field: 'priceVsSma50', state: true },
    priceVsSma200: { field: 'priceVsSma200', state: true },
    sma20VsSma50: { field: 'sma20VsSma50', state: true },
    sma50VsSma200: { field: 'sma50VsSma200', state: true },
    macdState: { field: 'macdDirection', state: true },
    macdVsSignal: { field: 'macdVsSignal', state: true },
    macdDirection: { field: 'macdDirection', state: true },
    signal: { field: 'signal', state: true },
    rsi14: { field: 'rsi14' },
    return1m: { field: 'return1m' },
    return3m: { field: 'return3m' },
    return6m: { field: 'return6m' },
    return1y: { field: 'return1y' },
    revenueGrowth: { field: 'revenueGrowth' },
    revenueGrowth3Y: { field: 'revenueGrowth3Y' },
    revenueGrowth5Y: { field: 'revenueGrowth5Y' },
    epsGrowth: { field: 'epsGrowth' },
    epsGrowth3Y: { field: 'epsGrowth3Y' },
    epsGrowth5Y: { field: 'epsGrowth5Y' },
    freeCashFlowGrowth: { field: 'freeCashFlowGrowth' },
    dividendGrowth5Y: { field: 'dividendGrowth5Y' },
    sharesOutstandingGrowth: { field: 'sharesOutstandingGrowth' },
    epsSurprisePercent: { field: 'epsSurprisePercent' },
    revenueSurprisePercent: { field: 'revenueSurprisePercent' },
    epsConsecutiveBeats: { field: 'epsConsecutiveBeats' },
    trend: { field: 'trend', state: true },
    exchange: { directory: true },
    securityType: { directory: true },
    symbol: { directory: true },
    companyName: { directory: true },
  }

  const SCREENING_ALIASES = {
    trailingPe: 'trailingPE',
    forwardPe: 'forwardPE',
    revenueGrowth: 'revenueGrowthYoY',
    revenueGrowth3Y: 'revenueCagr3Y',
    revenueGrowth5Y: 'revenueCagr5Y',
    epsGrowth: 'epsGrowthYoY',
    epsGrowth3Y: 'epsCagr3Y',
    epsGrowth5Y: 'epsCagr5Y',
    freeCashFlowGrowth: 'fcfGrowth',
    dividendGrowth5Y: 'dividendGrowth',
    sharesOutstandingGrowth: 'shareCountChange',
    rsi14: 'rsi',
    return1m: 'return1M',
    return3m: 'return3M',
    return6m: 'return6M',
    return1y: 'return1Y',
    epsSurprisePercent: 'epsSurprise',
    revenueSurprisePercent: 'revenueSurprise',
    epsConsecutiveBeats: 'consecutiveEpsBeats',
    macdDirection: 'macdState',
    signal: 'marketPilotSignal',
  }

  function normalizeScreeningFilters(filters) {
    if (!Array.isArray(filters) || filters.length > 40) {
      const error = new Error('Provide a valid list of up to 40 screening filters.')
      error.code = 'INVALID_FILTERS'
      error.status = 400
      throw error
    }
    return filters.map((filter) => {
      const metric = SCREENING_ALIASES[filter?.metric] ?? filter?.metric
      const definition = SCREENING_METRICS[metric]
      const operator = String(filter?.operator || '').toLowerCase()
      if (!definition || !['eq', 'gt', 'gte', 'lt', 'lte', 'between'].includes(operator)) {
        const error = new Error(`Unsupported screening filter: ${filter?.metric || 'unknown'}.`)
        error.code = 'UNSUPPORTED_FILTER'
        error.status = 400
        throw error
      }
      if (definition.directory || definition.state) {
        if (operator !== 'eq' || typeof filter.value !== 'string' || !filter.value.trim()) {
          const error = new Error(`Filter ${filter.metric} requires a text equality value.`)
          error.code = 'INVALID_FILTER'
          error.status = 400
          throw error
        }
        return { metric, operator, value: filter.value.trim().toUpperCase() }
      }
      const value = Number(filter.value)
      const upper = filter.upper === undefined ? null : Number(filter.upper)
      if (!Number.isFinite(value) || (operator === 'between' && (!Number.isFinite(upper) || upper < value))) {
        const error = new Error(`Filter ${filter.metric} requires valid finite numeric bounds.`)
        error.code = 'INVALID_FILTER'
        error.status = 400
        throw error
      }
      return { metric, operator, value, ...(operator === 'between' ? { upper } : {}) }
    }).sort((left, right) => left.metric.localeCompare(right.metric) || left.operator.localeCompare(right.operator))
  }

  function metricValue(record, metric) {
    const definition = SCREENING_METRICS[metric]
    if (definition.directory) {
      return definition.field ? record.directory?.[definition.field] : record.directory?.[metric]
    }
    return record.metrics?.[definition.field]
  }

  function normalizeScreeningMetrics(directory, enrichment) {
    const raw = enrichment?.data?.fundamentals?.metric ?? enrichment?.data?.fundamentals ?? {}
    const sec = enrichment?.data?.secFundamentals ?? {}
    const technical = enrichment?.data?.technical ?? {}
    const earnings = enrichment?.data?.earnings ?? {}
    const quote = enrichment?.data?.quote ?? {}
    const metric = (...keys) => {
      for (const key of keys) {
        const value = raw?.[key]
        if (typeof value === 'number' && Number.isFinite(value)) return value
      }
      return null
    }
    const percentMetric = (...keys) => {
      const value = metric(...keys)
      return value === null ? null : value / 100
    }
    const marketCapMillions = metric('marketCapitalization')
    const marketCap = marketCapMillions === null ? null : marketCapMillions * 1_000_000
    const cash = metric('cashAndCashEquivalentsQuarterly', 'cashAndCashEquivalentsAnnual')
    const debt = metric('totalDebtQuarterly', 'totalDebtAnnual')
    const trailingPe = metric('peTTM', 'peBasicExclExtraTTM')
    const price = typeof quote.c === 'number' && Number.isFinite(quote.c) ? quote.c : null
    const week52High = metric('52WeekHigh')
    const week52Low = metric('52WeekLow')
    const metrics = {
      ...directory,
      price,
      dailyChangePercent: typeof quote.dp === 'number' && Number.isFinite(quote.dp) ? quote.dp / 100 : null,
      marketCap,
      enterpriseValue: marketCap === null || cash === null || debt === null ? null : marketCap + debt - cash,
      trailingPe: Number.isFinite(trailingPe) && trailingPe > 0 ? trailingPe : null,
      forwardPe: null,
      providerForwardPe: metric('peForward'),
      peg: metric('pegRatio'),
      priceSales: metric('psTTM'),
      priceBook: metric('pbQuarterly', 'pbAnnual'),
      evEbitda: metric('evEbitdaTTM'),
      earningsYield: trailingPe > 0 ? 1 / trailingPe : null,
      revenueGrowth: sec.revenueGrowth ?? percentMetric('revenueGrowthTTMYoy'),
      revenueGrowth3Y: sec.revenueGrowth3Y ?? percentMetric('revenueGrowth3Y'),
      revenueGrowth5Y: sec.revenueGrowth5Y ?? percentMetric('revenueGrowth5Y'),
      epsGrowth: sec.epsGrowth ?? null,
      epsGrowth3Y: sec.epsGrowth3Y ?? null,
      epsGrowth5Y: sec.epsGrowth5Y ?? null,
      operatingIncomeGrowth: sec.operatingIncomeGrowth ?? percentMetric('operatingIncomeGrowthTTMYoy'),
      netIncomeGrowth: sec.netIncomeGrowth ?? percentMetric('netIncomeGrowthTTMYoy'),
      freeCashFlowGrowth: sec.freeCashFlowGrowth ?? percentMetric('freeCashFlowGrowthTTMYoy'),
      grossMargin: sec.grossMargin ?? percentMetric('grossMarginTTM'),
      operatingMargin: sec.operatingMargin ?? percentMetric('operatingMarginTTM'),
      netMargin: sec.netMargin ?? percentMetric('netProfitMarginTTM'),
      roe: sec.roe ?? percentMetric('roeTTM'),
      roa: sec.roa ?? percentMetric('roaTTM'),
      roic: percentMetric('roicTTM'),
      operatingCashFlow: sec.operatingCashFlow ?? metric('operatingCashFlowTTM', 'cashFlowFromOperationsTTM'),
      freeCashFlow: sec.freeCashFlow ?? metric('freeCashFlowTTM'),
      fcfYield: sec.fcfYield ?? (marketCap > 0 && metric('freeCashFlowTTM') !== null ? metric('freeCashFlowTTM') / marketCap : null),
      cashConversion: sec.cashConversion ?? null,
      cash: sec.cash ?? cash,
      totalDebt: sec.totalDebt ?? debt,
      netDebt: sec.netDebt ?? (cash !== null && debt !== null ? debt - cash : null),
      debtEquity: sec.debtEquity ?? metric('totalDebt/totalEquityQuarterly', 'totalDebt/totalEquityAnnual'),
      currentRatio: sec.currentRatio ?? metric('currentRatioQuarterly', 'currentRatioAnnual'),
      quickRatio: sec.quickRatio ?? metric('quickRatioQuarterly', 'quickRatioAnnual'),
      dividendYield: percentMetric('dividendYieldIndicatedAnnual'),
      dividendPayoutRatio: percentMetric('payoutRatioTTM'),
      dividendGrowth5Y: percentMetric('dividendGrowthRate5Y'),
      sharesOutstandingGrowth: percentMetric('sharesOutstandingGrowthTTMYoy'),
      week52Return: percentMetric('52WeekPriceReturnDaily'),
      week52High,
      week52Low,
      distanceFrom52WeekHigh: price !== null && week52High > 0 ? price / week52High - 1 : null,
      distanceFrom52WeekLow: price !== null && week52Low > 0 ? price / week52Low - 1 : null,
      netDebtEbitda: debt !== null && cash !== null && metric('ebitdaTTM') > 0 ? (debt - cash) / metric('ebitdaTTM') : null,
      rsi14: technical.rsi14 ?? null,
      sma20: technical.sma20 ?? null,
      sma50: technical.sma50 ?? null,
      sma200: technical.sma200 ?? null,
      macd: technical.macd ?? null,
      macdSignal: technical.macdSignal ?? null,
      relativeVolume: technical.relativeVolume ?? null,
      return1m: technical.return1m ?? null,
      return3m: technical.return3m ?? null,
      return6m: technical.return6m ?? null,
      return1y: technical.return1y ?? null,
      epsSurprisePercent: earnings.epsSurprisePercent ?? null,
      revenueSurprisePercent: earnings.revenueSurprisePercent ?? null,
      epsConsecutiveBeats: earnings.epsConsecutiveBeats ?? null,
      nextEarningsDate: earnings.nextEarningsDate ?? null,
      updatedAt: new Date(now()).toISOString(),
    }
    const compare = (left, right) => left === null || right === null ? null : left > right ? 'above' : left < right ? 'below' : 'equal'
    metrics.priceVsSma20 = compare(price, metrics.sma20)
    metrics.priceVsSma50 = compare(price, metrics.sma50)
    metrics.priceVsSma200 = compare(price, metrics.sma200)
    metrics.sma20VsSma50 = compare(metrics.sma20, metrics.sma50)
    metrics.sma50VsSma200 = compare(metrics.sma50, metrics.sma200)
    metrics.macdDirection = metrics.macd === null ? null : metrics.macd > 0 ? 'positive' : metrics.macd < 0 ? 'negative' : 'neutral'
    metrics.macdVsSignal = compare(metrics.macd, metrics.macdSignal)
    metrics.trend = technical.trendContext ?? null
    const analysis = analyzeMarket({
      quote: { price: metrics.price },
      fundamentals: { revenueGrowth: metrics.revenueGrowth, earningsGrowth: metrics.epsGrowth },
      indicators: technical,
    })
    metrics.signal = analysis.signal === 'INSUFFICIENT DATA' ? null : analysis.signal.toUpperCase()
    metrics.valuationStatus = metrics.forwardPe === null && metrics.fcfYield === null ? 'Insufficient data'
      : metrics.forwardPe > 40 && (metrics.fcfYield === null || metrics.fcfYield < 0) ? 'Elevated'
        : metrics.forwardPe <= 25 || (metrics.fcfYield !== null && metrics.fcfYield >= 0.04) ? 'Moderate' : 'Mixed'
    metrics.growthStatus = metrics.revenueGrowth === null || metrics.epsGrowth === null ? 'Insufficient data'
      : metrics.revenueGrowth > 0 && metrics.epsGrowth > 0 ? 'Positive'
        : metrics.revenueGrowth < 0 || metrics.epsGrowth < 0 ? 'Weak' : 'Mixed'
    metrics.profitabilityStatus = metrics.roe === null || metrics.operatingMargin === null ? 'Insufficient data'
      : metrics.roe >= 0.15 && metrics.operatingMargin >= 0.15 ? 'Strong'
        : metrics.roe < 0 || metrics.operatingMargin < 0 ? 'Weak' : 'Positive'
    metrics.financialHealthStatus = metrics.debtEquity === null || metrics.currentRatio === null ? 'Insufficient data'
      : metrics.debtEquity <= 1 && metrics.currentRatio >= 1 ? 'Healthy'
        : metrics.debtEquity > 2 || metrics.currentRatio < 1 ? 'Caution' : 'Mixed'
    metrics.momentumStatus = metrics.macd === null || metrics.macdSignal === null ? 'Insufficient data'
      : metrics.macd > 0 && metrics.macd > metrics.macdSignal ? 'Positive'
        : metrics.macd < 0 && metrics.macd < metrics.macdSignal ? 'Negative' : 'Mixed'
    metrics.trendStatus = metrics.sma50VsSma200 === null ? 'Insufficient data'
      : metrics.priceVsSma200 === 'above' && metrics.sma50VsSma200 === 'above' ? 'Bullish'
        : metrics.priceVsSma200 === 'below' && metrics.sma50VsSma200 === 'below' ? 'Bearish' : 'Neutral'
    metrics.riskStatus = metrics.debtEquity === null && metrics.trailingPe === null ? 'Insufficient data'
      : metrics.debtEquity > 2 || metrics.trailingPe > 50 || (metrics.freeCashFlow !== null && metrics.freeCashFlow < 0)
        ? 'Elevated' : 'No high-risk rule triggered'
    return metrics
  }

  function matchesScreeningFilters(record, filters) {
    for (const filter of filters) {
      const definition = SCREENING_METRICS[filter.metric]
      const value = metricValue(record, filter.metric)
      if (definition.state || definition.directory) {
        const actual = String(value ?? '').trim().toUpperCase()
        if (!actual || actual !== filter.value) return false
      } else {
        if (typeof value !== 'number' || !Number.isFinite(value)) return false
        if (filter.operator === 'gt' && !(value > filter.value)) return false
        if (filter.operator === 'gte' && !(value >= filter.value)) return false
        if (filter.operator === 'lt' && !(value < filter.value)) return false
        if (filter.operator === 'lte' && !(value <= filter.value)) return false
        if (filter.operator === 'eq' && value !== filter.value) return false
        if (filter.operator === 'between' && !(value >= filter.value && value <= filter.upper)) return false
      }
    }
    return true
  }

  function screeningOptions(filters) {
    const requested = new Set(filters.map((filter) => filter.metric))
    const includeTechnical = [...requested].some((metric) => /^(rsi|relativeVolume|return|priceVsSma|sma|macd|trend|marketPilotSignal|momentumStatus|trendStatus)$/.test(metric))
    const includeEarnings = [...requested].some((metric) => ['epsSurprise', 'revenueSurprise', 'consecutiveEpsBeats'].includes(metric))
    const includeSec = [...requested].some((metric) => /^(revenue|eps|operatingIncome|netIncome|fcf|grossMargin|operatingMargin|netMargin|roe|roa|cash|totalDebt|netDebt|debtEquity|currentRatio|quickRatio|freeCashFlow|operatingCashFlow|cashConversion)/.test(metric)
      || metric === 'marketPilotSignal')
    return { includeTechnical, includeEarnings, includeSec }
  }

  function pruneScreeningSessions() {
    const currentTime = now()
    for (const [sessionId, session] of screeningSessions) {
      if (session.expiresAt <= currentTime) screeningSessions.delete(sessionId)
    }
  }

  function screeningPage(session, pageNumber) {
    return {
      sessionId: session.sessionId,
      page: pageNumber,
      pageSize: session.pageSize,
      results: session.pages.get(pageNumber) ?? [],
      confirmedMatches: session.exhausted ? undefined : session.matchedSymbols.slice(0, session.pageSize),
      error: session.lastError ?? null,
      totals: { ...session.totals },
      progress: {
        candidatesEvaluated: session.candidateCursor,
        candidateTotal: session.candidateSymbols.length,
        remaining: Math.max(0, session.candidateSymbols.length - session.candidateCursor),
      },
      exhausted: session.exhausted,
      paused: session.paused,
      pauseReason: session.pauseReason,
      cancelled: session.cancelled,
    }
  }

  async function advanceScreening(session) {
    if (session.cancelled || session.exhausted) return screeningPage(session, Math.max(1, session.pages.size))
    if (session.running) {
      const error = new Error('This screening pass is already in progress.')
      error.code = 'SCREENING_IN_PROGRESS'
      error.status = 409
      throw error
    }
    session.running = true
    session.paused = false
    session.pauseReason = null
    session.lastError = null
    const budget = 5
    const candidates = session.candidateSymbols.slice(session.candidateCursor, session.candidateCursor + budget)
    const options = screeningOptions(session.filters)
    try {
      for (let offset = 0; offset < candidates.length; offset += 10) {
        if (session.cancelled) break
        const batch = candidates.slice(offset, offset + 10)
        const entries = await fetchUniverseMetrics(batch.map((entry) => entry.symbol), options.includeTechnical, options.includeEarnings, options.includeSec)
        const rateLimited = entries.find((entry) => [
          entry.error?.code,
          entry.metadata?.technicalError?.code,
          entry.metadata?.earningsError?.code,
          entry.metadata?.secError?.code,
        ].includes('RATE_LIMITED'))
        if (rateLimited) {
          const error = new Error('Market data provider budget was reached.')
          error.code = 'RATE_LIMITED'
          error.status = 429
          throw error
        }
        for (let index = 0; index < batch.length; index += 1) {
          if (session.cancelled) break
          const directory = batch[index]
          const enrichment = entries[index]
          session.candidateCursor += 1
          session.totals.candidatesEvaluated += 1
          const metrics = normalizeScreeningMetrics(directory, enrichment)
          const record = { symbol: directory.symbol, companyName: directory.companyName, exchange: directory.exchange, securityType: directory.securityType, metrics, directory }
          session.evaluatedSymbols.push(directory.symbol)
          if (matchesScreeningFilters(record, session.filters)) {
            session.matchedSymbols.push(record)
            session.totals.confirmedMatches += 1
          } else if (enrichment?.status === 'unavailable') {
            session.excludedSymbols.push(directory.symbol)
            session.totals.errors += 1
          } else if (session.filters.some((filter) => {
            const value = metricValue(record, filter.metric)
            return value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))
          })) {
            session.excludedSymbols.push(directory.symbol)
            session.totals.dataUnavailable += 1
          } else {
            session.excludedSymbols.push(directory.symbol)
            session.totals.noMatch += 1
          }
        }
      }
      session.matchedSymbols.sort((left, right) => {
        const a = metricValue(left, session.sort.metric)
        const b = metricValue(right, session.sort.metric)
        if (typeof a === 'number' && typeof b === 'number') return session.sort.direction === 'asc' ? a - b : b - a
        if (a == null) return 1
        if (b == null) return -1
        const order = session.sort.direction === 'asc' ? String(a).localeCompare(String(b)) : String(b).localeCompare(String(a))
        return order || left.symbol.localeCompare(right.symbol)
      })
      session.exhausted = session.candidateCursor >= session.candidateSymbols.length
      if (session.exhausted) {
        const pageCount = Math.ceil(session.matchedSymbols.length / session.pageSize)
        if (pageCount === 0) session.pages.set(1, [])
        for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
          session.pages.set(pageNumber, session.matchedSymbols.slice((pageNumber - 1) * session.pageSize, pageNumber * session.pageSize))
        }
      }
      session.paused = !session.exhausted && !session.cancelled
      session.pauseReason = session.paused ? 'PASS_BUDGET_REACHED' : null
      session.updatedAt = now()
      session.expiresAt = now() + 45 * 60 * 1000
      session.totals.notEvaluated = Math.max(0, session.candidateSymbols.length - session.candidateCursor)
      session.currentPass.candidatesEvaluated += candidates.length
      return screeningPage(session, 1)
    } catch (error) {
      session.paused = true
      session.pauseReason = error.code || 'PROVIDER_ERROR'
      session.lastError = {
        code: error.code ?? 'PROVIDER_ERROR',
        message: 'A provider request interrupted this pass. Resume to retry the remaining candidates.',
      }
      session.updatedAt = now()
      return screeningPage(session, 1)
    } finally {
      session.running = false
    }
  }

  async function runScreening(body = {}) {
    pruneScreeningSessions()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      const error = new Error('Screening request must be a JSON object.')
      error.code = 'INVALID_REQUEST'
      error.status = 400
      throw error
    }
    if (!Object.hasOwn(body, 'filters')) {
      const error = new Error('The filters field is required.')
      error.code = 'MISSING_REQUIRED_FIELD'
      error.status = 400
      throw error
    }
    const activeSessionCount = [...screeningSessions.values()].filter((session) => session.running).length
    if (activeSessionCount + screeningRunReservations >= 2) {
      const error = new Error('All active screening slots are in use. Try again shortly.')
      error.code = 'SCREENING_CAPACITY'
      error.status = 503
      throw error
    }
    if (screeningSessions.size >= 20) {
      const idleSession = [...screeningSessions.values()].find((session) => !session.running)
      if (idleSession) screeningSessions.delete(idleSession.sessionId)
      else {
        const error = new Error('Screening-session storage is full. Try again shortly.')
        error.code = 'SCREENING_CAPACITY'
        error.status = 503
        throw error
      }
    }
    const filters = normalizeScreeningFilters(body.filters ?? [])
    const pageSize = Number(body.pageSize ?? 50)
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      const error = new Error('pageSize must be an integer from 1 to 100.')
      error.code = 'INVALID_PAGE_SIZE'
      error.status = 400
      throw error
    }
    const mode = body.mode === 'PROGRESSIVE' || body.mode === undefined ? 'PROGRESSIVE' : null
    if (!mode) {
      const error = new Error('Only PROGRESSIVE screening mode is supported.')
      error.code = 'INVALID_MODE'
      error.status = 400
      throw error
    }
    const constraints = body.constraints && typeof body.constraints === 'object' && !Array.isArray(body.constraints) ? body.constraints : {}
    if (String(constraints.query ?? '').length > 120
      || (Array.isArray(constraints.watchlistSymbols) && constraints.watchlistSymbols.length > 2000)) {
      const error = new Error('Search and watchlist constraints exceed the supported limits.')
      error.code = 'INVALID_CONSTRAINTS'
      error.status = 400
      throw error
    }
    const requestedSort = String(body.sort?.metric || 'marketCap')
    const sortMetric = SCREENING_ALIASES[requestedSort] ?? requestedSort
    const sort = body.sort && typeof body.sort === 'object'
      ? { metric: sortMetric, direction: body.sort.direction === 'asc' ? 'asc' : 'desc' }
      : { metric: 'marketCap', direction: 'desc' }
    if (!SCREENING_METRICS[sort.metric]) {
      const error = new Error('Unsupported sorting metric.')
      error.code = 'UNSUPPORTED_SORT'
      error.status = 400
      throw error
    }
    screeningRunReservations += 1
    let directoryResult
    try {
      directoryResult = await cachedFetch('symbolDirectory:US', CACHE_TYPES.symbolDirectory, fetchAlpacaAssets)
    } finally {
      screeningRunReservations -= 1
    }
    const directory = directoryResult.data.filter((entry) => (
      (!constraints.exchange || entry.exchange === constraints.exchange)
      && (!constraints.securityType || entry.securityType === constraints.securityType)
      && (!constraints.query || `${entry.symbol} ${entry.companyName}`.toLowerCase().includes(String(constraints.query).toLowerCase()))
      && (!Array.isArray(constraints.watchlistSymbols) || constraints.watchlistSymbols.includes(entry.symbol))
    )).sort((left, right) => left.symbol.localeCompare(right.symbol))
    const filterFingerprint = createHash('sha256').update(JSON.stringify(filters)).digest('hex')
    const sortFingerprint = createHash('sha256').update(JSON.stringify(sort)).digest('hex')
    const sessionId = randomUUID()
    const timestamp = now()
    const session = {
      sessionId,
      filterFingerprint,
      sortFingerprint,
      directoryVersion: directoryResult.metadata.timestamp,
      mode,
      pageSize,
      filters,
      sort,
      candidateSymbols: directory,
      candidateCursor: 0,
      evaluatedSymbols: [],
      matchedSymbols: [],
      excludedSymbols: [],
      pages: new Map(),
      currentPass: { candidatesEvaluated: 0, freshProviderRequests: 0, startedAt: timestamp, elapsedMs: 0 },
      totals: { confirmedMatches: 0, candidatesEvaluated: 0, noMatch: 0, dataUnavailable: 0, errors: 0, notEvaluated: 0 },
      providerStatus: {},
      exhausted: directory.length === 0,
      paused: false,
      running: false,
      lastError: null,
      pauseReason: null,
      cancelled: false,
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: timestamp + 45 * 60 * 1000,
    }
    screeningSessions.set(sessionId, session)
    if (session.exhausted) {
      session.pages.set(1, [])
      return screeningPage(session, 1)
    }
    return advanceScreening(session)
  }

  function getScreeningSession(sessionId) {
    pruneScreeningSessions()
    const session = screeningSessions.get(sessionId)
    if (!session) {
      const error = new Error('Screening session was not found or has expired.')
      error.code = 'SCREENING_SESSION_NOT_FOUND'
      error.status = 404
      throw error
    }
    return session
  }

  async function routeMarketRequest(requestUrl, method = 'GET', body = null) {
    const { pathname, searchParams } = requestUrl
    const query = searchParams.get('q')?.trim() ?? ''

    if (pathname === '/api/screener/run') {
      if (method !== 'POST') {
        const error = new Error('Use POST to start a screening session.')
        error.code = 'METHOD_NOT_ALLOWED'
        error.status = 405
        throw error
      }
      return runScreening(body)
    }
    const sessionRoute = pathname.match(/^\/api\/screener\/session\/([0-9a-f-]+)(?:\/(next|resume|cancel)|\/page\/(\d+))?$/i)
    if (sessionRoute) {
      const [, sessionId, action, pageNumber] = sessionRoute
      const expectedMethod = pageNumber !== undefined ? 'GET' : action === undefined ? 'DELETE' : 'POST'
      if (method !== expectedMethod) {
        const error = new Error(`Use ${expectedMethod} for this screening-session operation.`)
        error.code = 'METHOD_NOT_ALLOWED'
        error.status = 405
        throw error
      }
      if (pageNumber !== undefined && method === 'GET') {
        const session = getScreeningSession(sessionId)
        const page = Number(pageNumber)
        if (!Number.isInteger(page) || page < 1 || !session.pages.has(page)) {
          const error = new Error('Requested screening page has not been generated.')
          error.code = 'SCREENING_PAGE_NOT_READY'
          error.status = 404
          throw error
        }
        session.expiresAt = now() + 45 * 60 * 1000
        return screeningPage(session, page)
      }
      const session = getScreeningSession(sessionId)
      if (action === 'next' && method === 'POST') return advanceScreening(session)
      if (action === 'resume' && method === 'POST') {
        if (session.cancelled) {
          const error = new Error('Cancelled screening sessions cannot be resumed.')
          error.code = 'SCREENING_CANCELLED'
          error.status = 409
          throw error
        }
        return advanceScreening(session)
      }
      if (action === 'cancel' && method === 'POST') {
        session.cancelled = true
        session.paused = true
        session.pauseReason = 'CANCELLED'
        session.totals.notEvaluated = Math.max(0, session.candidateSymbols.length - session.candidateCursor)
        session.updatedAt = now()
        return screeningPage(session, Math.max(1, session.pages.size))
      }
      if (!action && method === 'DELETE') {
        session.cancelled = true
        screeningSessions.delete(sessionId)
        return { sessionId, deleted: true }
      }
      const error = new Error('Unsupported screening-session operation.')
      error.code = 'NOT_FOUND'
      error.status = 404
      throw error
    }
    if (pathname.startsWith('/api/screener/')) {
      const error = new Error('Screening route not found.')
      error.code = 'NOT_FOUND'
      error.status = 404
      throw error
    }

    if (pathname === '/api/market/search') {
      if (query.length > 80) {
        const error = new Error('Search query is too long.')
        error.code = 'INVALID_QUERY'
        error.status = 400
        throw error
      }
      const key = `search:${query.toUpperCase()}`
      return cachedFetch(key, CACHE_TYPES.search, () => fetchFinnhub('/search', { q: query, exchange: 'US' }))
    }

    if (pathname === '/api/market/status') {
      return cachedFetch('marketStatus:US', CACHE_TYPES.marketStatus, () => fetchFinnhub('/stock/market-status', { exchange: 'US' }))
    }

    if (pathname === '/api/market/universe') {
      const result = await cachedFetch(
        'symbolDirectory:US',
        CACHE_TYPES.symbolDirectory,
        fetchAlpacaAssets,
      )
      return {
        data: result.data,
        metadata: { ...result.metadata, provider: 'alpaca', count: result.data.length },
      }
    }

    if (pathname === '/api/market/universe/enrich') {
      const symbols = [...new Set((searchParams.get('symbols') ?? '')
        .split(',')
        .map((item) => item.trim().toUpperCase())
        .filter(validSymbol))]
      if (symbols.length === 0 || symbols.length > 10) {
        const error = new Error('Provide between one and ten valid symbols per enrichment request.')
        error.code = 'INVALID_QUERY'
        error.status = 400
        throw error
      }
      const includeTechnical = searchParams.get('technical') === 'true'
      const includeEarnings = searchParams.get('earnings') === 'true'
      const includeSec = searchParams.get('sec') === 'true'
      const results = await fetchUniverseMetrics(symbols, includeTechnical, includeEarnings, includeSec)
      return { data: results, metadata: { timestamp: new Date(now()).toISOString(), provider: 'finnhub', count: results.length } }
    }

    const stockRoutes = new Set([
      '/api/market/quote',
      '/api/market/profile',
      '/api/market/fundamentals',
      '/api/market/earnings',
      '/api/market/analyst',
      '/api/market/coverage',
      '/api/market/financials',
      '/api/market/news',
      '/api/market/history',
    ])
    if (!stockRoutes.has(pathname)) {
      const error = new Error('Market-data route not found.')
      error.code = 'NOT_FOUND'
      error.status = 404
      throw error
    }
    const rawSymbol = searchParams.get('symbol')?.trim().toUpperCase() ?? ''
    const symbol = validSymbol(rawSymbol) ? rawSymbol : null
    if (!symbol) {
      const error = new Error('A valid US stock symbol is required.')
      error.code = rawSymbol ? 'INVALID_SYMBOL' : 'INVALID_QUERY'
      error.status = 400
      throw error
    }

    const suffix = `:${symbol}`
    if (pathname === '/api/market/quote') {
      return cachedFetch(`quote${suffix}`, CACHE_TYPES.quote, () => fetchFinnhub('/quote', { symbol }))
    }
    if (pathname === '/api/market/profile') {
      return cachedFetch(`profile${suffix}`, CACHE_TYPES.profile, () => fetchFinnhub('/stock/profile2', { symbol }))
    }
    if (pathname === '/api/market/fundamentals') {
      return cachedFetch(`fundamentals${suffix}`, CACHE_TYPES.fundamentals, () => fetchFinnhub('/stock/metric', { symbol, metric: 'all' }))
    }
    if (pathname === '/api/market/earnings') {
      const from = new Date(now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      const to = new Date(now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      return cachedFetch(`earnings${suffix}`, CACHE_TYPES.earnings, async () => ({
        earnings: await fetchFinnhub('/stock/earnings', { symbol, limit: 4 }),
        calendar: await fetchFinnhub('/calendar/earnings', { from, to, symbol }),
      }))
    }
    if (pathname === '/api/market/analyst') {
      return cachedFetch(`analyst${suffix}`, CACHE_TYPES.analystData, async () => {
        const checks = [
          ['epsAnnual', '/stock/eps-estimate', { symbol, freq: 'annual' }],
          ['epsQuarterly', '/stock/eps-estimate', { symbol, freq: 'quarterly' }],
          ['revenueAnnual', '/stock/revenue-estimate', { symbol, freq: 'annual' }],
          ['revenueQuarterly', '/stock/revenue-estimate', { symbol, freq: 'quarterly' }],
          ['recommendations', '/stock/recommendation', { symbol }],
          ['priceTarget', '/stock/price-target', { symbol }],
          ['upgradesDowngrades', '/stock/upgrade-downgrade', { symbol }],
          ['splits', '/stock/split', { symbol }],
          ['dividends', '/stock/dividend2', { symbol }],
          ['peers', '/stock/peers', { symbol }],
        ]
        const entries = await Promise.all(checks.map(async ([id, path, params]) => {
          try {
            const data = await fetchFinnhub(path, params)
            const empty = (Array.isArray(data) && data.length === 0)
              || (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 0)
            return [id, {
              status: empty ? 'EMPTY_VALID_RESPONSE' : 'AVAILABLE',
              data: Array.isArray(data) ? data : (data ?? null),
              provider: 'Finnhub',
              asOfDate: new Date(now()).toISOString(),
            }]
          } catch (error) {
            const status = error.status === 403 ? 'PLAN_RESTRICTED'
              : error.code === 'RATE_LIMITED' ? 'RATE_LIMITED'
                : error.code === 'INVALID_PROVIDER_RESPONSE' ? 'AMBIGUOUS'
                  : 'PROVIDER_ERROR'
            return [id, { status, data: null, provider: 'Finnhub', reason: status === 'PLAN_RESTRICTED'
              ? 'The current Finnhub entitlement does not provide this endpoint.' : error.message }]
          }
        }))
        const data = Object.fromEntries(entries)
        const recommendationRows = data.recommendations.status === 'AVAILABLE'
          ? (Array.isArray(data.recommendations.data) ? data.recommendations.data : [])
          : []
        data.recommendationConsensus = recommendationRows.map((row) => ({
          period: row?.period ?? null,
          strongBuy: Number.isFinite(row?.strongBuy) ? row.strongBuy : null,
          buy: Number.isFinite(row?.buy) ? row.buy : null,
          hold: Number.isFinite(row?.hold) ? row.hold : null,
          sell: Number.isFinite(row?.sell) ? row.sell : null,
          strongSell: Number.isFinite(row?.strongSell) ? row.strongSell : null,
          source: 'Finnhub',
          providerField: 'stock/recommendation',
          status: 'ESTIMATED',
        }))
        data.unresolved = Object.entries(data)
          .filter(([, value]) => value && typeof value === 'object' && ['PLAN_RESTRICTED', 'RATE_LIMITED', 'PROVIDER_ERROR', 'AMBIGUOUS', 'EMPTY_VALID_RESPONSE', 'UNAVAILABLE'].includes(value.status))
          .map(([dataset, value]) => ({ dataset, status: value.status, reason: value.reason ?? 'No defensible values were returned.' }))
        return { data, metadata: { provider: 'finnhub', timestamp: new Date(now()).toISOString() } }
      })
    }
    if (pathname === '/api/market/coverage') {
      return cachedFetch(`coverage${suffix}`, CACHE_TYPES.coverage, async () => ({
        symbol,
        timestamp: new Date(now()).toISOString(),
        coverage: {
          recommendations: 'SINGLE_SOURCE',
          peers: 'SINGLE_SOURCE',
          epsEstimates: 'PLAN_RESTRICTED',
          revenueEstimates: 'PLAN_RESTRICTED',
          priceTarget: 'PLAN_RESTRICTED',
          splitHistory: 'PLAN_RESTRICTED',
          dividendHistory: 'PLAN_RESTRICTED',
        },
        report: {
          requiredMetricCount: 7,
          verifiedCount: 0,
          crossCheckedCount: 0,
          singleSourceCount: 2,
          calculatedCount: 0,
          estimatedCount: 0,
          ambiguousCount: 0,
          disputedCount: 0,
          unavailableCount: 0,
          planRestrictedCount: 5,
          providerErrorCount: 0,
        },
      }))
    }
    if (pathname === '/api/market/financials') {
      const period = searchParams.get('period') === 'quarterly' ? 'quarterly' : 'annual'
      let result
      try {
        result = await getSecFinancials(symbol, period)
      } catch (secError) {
        if (secError.code === 'SEC_CIK_NOT_FOUND') {
          const error = new Error(secError.message)
          error.code = 'SEC_CIK_NOT_FOUND'
          error.status = secError.status ?? 404
          throw error
        }
        try {
          const fallback = await fetchFinnhub('/stock/financials-reported', { symbol, freq: period })
          result = {
            ...fallback,
            metadata: {
              provider: 'Finnhub',
              sourceType: 'fallback reported statement',
              fallbackReason: secError.message,
            },
          }
        } catch {
          const error = new Error('SEC and Finnhub reported financial statements are unavailable.')
          error.code = 'FINANCIALS_UNAVAILABLE'
          error.status = 502
          throw error
        }
      }
      const providerMetadata = result.data?.metadata ?? {}
      const outerMetadata = {
        ...result.metadata,
        ...providerMetadata,
        timestamp: result.metadata?.timestamp ?? providerMetadata.timestamp,
        stale: result.metadata?.stale === true || providerMetadata.stale === true,
      }
      return {
        data: result,
        metadata: outerMetadata,
      }
    }
    if (pathname === '/api/market/news') {
      const to = new Date(now()).toISOString().slice(0, 10)
      const from = new Date(now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      return cachedFetch(`news${suffix}`, CACHE_TYPES.news, () => fetchFinnhub('/company-news', { symbol, from, to }))
    }
    if (pathname === '/api/market/history') {
      const range = searchParams.get('range') ?? ''
      const rangeConfig = HISTORY_RANGES[range]
      if (!rangeConfig) {
        const error = new Error('Unsupported historical range.')
        error.code = 'INVALID_RANGE'
        error.status = 400
        throw error
      }
      const end = new Date(now()).toISOString()
      const start = new Date(now() - rangeConfig.days * 24 * 60 * 60 * 1000).toISOString()
      const result = await cachedFetch(
        `alpacaHistory${suffix}:${range}`,
        rangeConfig.cacheType,
        () => fetchAlpacaBars(symbol, rangeConfig, start, end),
      )
      return {
        ...result,
        range,
        metadata: {
          ...result.metadata,
          provider: 'alpaca',
          feed: 'iex',
          feedDescription: 'IEX market data',
          dataTimestamp: result.data.at(-1)?.timestamp ?? null,
        },
      }
    }

    const error = new Error('Market-data route not found.')
    error.code = 'NOT_FOUND'
    error.status = 404
    throw error
  }

  return createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url, 'http://localhost')
      const allowed = allowedMethods(requestUrl.pathname)
      if (!allowed) {
        jsonResponse(response, 404, { error: { code: 'NOT_FOUND', message: 'API route not found.' } })
        return
      }
      if (!allowed.includes(request.method)) {
        jsonResponse(
          response,
          405,
          { error: { code: 'METHOD_NOT_ALLOWED', message: `Use ${allowed.join(' or ')} for this route.` } },
          { Allow: allowed.join(', ') },
        )
        return
      }
      let body = null
      if (request.method === 'POST') {
        const contentType = String(request.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
        if (contentType !== 'application/json') {
          jsonResponse(response, 415, {
            error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'POST requests must use Content-Type: application/json.' },
          })
          return
        }
        const chunks = []
        let length = 0
        for await (const chunk of request) {
          length += chunk.length
          if (length > 64 * 1024) {
            const error = new Error('Request body exceeds the 64 KB limit.')
            error.code = 'REQUEST_BODY_TOO_LARGE'
            error.status = 413
            throw error
          }
          chunks.push(chunk)
        }
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          const error = new Error('Request body must be valid JSON.')
          error.code = 'INVALID_JSON'
          error.status = 400
          throw error
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          const error = new Error('Request body must be a JSON object.')
          error.code = 'INVALID_REQUEST'
          error.status = 400
          throw error
        }
      }
      const result = await routeMarketRequest(requestUrl, request.method, body)
      jsonResponse(response, 200, result)
    } catch (error) {
      jsonResponse(response, error.status ?? 500, {
        error: {
          code: error.code ?? 'MARKET_DATA_ERROR',
          message: error.message ?? 'Market data could not be loaded.',
        },
      })
    }
  })
}
