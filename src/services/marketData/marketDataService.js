import { mockProvider } from './providers/mockProvider.js'
import { MarketDataError } from './marketDataErrors.js'

export { MarketDataError } from './marketDataErrors.js'

export const MARKET_DATA_CACHE_TTL = Object.freeze({
  search: 60 * 60 * 1000,
  quote: 15 * 1000,
  historicalPrices: 5 * 60 * 1000,
  companyProfile: 24 * 60 * 60 * 1000,
  fundamentals: 6 * 60 * 60 * 1000,
  earnings: 6 * 60 * 60 * 1000,
  news: 5 * 60 * 1000,
  marketStatus: 60 * 1000,
  marketIndices: 60 * 1000,
})

const OPERATIONS = [
  'searchSymbols',
  'getQuote',
  'getHistoricalPrices',
  'getCompanyProfile',
  'getFundamentals',
  'getEarnings',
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
  const providerId = configuredProvider || (viteEnvironment.DEV ? 'mock' : 'none')

  if (providerId === 'mock') return mockProvider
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
    getQuote: (symbol) => request('getQuote', [symbol], 'quote'),
    getHistoricalPrices: (symbol, range) => request('getHistoricalPrices', [symbol, range], 'historicalPrices'),
    getCompanyProfile: (symbol) => request('getCompanyProfile', [symbol], 'companyProfile'),
    getFundamentals: (symbol) => request('getFundamentals', [symbol], 'fundamentals'),
    getEarnings: (symbol) => request('getEarnings', [symbol], 'earnings'),
    getNews: (symbol) => request('getNews', [symbol], 'news'),
    getMarketStatus: () => request('getMarketStatus', [], 'marketStatus'),
    getMarketIndices: () => request('getMarketIndices', [], 'marketIndices'),
    clearCache: () => cache.clear(),
  }
}

export const marketDataService = createMarketDataService(resolveMarketDataProvider())
