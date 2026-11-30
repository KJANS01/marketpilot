import { MarketDataError } from '../marketDataErrors.js'

const API_BASE = '/api/market'
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

async function request(path, params = {}) {
  const url = new URL(`${API_BASE}/${path}`, window.location.origin)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
  }

  let response
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } })
  } catch {
    throw new MarketDataError('The MarketPilot market-data service could not be reached.', 'NETWORK_ERROR')
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new MarketDataError('The MarketPilot market-data service returned an invalid response.', 'INVALID_PROVIDER_RESPONSE')
  }
  if (!response.ok) {
    throw new MarketDataError(
      body?.error?.message || 'Market data could not be loaded.',
      body?.error?.code || 'MARKET_DATA_ERROR',
      { status: response.status },
    )
  }
  return body
}

function metadata(response, extra = {}) {
  return {
    provider: 'finnhub',
    timestamp: response?.metadata?.timestamp ?? new Date().toISOString(),
    stale: response?.metadata?.stale === true,
    warning: response?.metadata?.warning ?? null,
    marketStatus: null,
    currency: 'USD',
    exchange: null,
    isRealtime: false,
    isDelayed: false,
    delayMinutes: null,
    ...extra,
  }
}

function requireSymbol(symbol) {
  const normalized = String(symbol ?? '').trim().toUpperCase()
  if (!SYMBOL_PATTERN.test(normalized)) {
    throw new MarketDataError(`Invalid US stock symbol: ${normalized || 'empty symbol'}.`, 'INVALID_SYMBOL')
  }
  return normalized
}

function metricValue(metrics, ...keys) {
  for (const key of keys) {
    const value = finiteOrNull(metrics?.[key])
    if (value !== null) return value
  }
  return null
}

export const finnhubProvider = {
  id: 'finnhub',

  async searchSymbols(query = '') {
    const response = await request('search', { q: String(query ?? '').trim() })
    const data = (Array.isArray(response.data?.result) ? response.data.result : [])
      .filter((item) => typeof item?.symbol === 'string' && item.symbol && item.type === 'Common Stock')
      .filter((item) => !item.exchange || /NASDAQ|NYSE|NYSE AMERICAN|NYSE ARCA/i.test(item.exchange))
      .map((item) => ({
        symbol: item.symbol.toUpperCase(),
        name: item.description || null,
        exchange: item.exchange || null,
        currency: 'USD',
      }))
    return { data, metadata: metadata(response) }
  },

  async getQuote(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('quote', { symbol: normalized })
    const quote = response.data
    const price = finiteOrNull(quote?.c)
    if (price === null || price <= 0 || !finiteOrNull(quote?.t) || quote.t <= 0) {
      throw new MarketDataError(`No Finnhub quote is available for ${normalized}.`, 'INVALID_SYMBOL')
    }
    return {
      data: {
        symbol: normalized,
        companyName: null,
        price,
        change: finiteOrNull(quote?.d),
        changePercent: finiteOrNull(quote?.dp),
        currency: 'USD',
        exchange: null,
      },
      metadata: metadata(response, {
        timestamp: new Date(quote.t * 1000).toISOString(),
        currency: 'USD',
      }),
    }
  },

  async getHistoricalPrices(symbol, range) {
    const normalized = requireSymbol(symbol)
    const response = await request('history', { symbol: normalized, range })
    const candles = response.data
    if (candles?.s === 'no_data') {
      throw new MarketDataError(`Historical data is unavailable for ${normalized} (${range}) under the current provider entitlement.`, 'DATA_UNAVAILABLE')
    }
    if (!Array.isArray(candles?.t)) {
      throw new MarketDataError('Historical data is unavailable under the current provider entitlement.', 'DATA_UNAVAILABLE')
    }
    const data = candles.t.map((timestamp, index) => ({
      timestamp: new Date(timestamp * 1000).toISOString(),
      open: finiteOrNull(candles.o?.[index]),
      high: finiteOrNull(candles.h?.[index]),
      low: finiteOrNull(candles.l?.[index]),
      close: finiteOrNull(candles.c?.[index]),
      volume: finiteOrNull(candles.v?.[index]),
    })).filter((candle) => candle.close !== null)
    return { data, range, metadata: metadata(response) }
  },

  async getCompanyProfile(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('profile', { symbol: normalized })
    const profile = response.data
    if (!profile || !profile.name) {
      throw new MarketDataError(`No Finnhub company profile is available for ${normalized}.`, 'DATA_UNAVAILABLE')
    }
    return {
      data: {
        symbol: normalized,
        companyName: profile.name,
        exchange: profile.exchange || null,
        sector: null,
        industry: null,
        description: null,
        marketCap: finiteOrNull(profile.marketCapitalization) === null
          ? null
          : profile.marketCapitalization * 1_000_000,
        country: profile.country || null,
        currency: profile.currency || 'USD',
        logo: profile.logo || null,
        website: profile.weburl || null,
      },
      metadata: metadata(response, { exchange: profile.exchange || null, currency: profile.currency || 'USD' }),
    }
  },

  async getFundamentals(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('fundamentals', { symbol: normalized })
    const metrics = response.data?.metric
    if (!metrics || typeof metrics !== 'object') {
      throw new MarketDataError(`Fundamentals are unavailable for ${normalized} under the current provider entitlement.`, 'DATA_UNAVAILABLE')
    }
    const growthAsFraction = (...keys) => {
      const value = metricValue(metrics, ...keys)
      return value === null ? null : value / 100
    }
    return {
      data: {
        marketCap: metricValue(metrics, 'marketCapitalization') === null
          ? null : metricValue(metrics, 'marketCapitalization') * 1_000_000,
        trailingPe: metricValue(metrics, 'peTTM', 'peBasicExclExtraTTM'),
        forwardPe: metricValue(metrics, 'peForward'),
        eps: metricValue(metrics, 'epsTTM', 'epsBasicExclExtraItemsTTM'),
        revenue: null,
        revenueGrowth: growthAsFraction('revenueGrowthTTMYoy'),
        netIncome: metricValue(metrics, 'netIncomeTTM'),
        earningsGrowth: growthAsFraction('epsGrowthTTMYoy', 'earningsGrowthTTMYoy'),
        freeCashFlow: metricValue(metrics, 'freeCashFlowTTM'),
        dividendYield: growthAsFraction('dividendYieldIndicatedAnnual'),
        week52High: metricValue(metrics, '52WeekHigh'),
        week52Low: metricValue(metrics, '52WeekLow'),
      },
      metadata: metadata(response),
    }
  },

  async getEarnings(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('earnings', { symbol: normalized })
    const earnings = Array.isArray(response.data) ? response.data : []
    const latest = earnings
      .filter((item) => item && (item.period || Number.isFinite(item.actual)))
      .sort((left, right) => String(right.period || '').localeCompare(String(left.period || '')))[0] ?? null
    if (!latest) {
      throw new MarketDataError(`Earnings data is unavailable for ${normalized} under the current provider entitlement.`, 'DATA_UNAVAILABLE')
    }
    const epsActual = finiteOrNull(latest.actual)
    const epsEstimate = finiteOrNull(latest.estimate)
    return {
      data: {
        latestQuarter: Number.isFinite(latest.quarter) && Number.isFinite(latest.year)
          ? `Q${latest.quarter} FY${latest.year}`
          : null,
        reportDate: latest.period || null,
        epsActual,
        epsEstimate,
        revenueActual: finiteOrNull(latest.revenueActual),
        revenueEstimate: finiteOrNull(latest.revenueEstimate),
        epsSurprise: epsActual !== null && epsEstimate !== null ? epsActual - epsEstimate : null,
        nextEarningsDate: null,
      },
      metadata: metadata(response),
    }
  },

  async getNews(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('news', { symbol: normalized })
    const data = (Array.isArray(response.data) ? response.data : []).slice(0, 12).map((item) => ({
      source: item.source || null,
      headline: item.headline || null,
      summary: item.summary || null,
      publishedAt: Number.isFinite(item.datetime) ? new Date(item.datetime * 1000).toISOString() : null,
      url: item.url || null,
    })).filter((item) => item.headline)
    return { data, metadata: metadata(response) }
  },

  async getMarketStatus() {
    const response = await request('status')
    const status = response.data?.isOpen === true ? 'open'
      : response.data?.isOpen === false ? 'closed' : 'unknown'
    return {
      data: {
        status,
        description: response.data?.session || null,
        timezone: response.data?.timezone || null,
      },
      metadata: metadata(response, {
        timestamp: Number.isFinite(response.data?.t) ? new Date(response.data.t * 1000).toISOString() : response.metadata.timestamp,
        marketStatus: status,
      }),
    }
  },

  async getMarketIndices() {
    throw new MarketDataError('Market indices are not available from the current Finnhub integration.', 'DATA_UNAVAILABLE')
  },
}
