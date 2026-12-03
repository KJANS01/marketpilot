export const STOCK_ANALYSIS_SECTION_REGISTRY = Object.freeze([
  { id: 'quote', label: 'Snapshot', order: 10, defaultVisible: true, configurable: true, childMetrics: ['marketCap'] },
  { id: 'chart', label: 'Historical Chart', order: 20, defaultVisible: true, configurable: true, childMetrics: [] },
  { id: 'snapshot', label: 'Long-term Assessment', order: 30, defaultVisible: true, configurable: true, childMetrics: [] },
  { id: 'valuation', label: 'Valuation', order: 40, defaultVisible: true, configurable: true, childMetrics: ['trailingPe', 'forwardPe', 'peg', 'priceSales', 'priceBook', 'evEbitda', 'fcfYield'] },
  { id: 'growth', label: 'Growth', order: 50, defaultVisible: true, configurable: true, childMetrics: ['revenueGrowth', 'revenueGrowth3Y', 'revenueGrowth5Y', 'epsGrowth', 'operatingIncomeGrowth', 'netIncomeGrowth', 'freeCashFlowGrowth'] },
  { id: 'profitability', label: 'Profitability', order: 60, defaultVisible: true, configurable: true, childMetrics: ['grossMargin', 'operatingMargin', 'netMargin', 'roe', 'roic', 'cashConversion'] },
  { id: 'financialHealth', label: 'Financial Health', order: 70, defaultVisible: true, configurable: true, childMetrics: ['cash', 'cashAndShortTermInvestments', 'totalDebt', 'netDebt', 'debtEquity', 'currentRatio', 'quickRatio'] },
  { id: 'cashFlow', label: 'Cash Flow', order: 80, defaultVisible: true, configurable: true, childMetrics: ['operatingCashFlow', 'freeCashFlow', 'fcfMargin', 'fcfYield', 'operatingCashConversion', 'freeCashConversion'] },
  { id: 'financials', label: 'Financial History', order: 90, defaultVisible: true, configurable: true, childMetrics: ['revenue', 'grossProfit', 'operatingIncome', 'netIncome', 'dilutedEPS', 'operatingCashFlow', 'capitalExpenditure', 'freeCashFlow'] },
  { id: 'technicals', label: 'Technical Analysis', order: 100, defaultVisible: true, configurable: true, childMetrics: ['SMA (20)', 'SMA (50)', 'SMA (200)', 'EMA (12 / 26)', 'RSI (14)', 'MACD', 'Volume average (20)'] },
  { id: 'earnings', label: 'Earnings', order: 110, defaultVisible: true, configurable: true, childMetrics: [] },
  { id: 'analyst', label: 'Analyst Expectations', order: 120, defaultVisible: true, configurable: true, childMetrics: ['forwardPe', 'priceTarget', 'epsEstimate', 'revenueEstimate'] },
  { id: 'news', label: 'News', order: 130, defaultVisible: true, configurable: true, childMetrics: [] },
  { id: 'dataQuality', label: 'Data Quality', order: 140, defaultVisible: true, configurable: true, childMetrics: [] },
])

export const STOCK_ANALYSIS_METRIC_REGISTRY = Object.freeze([
  { id: 'revenueGrowth', label: 'Revenue growth', periodTypes: ['Latest FY', 'TTM', 'Latest quarter', '3Y CAGR', '5Y CAGR'], group: 'Growth', defaultVisible: true, configurable: true },
  { id: 'revenue', label: 'Revenue — TTM', periodTypes: ['Latest FY', 'TTM'], group: 'Cash Flow', defaultVisible: true, configurable: true },
  { id: 'netIncome', label: 'Net Income — TTM', periodTypes: ['Latest FY', 'TTM'], group: 'Profitability', defaultVisible: true, configurable: true },
  { id: 'freeCashFlow', label: 'Free Cash Flow — TTM', periodTypes: ['Latest FY', 'TTM'], group: 'Cash Flow', defaultVisible: true, configurable: true },
  { id: 'cashAndCashEquivalents', label: 'Cash and cash equivalents', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'cashAndShortTermInvestments', label: 'Cash & short-term investments', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'totalDebt', label: 'Total Debt', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'debtEquity', label: 'Debt / Equity', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'netDebt', label: 'Net Debt', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'roe', label: 'ROE', periodTypes: ['TTM'], group: 'Profitability', defaultVisible: true, configurable: true },
  { id: 'roic', label: 'ROIC', periodTypes: ['TTM'], group: 'Profitability', defaultVisible: true, configurable: true },
  { id: 'quickRatio', label: 'Quick Ratio', periodTypes: ['Point in time'], group: 'Financial Health', defaultVisible: true, configurable: true },
  { id: 'operatingCashConversion', label: 'Operating cash conversion', periodTypes: ['TTM'], group: 'Cash Flow', defaultVisible: true, configurable: true },
])

export function registerStockAnalysisMetric(definition) {
  if (!definition?.id || !definition.label) throw new TypeError('Metric registration requires id and label.')
  return { ...definition, configurable: definition.configurable !== false }
}
