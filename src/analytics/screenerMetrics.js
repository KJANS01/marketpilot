import { analyzeMarket } from './marketAnalysis.js'

export const SCREENER_METRICS = [
  { key: 'exchange', label: 'Exchange', group: 'Universe', type: 'text' },
  { key: 'securityType', label: 'Security type', group: 'Universe', type: 'text' },
  { key: 'price', label: 'Share price', group: 'Market size & price', format: 'money', sortType: 'number' },
  { key: 'dailyChangePercent', label: 'Daily change', group: 'Market size & price', format: 'percent', sortType: 'number' },
  { key: 'marketCap', label: 'Market capitalization', group: 'Market size & price', format: 'moneyCompact', sortType: 'number' },
  { key: 'enterpriseValue', label: 'Enterprise value', group: 'Market size & price', format: 'moneyCompact', sortType: 'number' },
  { key: 'week52Return', label: '52-week performance', group: 'Market size & price', format: 'percent', sortType: 'number' },
  { key: 'distanceFrom52WeekHigh', label: 'Distance from 52-week high', group: 'Market size & price', format: 'percent', sortType: 'number' },
  { key: 'distanceFrom52WeekLow', label: 'Distance from 52-week low', group: 'Market size & price', format: 'percent', sortType: 'number' },
  { key: 'trailingPe', label: 'Trailing P/E', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'forwardPe', label: 'Forward P/E', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'peg', label: 'PEG', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'priceSales', label: 'Price / sales', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'priceBook', label: 'Price / book', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'evEbitda', label: 'EV / EBITDA', group: 'Valuation', format: 'ratio', sortType: 'number' },
  { key: 'fcfYield', label: 'FCF yield', group: 'Valuation', format: 'percent', sortType: 'number' },
  { key: 'earningsYield', label: 'Earnings yield', group: 'Valuation', format: 'percent', sortType: 'number' },
  { key: 'revenueGrowth', label: 'Revenue growth YoY', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'revenueGrowth3Y', label: 'Revenue growth 3Y CAGR', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'revenueGrowth5Y', label: 'Revenue growth 5Y CAGR', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'epsGrowth', label: 'EPS growth YoY', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'epsGrowth3Y', label: 'EPS growth 3Y CAGR', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'epsGrowth5Y', label: 'EPS growth 5Y CAGR', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'freeCashFlowGrowth', label: 'FCF growth YoY', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'operatingIncomeGrowth', label: 'Operating income growth YoY', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'netIncomeGrowth', label: 'Net income growth YoY', group: 'Growth', format: 'percent', sortType: 'number' },
  { key: 'grossMargin', label: 'Gross margin', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'operatingMargin', label: 'Operating margin', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'netMargin', label: 'Net margin', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'roe', label: 'ROE', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'roa', label: 'ROA', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'roic', label: 'ROIC', group: 'Profitability', format: 'percent', sortType: 'number' },
  { key: 'freeCashFlow', label: 'Free cash flow', group: 'Cash flow', format: 'moneyCompact', sortType: 'number' },
  { key: 'operatingCashFlow', label: 'Operating cash flow', group: 'Cash flow', format: 'moneyCompact', sortType: 'number' },
  { key: 'cashConversion', label: 'Cash conversion', group: 'Cash flow', format: 'percent', sortType: 'number' },
  { key: 'debtEquity', label: 'Debt / equity', group: 'Financial health', format: 'ratio', sortType: 'number' },
  { key: 'netDebt', label: 'Net debt', group: 'Financial health', format: 'moneyCompact', sortType: 'number' },
  { key: 'netDebtEbitda', label: 'Net debt / EBITDA', group: 'Financial health', format: 'ratio', sortType: 'number' },
  { key: 'currentRatio', label: 'Current ratio', group: 'Financial health', format: 'ratio', sortType: 'number' },
  { key: 'quickRatio', label: 'Quick ratio', group: 'Financial health', format: 'ratio', sortType: 'number' },
  { key: 'cash', label: 'Cash', group: 'Financial health', format: 'moneyCompact', sortType: 'number' },
  { key: 'totalDebt', label: 'Total debt', group: 'Financial health', format: 'moneyCompact', sortType: 'number' },
  { key: 'dividendYield', label: 'Dividend yield', group: 'Shareholder return', format: 'percent', sortType: 'number' },
  { key: 'dividendPayoutRatio', label: 'Dividend payout ratio', group: 'Shareholder return', format: 'percent', sortType: 'number' },
  { key: 'dividendGrowth5Y', label: 'Dividend growth 5Y', group: 'Shareholder return', format: 'percent', sortType: 'number' },
  { key: 'sharesOutstandingGrowth', label: 'Share-count growth', group: 'Shareholder return', format: 'percent', sortType: 'number' },
  { key: 'rsi14', label: 'RSI (14)', group: 'Technical', format: 'number', sortType: 'number' },
  { key: 'relativeVolume', label: 'Relative volume', group: 'Technical', format: 'multiple', sortType: 'number' },
  { key: 'return1m', label: '1M return', group: 'Technical', format: 'percent', sortType: 'number' },
  { key: 'return3m', label: '3M return', group: 'Technical', format: 'percent', sortType: 'number' },
  { key: 'return6m', label: '6M return', group: 'Technical', format: 'percent', sortType: 'number' },
  { key: 'return1y', label: '1Y return', group: 'Technical', format: 'percent', sortType: 'number' },
  { key: 'epsSurprisePercent', label: 'Latest EPS surprise', group: 'Earnings', format: 'percent', sortType: 'number' },
  { key: 'revenueSurprisePercent', label: 'Latest revenue surprise', group: 'Earnings', format: 'percent', sortType: 'number' },
  { key: 'epsConsecutiveBeats', label: 'Consecutive EPS beats', group: 'Earnings', format: 'number', sortType: 'number' },
  { key: 'nextEarningsDate', label: 'Next earnings date', group: 'Earnings', format: 'text' },
  { key: 'priceVsSma20', label: 'Price vs SMA20', group: 'Technical states', format: 'status' },
  { key: 'priceVsSma50', label: 'Price vs SMA50', group: 'Technical states', format: 'status' },
  { key: 'priceVsSma200', label: 'Price vs SMA200', group: 'Technical states', format: 'status' },
  { key: 'sma20VsSma50', label: 'SMA20 vs SMA50', group: 'Technical states', format: 'status' },
  { key: 'sma50VsSma200', label: 'SMA50 vs SMA200', group: 'Technical states', format: 'status' },
  { key: 'macdDirection', label: 'MACD direction', group: 'Technical states', format: 'status' },
  { key: 'macdVsSignal', label: 'MACD vs signal', group: 'Technical states', format: 'status' },
  { key: 'trend', label: 'Trend', group: 'Technical states', format: 'status' },
  { key: 'signal', label: 'MarketPilot signal', group: 'MarketPilot analysis', format: 'status' },
  { key: 'valuationStatus', label: 'Valuation status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'growthStatus', label: 'Growth status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'profitabilityStatus', label: 'Profitability status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'financialHealthStatus', label: 'Financial health status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'momentumStatus', label: 'Momentum status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'trendStatus', label: 'Trend status', group: 'MarketPilot analysis', format: 'status' },
  { key: 'riskStatus', label: 'Risk status', group: 'MarketPilot analysis', format: 'status' },
]

export const DEFAULT_UNIVERSE_COLUMNS = [
  'companyName', 'symbol', 'exchange', 'securityType', 'price', 'dailyChangePercent', 'marketCap', 'forwardPe',
  'revenueGrowth', 'epsGrowth', 'operatingMargin', 'roe', 'fcfYield', 'rsi14',
  'priceVsSma200', 'signal',
]

export const PRESETS = {
  Growth: { revenueGrowth: { min: 0.2 }, epsGrowth: { min: 0.15 } },
  'Growth at reasonable valuation': { revenueGrowth: { min: 0.15 }, epsGrowth: { min: 0.15 }, forwardPe: { max: 30 } },
  Quality: { roe: { min: 0.15 }, operatingMargin: { min: 0.15 }, freeCashFlow: { min: 0 } },
  Value: { forwardPe: { min: 0, max: 20 }, freeCashFlow: { min: 0 }, debtEquity: { max: 1 } },
  'Long-term momentum': { priceVsSma200: { equals: 'above' }, sma50VsSma200: { equals: 'above' } },
  Dividend: { dividendYield: { min: 0.02 }, freeCashFlow: { min: 0 }, dividendPayoutRatio: { max: 0.7 } },
  'High growth': { revenueGrowth: { min: 0.15 }, epsGrowth: { min: 0.15 } },
  'Exceptional growth': { revenueGrowth: { min: 0.25 } },
  'Positive growth': { revenueGrowth: { min: 0 } },
  'High quality': { roe: { min: 0.15 }, operatingMargin: { min: 0.15 } },
  'Highly profitable': { netMargin: { min: 0.2 } },
  'Positive FCF': { freeCashFlow: { min: 0 } },
  'Low debt': { debtEquity: { max: 1 } },
  'Net cash': { netDebt: { max: 0 } },
  'Current ratio ≥ 1.5': { currentRatio: { min: 1.5 } },
  'Dividend payer': { dividendYield: { min: Number.EPSILON } },
  'Dividend yield ≥ 2%': { dividendYield: { min: 0.02 } },
  'Dividend yield ≥ 3%': { dividendYield: { min: 0.03 } },
  'Strong earnings beat': { epsSurprisePercent: { min: 0.1 } },
  'Potentially oversold': { rsi14: { max: 29.99 } },
  'Potentially overbought': { rsi14: { min: 70.01 } },
  'Long-term uptrend': { priceVsSma200: { equals: 'above' } },
  'Strong trend': { priceVsSma20: { equals: 'above' }, priceVsSma50: { equals: 'above' }, priceVsSma200: { equals: 'above' } },
}

export function filterUniverseDirectory(directory, {
  query = '',
  exchange = '',
  securityType = '',
  watchlistOnly = false,
  watchlistSymbols = new Set(),
} = {}) {
  const normalizedQuery = query.trim().toLowerCase()
  return directory.filter((entry) => {
    const companyName = entry.companyName || entry.name || ''
    return (!exchange || entry.exchange?.toUpperCase() === exchange.toUpperCase())
      && (!securityType || (entry.securityType || 'N/A') === securityType)
      && (!watchlistOnly || watchlistSymbols.has(entry.symbol))
      && (!normalizedQuery || `${entry.symbol} ${companyName}`.toLowerCase().includes(normalizedQuery))
  })
}

function compareStatus(value, other) {
  if (!Number.isFinite(value) || !Number.isFinite(other)) return null
  return value > other ? 'above' : value < other ? 'below' : 'equal'
}

function ratio(numerator, denominator) {
  return Number.isFinite(numerator) && Number.isFinite(denominator) && denominator !== 0
    ? numerator / denominator
    : null
}

function financialStatus({ debtEquity, currentRatio }) {
  if (!Number.isFinite(debtEquity) || !Number.isFinite(currentRatio)) return 'Insufficient data'
  if (debtEquity <= 1 && currentRatio >= 1) return 'Healthy'
  if (debtEquity > 2 || currentRatio < 1) return 'Caution'
  return 'Mixed'
}

export function buildScreenerRow(directoryEntry, enrichment) {
  const fundamentals = enrichment?.data?.fundamentals ?? {}
  const quote = enrichment?.data?.quote?.data ?? {}
  const technical = enrichment?.data?.technical ?? {}
  const earnings = enrichment?.data?.earnings ?? {}
  const price = quote.price
  const metrics = {
    ...fundamentals,
    symbol: directoryEntry.symbol,
    companyName: directoryEntry.companyName || directoryEntry.name,
    exchange: directoryEntry.exchange,
    securityType: directoryEntry.securityType || 'N/A',
    price,
    dailyChangePercent: quote.changePercent === null || quote.changePercent === undefined
      ? null
      : quote.changePercent / 100,
    epsSurprisePercent: earnings.epsSurprisePercent ?? null,
    revenueSurprisePercent: earnings.revenueSurprisePercent ?? null,
    epsConsecutiveBeats: earnings.epsConsecutiveBeats ?? null,
    nextEarningsDate: earnings.nextEarningsDate ?? null,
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
    operatingCashFlow: fundamentals.operatingCashFlow ?? null,
    cashConversion: fundamentals.cashConversion ?? null,
    netDebtEbitda: ratio(fundamentals.netDebt, fundamentals.ebitda),
    sharesOutstandingGrowth: fundamentals.sharesOutstandingGrowth ?? null,
    distanceFrom52WeekHigh: ratio(price, fundamentals.week52High) === null
      ? null
      : ratio(price, fundamentals.week52High) - 1,
    distanceFrom52WeekLow: ratio(price, fundamentals.week52Low) === null
      ? null
      : ratio(price, fundamentals.week52Low) - 1,
    priceVsSma20: compareStatus(price, technical.sma20),
    priceVsSma50: compareStatus(price, technical.sma50),
    priceVsSma200: compareStatus(price, technical.sma200),
    sma20VsSma50: compareStatus(technical.sma20, technical.sma50),
    sma50VsSma200: compareStatus(technical.sma50, technical.sma200),
    macdDirection: Number.isFinite(technical.macd)
      ? technical.macd > 0 ? 'positive' : technical.macd < 0 ? 'negative' : 'neutral'
      : null,
    macdVsSignal: compareStatus(technical.macd, technical.macdSignal),
    trend: technical.trendContext ?? null,
  }
  const indicatorSet = {
    ...technical,
    averageVolume: technical.averageVolume ?? null,
    currentVolume: technical.currentVolume ?? null,
  }
  const analysis = enrichment?.status === 'evaluated'
    ? analyzeMarket({ quote: { price }, fundamentals, indicators: indicatorSet })
    : { signal: 'INSUFFICIENT DATA' }
  metrics.signal = analysis.signal
  metrics.valuationStatus = !Number.isFinite(metrics.forwardPe) && !Number.isFinite(metrics.fcfYield)
    ? 'Insufficient data'
    : metrics.forwardPe > 40 && (!Number.isFinite(metrics.fcfYield) || metrics.fcfYield < 0)
      ? 'Elevated'
      : metrics.forwardPe <= 25 || (Number.isFinite(metrics.fcfYield) && metrics.fcfYield >= 0.04)
        ? 'Moderate'
        : 'Mixed'
  metrics.growthStatus = !Number.isFinite(metrics.revenueGrowth) || !Number.isFinite(metrics.epsGrowth)
    ? 'Insufficient data'
    : metrics.revenueGrowth > 0 && metrics.epsGrowth > 0 ? 'Positive'
      : metrics.revenueGrowth < 0 || metrics.epsGrowth < 0 ? 'Weak' : 'Mixed'
  metrics.profitabilityStatus = !Number.isFinite(metrics.roe) || !Number.isFinite(metrics.operatingMargin)
    ? 'Insufficient data'
    : metrics.roe >= 0.15 && metrics.operatingMargin >= 0.15 ? 'Strong'
      : metrics.roe < 0 || metrics.operatingMargin < 0 ? 'Weak' : 'Positive'
  metrics.financialHealthStatus = financialStatus(metrics)
  metrics.momentumStatus = !Number.isFinite(metrics.macd) || !Number.isFinite(metrics.macdSignal)
    ? 'Insufficient data'
    : metrics.macd > 0 && metrics.macd > metrics.macdSignal ? 'Positive'
      : metrics.macd < 0 && metrics.macd < metrics.macdSignal ? 'Negative' : 'Mixed'
  metrics.trendStatus = !Number.isFinite(metrics.sma50VsSma200) && !metrics.sma50VsSma200
    ? 'Insufficient data'
    : metrics.priceVsSma200 === 'above' && metrics.sma50VsSma200 === 'above' ? 'Bullish'
      : metrics.priceVsSma200 === 'below' && metrics.sma50VsSma200 === 'below' ? 'Bearish'
        : 'Neutral'
  metrics.riskStatus = !Number.isFinite(metrics.debtEquity) && !Number.isFinite(metrics.trailingPe)
    ? 'Insufficient data'
    : metrics.debtEquity > 2 || metrics.trailingPe > 50 || (Number.isFinite(metrics.freeCashFlow) && metrics.freeCashFlow < 0)
      ? 'Elevated'
      : 'No high-risk rule triggered'

  return {
    symbol: directoryEntry.symbol,
    companyName: directoryEntry.companyName || directoryEntry.name,
    exchange: directoryEntry.exchange,
    status: enrichment?.status ?? 'not-evaluated',
    enrichmentStatus: !enrichment ? 'Directory row loaded'
      : enrichment.status === 'loading' ? 'Enrichment loading'
        : enrichment.status === 'evaluated' ? 'Enrichment complete'
          : 'Enrichment unavailable',
    metrics,
    error: enrichment?.error ?? null,
    stale: enrichment?.metadata?.stale === true,
    technicalAvailable: Boolean(technical && Object.keys(technical).length),
    earningsAvailable: Number.isFinite(earnings.epsSurprisePercent)
      || Number.isFinite(earnings.revenueSurprisePercent),
    analysis,
  }
}

export function evaluateScreenerRow(row, filters) {
  let unknown = false
  let unavailable = false
  for (const [key, condition] of Object.entries(filters)) {
    if (!condition || Object.keys(condition).length === 0) continue
    const value = row.metrics[key]
    if (condition.equals !== undefined) {
      if (value === null || value === undefined || value === '') {
        unknown = true
        unavailable ||= row.status === 'unavailable'
      } else if (value !== condition.equals) {
        return 'NO MATCH'
      }
    }
    if (condition.min !== undefined || condition.max !== undefined) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        unknown = true
        unavailable ||= row.status === 'unavailable'
      } else if ((condition.min !== undefined && value < condition.min)
        || (condition.max !== undefined && value > condition.max)) {
        return 'NO MATCH'
      }
    }
  }
  return unavailable ? 'DATA UNAVAILABLE' : unknown ? 'NOT EVALUATED' : 'MATCH'
}

export function sortScreenerRows(rows, key, direction = 'desc') {
  const definition = SCREENER_METRICS.find((metric) => metric.key === key)
  return [...rows].sort((left, right) => {
    const leftValue = definition ? left.metrics[key] : left[key]
    const rightValue = definition ? right.metrics[key] : right[key]
    if (typeof leftValue === 'number' && typeof rightValue === 'number') {
      return direction === 'asc' ? leftValue - rightValue : rightValue - leftValue
    }
    return direction === 'asc'
      ? String(leftValue ?? '').localeCompare(String(rightValue ?? ''))
      : String(rightValue ?? '').localeCompare(String(leftValue ?? ''))
  })
}
