import { createServer } from 'node:http'
import process from 'node:process'
import { MARKET_DATA_CACHE_TTL } from '../shared/marketDataConfig.js'

const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1'
const CACHE_TYPES = Object.freeze({
  search: 'search',
  quote: 'quote',
  profile: 'companyProfile',
  fundamentals: 'fundamentals',
  earnings: 'earnings',
  news: 'news',
  history: 'historicalPrices',
  marketStatus: 'marketStatus',
})
const HISTORY_RANGES = Object.freeze({
  '1D': { resolution: '5', days: 1 },
  '1W': { resolution: '60', days: 7 },
  '1M': { resolution: 'D', days: 31 },
  '3M': { resolution: 'D', days: 92 },
  '6M': { resolution: 'D', days: 183 },
  '1Y': { resolution: 'D', days: 366 },
  '5Y': { resolution: 'W', days: 1827 },
})
const MAX_BACKOFF_MS = 60_000
const MAX_CACHE_ENTRIES = 500
const MAX_REQUESTS_PER_MINUTE = 50

function jsonResponse(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(body))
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

export function createMarketApiServer({
  apiKey = process.env.FINNHUB_API_KEY,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  const cache = new Map()
  const inFlight = new Map()
  const requestTimes = []
  let blockedUntil = 0
  let failureCount = 0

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

  async function routeMarketRequest(requestUrl) {
    const { pathname, searchParams } = requestUrl
    const query = searchParams.get('q')?.trim() ?? ''
    const rawSymbol = searchParams.get('symbol')?.trim().toUpperCase() ?? ''
    const symbol = validSymbol(rawSymbol) ? rawSymbol : null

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
      return cachedFetch(`earnings${suffix}`, CACHE_TYPES.earnings, () => fetchFinnhub('/stock/earnings', { symbol, limit: 4 }))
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
      const to = Math.floor(now() / 1000)
      const from = to - rangeConfig.days * 24 * 60 * 60
      return cachedFetch(`history${suffix}:${range}`, CACHE_TYPES.historicalPrices, () => (
        fetchFinnhub('/stock/candle', { symbol, resolution: rangeConfig.resolution, from, to })
      ))
    }

    const error = new Error('Market-data route not found.')
    error.code = 'NOT_FOUND'
    error.status = 404
    throw error
  }

  return createServer(async (request, response) => {
    if (request.method !== 'GET') {
      jsonResponse(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Only GET is supported.' } })
      return
    }

    try {
      const result = await routeMarketRequest(new URL(request.url, 'http://localhost'))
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
