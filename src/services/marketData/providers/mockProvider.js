import { MarketDataError } from '../marketDataErrors.js'
import { calculateTechnicalIndicators } from '../../../analytics/technicalIndicators.js'

const FIXTURE_TIMESTAMP = '2025-05-19T20:00:00.000Z'
const DEMO_SYMBOLS = {
  NVDA: {
    name: 'NVIDIA Corporation', exchange: 'NASDAQ', sector: 'Semiconductors', industry: 'Semiconductors',
    price: 142.87, change: 4.72, changePercent: 3.42, seed: 1.3,
    fundamentals: { marketCap: 3490000000000, trailingPe: 45.8, forwardPe: 31.2, eps: 3.12, revenue: 44100000000, revenueGrowth: 0.692, netIncome: 18775000000, earningsGrowth: 1.47, freeCashFlow: 14900000000, dividendYield: 0.0003, week52High: 153.13, week52Low: 75.61 },
    earnings: { latestQuarter: 'Q4 FY2025', reportDate: '2025-02-26', epsActual: 0.89, epsEstimate: 0.84, revenueActual: 39331000000, revenueEstimate: 38200000000, epsSurprise: 0.05, nextEarningsDate: null },
    description: 'DEMO PROFILE: NVIDIA designs accelerated computing platforms, graphics processors and networking products. This illustrative description and all associated figures are not current market data.',
  },
  AAPL: {
    name: 'Apple Inc.', exchange: 'NASDAQ', sector: 'Consumer Electronics', industry: 'Technology Hardware',
    price: 232.18, change: 2.66, changePercent: 1.16, seed: 2.1,
    fundamentals: { marketCap: 3460000000000, trailingPe: 36.4, forwardPe: 31.8, eps: 6.43, revenue: 95359000000, revenueGrowth: 0.051, netIncome: 24780000000, earningsGrowth: 0.079, freeCashFlow: 24600000000, dividendYield: 0.0043, week52High: 260.1, week52Low: 164.08 },
    earnings: { latestQuarter: 'Q2 FY2025', reportDate: '2025-05-01', epsActual: 1.65, epsEstimate: 1.63, revenueActual: 95359000000, revenueEstimate: 94700000000, epsSurprise: 0.02, nextEarningsDate: null },
    description: 'DEMO PROFILE: Apple designs and sells consumer electronics, software and digital services. This illustrative description and all associated figures are not current market data.',
  },
  MSFT: {
    name: 'Microsoft Corporation', exchange: 'NASDAQ', sector: 'Software', industry: 'Software - Infrastructure',
    price: 428.76, change: 3.57, changePercent: 0.84, seed: 3.6,
    fundamentals: { marketCap: 3190000000000, trailingPe: 34.8, forwardPe: 31.7, eps: 12.41, revenue: 70100000000, revenueGrowth: 0.133, netIncome: 25800000000, earningsGrowth: 0.187, freeCashFlow: 21000000000, dividendYield: 0.0072, week52High: 468.35, week52Low: 344.79 },
    earnings: { latestQuarter: 'Q3 FY2025', reportDate: '2025-04-30', epsActual: 3.46, epsEstimate: 3.22, revenueActual: 70100000000, revenueEstimate: 68400000000, epsSurprise: 0.24, nextEarningsDate: null },
    description: 'DEMO PROFILE: Microsoft develops software, cloud services, devices and productivity tools for consumers and businesses. This illustrative description and all associated figures are not current market data.',
  },
  TSLA: {
    name: 'Tesla, Inc.', exchange: 'NASDAQ', sector: 'Automobiles', industry: 'Auto Manufacturers',
    price: 338.74, change: -7.19, changePercent: -2.08, seed: 4.2,
    fundamentals: { marketCap: 1090000000000, trailingPe: 185.6, forwardPe: 92.4, eps: 1.83, revenue: 19335000000, revenueGrowth: -0.092, netIncome: 409000000, earningsGrowth: -0.39, freeCashFlow: null, dividendYield: null, week52High: 488.54, week52Low: 138.8 },
    earnings: { latestQuarter: 'Q1 2025', reportDate: '2025-04-22', epsActual: 0.27, epsEstimate: 0.43, revenueActual: 19335000000, revenueEstimate: 21100000000, epsSurprise: -0.16, nextEarningsDate: null },
    description: 'DEMO PROFILE: Tesla designs and manufactures electric vehicles, battery energy storage systems and related services. This illustrative description and all associated figures are not current market data.',
  },
  AMZN: {
    name: 'Amazon.com, Inc.', exchange: 'NASDAQ', sector: 'Internet Retail', industry: 'Internet Retail',
    price: 223.46, change: 1.92, changePercent: 0.87, seed: 5.3,
    fundamentals: { marketCap: 2360000000000, trailingPe: 34.2, forwardPe: 30.1, eps: 6.52, revenue: 155700000000, revenueGrowth: 0.086, netIncome: 17100000000, earningsGrowth: 0.64, freeCashFlow: null, dividendYield: null, week52High: 242.52, week52Low: 151.61 },
    earnings: { latestQuarter: 'Q1 2025', reportDate: '2025-05-01', epsActual: 1.59, epsEstimate: 1.36, revenueActual: 155700000000, revenueEstimate: 155000000000, epsSurprise: 0.23, nextEarningsDate: null },
    description: 'DEMO PROFILE: Amazon operates online marketplaces, cloud infrastructure, subscription services and digital advertising. This illustrative description and all associated figures are not current market data.',
  },
}

const RANGE_CANDLE_COUNTS = {
  '1D': 78,
  '1W': 5,
  '1M': 22,
  '3M': 63,
  '6M': 126,
  '1Y': 252,
  '5Y': 1260,
}

function metadata(symbol = null) {
  const asset = symbol ? DEMO_SYMBOLS[symbol] : null
  return {
    provider: 'mock',
    timestamp: FIXTURE_TIMESTAMP,
    marketStatus: 'closed',
    currency: 'USD',
    exchange: asset?.exchange ?? null,
    isRealtime: false,
    isDelayed: false,
    delayMinutes: null,
  }
}

function requireSymbol(symbol) {
  const normalized = String(symbol ?? '').trim().toUpperCase()
  const asset = DEMO_SYMBOLS[normalized]
  if (!asset) {
    throw new MarketDataError(`No demo data is available for ${normalized || 'an empty symbol'}.`, 'INVALID_SYMBOL')
  }
  return { symbol: normalized, asset }
}

function demoTimestamps(range, count) {
  const anchor = Date.parse(FIXTURE_TIMESTAMP)
  if (range === '1D') {
    const interval = 5 * 60 * 1000
    return Array.from({ length: count }, (_, index) => new Date(anchor - (count - index - 1) * interval).toISOString())
  }

  const timestamps = Array(count)
  const current = new Date(anchor)
  for (let index = count - 1; index >= 0; index -= 1) {
    while (current.getUTCDay() === 0 || current.getUTCDay() === 6) current.setUTCDate(current.getUTCDate() - 1)
    timestamps[index] = current.toISOString()
    current.setUTCDate(current.getUTCDate() - 1)
  }
  return timestamps
}

function createDemoCandles(symbol, range) {
  const { asset } = requireSymbol(symbol)
  const count = RANGE_CANDLE_COUNTS[range]
  if (!count) {
    throw new MarketDataError(`Unsupported historical range: ${range}`, 'INVALID_RANGE')
  }

  const timestamps = demoTimestamps(range, count)
  const previousClose = asset.price * (1 - asset.changePercent / 100)

  return Array.from({ length: count }, (_, index) => {
    const progress = index / Math.max(1, count - 1)
    const cycle = Math.sin(index * 0.17 + asset.seed) * 0.024
      + Math.cos(index * 0.051 + asset.seed * 2) * 0.014
    const close = Math.max(0.01, asset.price * (0.87 + progress * 0.13 + cycle - Math.sin(asset.seed) * 0.014))
    const open = index === 0 ? previousClose : asset.price * (0.87 + ((index - 1) / Math.max(1, count - 1)) * 0.13
      + Math.sin((index - 1) * 0.17 + asset.seed) * 0.024
      + Math.cos((index - 1) * 0.051 + asset.seed * 2) * 0.014
      - Math.sin(asset.seed) * 0.014)
    const spread = close * (0.004 + Math.abs(Math.sin(index + asset.seed)) * 0.006)
    const volume = Math.round(500000 + (Math.sin(index * 0.31 + asset.seed) + 1) * 900000)

    return {
      timestamp: timestamps[index],
      open: Number(open.toFixed(2)),
      high: Number((Math.max(open, close) + spread).toFixed(2)),
      low: Number(Math.max(0.01, Math.min(open, close) - spread).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    }
  })
}

export const mockProvider = {
  id: 'mock',
  async searchSymbols(query = '') {
    const normalized = String(query ?? '').trim().toUpperCase()
    const symbols = Object.entries(DEMO_SYMBOLS)
      .filter(([symbol, asset]) => !normalized || symbol.includes(normalized) || asset.name.toUpperCase().includes(normalized))
      .map(([symbol, asset]) => ({ symbol, name: asset.name, exchange: asset.exchange, currency: 'USD' }))
    return { data: symbols, metadata: metadata() }
  },
  async getStockUniverse() {
    const result = await this.searchSymbols('')
    return {
      data: result.data.map((item) => ({
        ...item,
        companyName: item.name,
        securityType: 'Common Stock',
        tradable: true,
        status: 'active',
        assetClass: 'us_equity',
        currency: item.currency || 'USD',
      })),
      metadata: { ...result.metadata, count: result.data.length },
    }
  },
  async enrichUniverseSymbols(symbols = [], options = {}) {
    const data = await Promise.all(symbols.map(async (symbol) => {
      try {
        const [quote, fundamentals] = await Promise.all([this.getQuote(symbol), this.getFundamentals(symbol)])
        let technical = null
        let earnings = null
        if (options.includeTechnical) {
          const history = await this.getHistoricalPrices(symbol, '1Y')
          const closes = history.data.map((candle) => candle.close)
          const periodReturn = (observations) => (
            closes.length > observations && closes.at(-observations - 1) > 0
              ? closes.at(-1) / closes.at(-observations - 1) - 1
              : null
          )
          technical = {
            ...calculateTechnicalIndicators(history.data),
            return1m: periodReturn(21),
            return3m: periodReturn(63),
            return6m: periodReturn(126),
            return1y: periodReturn(252),
          }
        }
        if (options.includeEarnings) {
          const latest = (await this.getEarnings(symbol)).data
          earnings = {
            ...latest,
            epsSurprisePercent: Number.isFinite(latest.epsActual) && Number.isFinite(latest.epsEstimate) && latest.epsEstimate !== 0
              ? (latest.epsActual - latest.epsEstimate) / Math.abs(latest.epsEstimate) : null,
            revenueSurprisePercent: Number.isFinite(latest.revenueActual) && Number.isFinite(latest.revenueEstimate) && latest.revenueEstimate !== 0
              ? (latest.revenueActual - latest.revenueEstimate) / Math.abs(latest.revenueEstimate) : null,
            epsConsecutiveBeats: null,
          }
        }
        return {
          symbol,
          status: 'evaluated',
          data: { quote, fundamentals: fundamentals.data, technical, earnings },
          metadata: { stale: false },
        }
      } catch (error) {
        return { symbol, status: 'unavailable', data: null, error: { code: error.code, message: error.message } }
      }
    }))
    return { data, metadata: metadata() }
  },
  async getQuote(symbol) {
    const { symbol: normalized, asset } = requireSymbol(symbol)
    return {
      data: {
        symbol: normalized,
        companyName: asset.name,
        price: asset.price,
        change: asset.change,
        changePercent: asset.changePercent,
        currency: 'USD',
        exchange: asset.exchange,
      },
      metadata: metadata(normalized),
    }
  },
  async getHistoricalPrices(symbol, range) {
    const { symbol: normalized } = requireSymbol(symbol)
    return { data: createDemoCandles(normalized, range), range, metadata: metadata(normalized) }
  },
  async getCompanyProfile(symbol) {
    const { symbol: normalized, asset } = requireSymbol(symbol)
    return {
      data: {
        symbol: normalized,
        companyName: asset.name,
        exchange: asset.exchange,
        sector: asset.sector,
        industry: asset.industry,
        description: asset.description,
        marketCap: asset.fundamentals.marketCap,
      },
      metadata: metadata(normalized),
    }
  },
  async getFundamentals(symbol) {
    const { symbol: normalized, asset } = requireSymbol(symbol)
    return { data: { ...asset.fundamentals }, metadata: metadata(normalized) }
  },
  async getEarnings(symbol) {
    const { symbol: normalized, asset } = requireSymbol(symbol)
    return { data: { ...asset.earnings }, metadata: metadata(normalized) }
  },
  async getFinancials() {
    return { data: [], metadata: metadata() }
  },
  async getNews(symbol) {
    const { symbol: normalized } = requireSymbol(symbol)
    return { data: [], metadata: metadata(normalized) }
  },
  async getMarketStatus() {
    return { data: { status: 'closed', description: 'Historical demo fixture; no live market status is available.' }, metadata: metadata() }
  },
  async getMarketIndices() {
    return { data: [], metadata: metadata() }
  },
}

export { DEMO_SYMBOLS }
