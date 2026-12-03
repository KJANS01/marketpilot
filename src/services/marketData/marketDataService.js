import { mockProvider } from './providers/mockProvider.js'
import { finnhubProvider } from './providers/finnhubProvider.js'
import { MarketDataError } from './marketDataErrors.js'
import { MARKET_DATA_CACHE_TTL } from '../../../shared/marketDataConfig.js'

export { MarketDataError } from './marketDataErrors.js'
export { MARKET_DATA_CACHE_TTL } from '../../../shared/marketDataConfig.js'

const OPERATIONS = [
  'searchSymbols',
  'getStockUniverse',
  'enrichUniverseSymbols',
  'runScreener',
  'getScreenerPage',
  'advanceScreener',
  'resumeScreener',
  'cancelScreener',
  'deleteScreener',
  'getQuote',
  'getHistoricalPrices',
  'getCompanyProfile',
  'getFundamentals',
  'getEarnings',
  'getAnalystData',
  'getFinancials',
  'getNews',
  'getMarketStatus',
  'getMarketIndices',
]

function createUnavailableProvider(id) {
  return Object.fromEntries(OPERATIONS.map((operation) => [
    operation,
    async () => {
      throw new MarketDataError(
        `Market data provider "${id}" is not configured in this application.`,
        'PROVIDER_NOT_CONFIGURED',
        { provider: id },
      )
    },
  ]))
}

export function resolveMarketDataProvider(viteEnvironment = import.meta.env ?? {}) {
  const configuredProvider = String(viteEnvironment.VITE_MARKET_DATA_PROVIDER ?? '').trim().toLowerCase()
  const providerId = configuredProvider || 'finnhub'

  if (providerId === 'mock' && viteEnvironment.DEV === true) return mockProvider
  if (providerId === 'finnhub') return finnhubProvider
  return { id: providerId, ...createUnavailableProvider(providerId) }
}

function cloneValue(value) {
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value))
}

export function createMarketDataService(provider, {
  cacheTtl = MARKET_DATA_CACHE_TTL,
  now = () => Date.now(),
  maxCacheEntries = 500,
} = {}) {
  const cache = new Map()
  const inFlight = new Map()

  async function request(operation, args, ttlType) {
    const providerMethod = provider[operation]
    if (typeof providerMethod !== 'function') {
      throw new MarketDataError(
        `Provider "${provider.id}" does not implement ${operation}.`,
        'PROVIDER_OPERATION_UNAVAILABLE',
        { provider: provider.id, operation },
      )
    }

    const key = `${operation}:${JSON.stringify(args)}`
    const ttl = cacheTtl[ttlType]
    const entry = cache.get(key)
    if (ttl > 0 && entry && entry.expiresAt > now()) return cloneValue(entry.value)
    if (inFlight.has(key)) return cloneValue(await inFlight.get(key))

    const pending = Promise.resolve().then(() => providerMethod.apply(provider, args))
    inFlight.set(key, pending)
    try {
      const value = await pending
      if (value === undefined) {
        throw new MarketDataError(
          `Provider "${provider.id}" returned no result for ${operation}.`,
          'INVALID_PROVIDER_RESPONSE',
          { provider: provider.id, operation },
        )
      }
      if (ttl > 0) {
        const currentTime = now()
        for (const [cacheKey, cacheEntry] of cache) {
          if (cacheEntry.expiresAt <= currentTime) cache.delete(cacheKey)
        }
        cache.set(key, { value: cloneValue(value), expiresAt: currentTime + ttl })
        while (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value)
      }
      return cloneValue(value)
    } finally {
      inFlight.delete(key)
    }
  }

  return {
    providerId: provider.id,
    searchSymbols: (query) => request('searchSymbols', [query], 'search'),
    getStockUniverse: () => request('getStockUniverse', [], 'symbolDirectory'),
    enrichUniverseSymbols: (symbols, options) => request('enrichUniverseSymbols', [symbols, options], 'universeEnrichment'),
    runScreener: (payload) => request('runScreener', [payload], 'screenerSession'),
    getScreenerPage: (sessionId, page) => request('getScreenerPage', [sessionId, page], 'screenerSession'),
    advanceScreener: (sessionId) => request('advanceScreener', [sessionId], 'screenerSession'),
    resumeScreener: (sessionId) => request('resumeScreener', [sessionId], 'screenerSession'),
    cancelScreener: (sessionId) => request('cancelScreener', [sessionId], 'screenerSession'),
    deleteScreener: (sessionId) => request('deleteScreener', [sessionId], 'screenerSession'),
    getQuote: (symbol) => request('getQuote', [symbol], 'quote'),
    getHistoricalPrices: (symbol, range) => request('getHistoricalPrices', [symbol, range], 'historicalPrices'),
    getCompanyProfile: (symbol) => request('getCompanyProfile', [symbol], 'companyProfile'),
    getFundamentals: (symbol) => request('getFundamentals', [symbol], 'fundamentals'),
    getEarnings: (symbol) => request('getEarnings', [symbol], 'earnings'),
    getAnalystData: (symbol) => request('getAnalystData', [symbol], 'analystData'),
    getFinancials: (symbol, period) => request('getFinancials', [symbol, period], 'financials'),
    getNews: (symbol) => request('getNews', [symbol], 'news'),
    getMarketStatus: () => request('getMarketStatus', [], 'marketStatus'),
    getMarketIndices: () => request('getMarketIndices', [], 'marketIndices'),
    clearCache: () => cache.clear(),
  }
}

export const marketDataService = createMarketDataService(resolveMarketDataProvider())
