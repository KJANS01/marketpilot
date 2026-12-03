export const OVERVIEW_WIDGETS = Object.freeze([
  {
    id: 'paperPortfolio',
    labelKey: 'overview.widget.paperPortfolio',
    descriptionKey: 'overview.widget.paperPortfolio.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 0,
    requiredCapabilities: ['paperTrading'],
    supportedSettings: [],
    emptyStateKey: 'overview.empty.paperPortfolio',
  },
  {
    id: 'thingsToWatch',
    labelKey: 'overview.widget.thingsToWatch',
    descriptionKey: 'overview.widget.thingsToWatch.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 1,
    requiredCapabilities: ['researchSnapshots'],
    supportedSettings: ['observationCategories'],
    emptyStateKey: 'overview.empty.thingsToWatch',
  },
  {
    id: 'watchlistMovers',
    labelKey: 'overview.widget.watchlistMovers',
    descriptionKey: 'overview.widget.watchlistMovers.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 2,
    requiredCapabilities: ['watchlist', 'quotes'],
    supportedSettings: ['watchlistCount', 'watchlistSort'],
    emptyStateKey: 'overview.empty.watchlist',
  },
  {
    id: 'upcomingEarnings',
    labelKey: 'overview.widget.upcomingEarnings',
    descriptionKey: 'overview.widget.upcomingEarnings.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 3,
    requiredCapabilities: ['trackedSymbols', 'earnings'],
    supportedSettings: [],
    emptyStateKey: 'overview.empty.earnings',
  },
  {
    id: 'researchWatch',
    labelKey: 'overview.widget.researchWatch',
    descriptionKey: 'overview.widget.researchWatch.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 4,
    requiredCapabilities: ['researchSnapshots'],
    supportedSettings: ['researchCount', 'researchDimensions'],
    emptyStateKey: 'overview.empty.research',
  },
  {
    id: 'stockNews',
    labelKey: 'overview.widget.stockNews',
    descriptionKey: 'overview.widget.stockNews.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 5,
    requiredCapabilities: ['trackedSymbols', 'news'],
    supportedSettings: ['newsCount', 'newsPerTicker'],
    emptyStateKey: 'overview.empty.news',
  },
  {
    id: 'researchData',
    labelKey: 'overview.widget.researchData',
    descriptionKey: 'overview.widget.researchData.description',
    defaultVisible: true,
    configurable: true,
    defaultOrder: 6,
    requiredCapabilities: ['coverage'],
    supportedSettings: [],
    emptyStateKey: 'overview.empty.coverage',
  },
])

export const OVERVIEW_DIMENSIONS = Object.freeze([
  { id: 'valuation', labelKey: 'Valuation' },
  { id: 'growth', labelKey: 'Growth' },
  { id: 'profitability', labelKey: 'Profitability' },
  { id: 'financialHealth', labelKey: 'Financial Health' },
  { id: 'cashFlow', labelKey: 'Cash Flow' },
  { id: 'technical', labelKey: 'Technical Trend' },
])

export const OVERVIEW_OBSERVATION_CATEGORIES = Object.freeze(
  OVERVIEW_DIMENSIONS.map(({ id, labelKey }) => ({ id, labelKey })),
)

const WIDGET_IDS = OVERVIEW_WIDGETS.map(({ id }) => id)
const DIMENSION_IDS = OVERVIEW_DIMENSIONS.map(({ id }) => id)
const SORTS = ['watchlist', 'gainers', 'losers', 'largestMove']
const ROW_COUNTS = [3, 5, 10]

export const DEFAULT_OVERVIEW_CONFIG = Object.freeze({
  visibleWidgets: Object.freeze(OVERVIEW_WIDGETS
    .filter(({ defaultVisible }) => defaultVisible)
    .map(({ id }) => id)),
  widgetOrder: Object.freeze([...OVERVIEW_WIDGETS]
    .sort((left, right) => left.defaultOrder - right.defaultOrder)
    .map(({ id }) => id)),
  density: 'cozy',
  watchlistCount: 5,
  watchlistSort: 'watchlist',
  newsCount: 5,
  newsPerTicker: 2,
  researchCount: 3,
  researchDimensions: Object.freeze(['valuation', 'growth', 'profitability', 'financialHealth']),
  observationCategories: Object.freeze(DIMENSION_IDS),
})

function uniqueKnown(value, allowed, fallback) {
  if (!Array.isArray(value)) return [...fallback]
  return [...new Set(value.filter((item) => allowed.includes(item)))]
}

function boundedChoice(value, choices, fallback) {
  return choices.includes(value) ? value : fallback
}

export function normalizeOverviewConfig(saved) {
  const config = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  const order = uniqueKnown(config.widgetOrder, WIDGET_IDS, DEFAULT_OVERVIEW_CONFIG.widgetOrder)
  const visibleWidgets = uniqueKnown(config.visibleWidgets, WIDGET_IDS, DEFAULT_OVERVIEW_CONFIG.visibleWidgets)
  return {
    visibleWidgets,
    widgetOrder: [...order, ...WIDGET_IDS.filter((id) => !order.includes(id))],
    density: boundedChoice(config.density, ['cozy', 'compact'], DEFAULT_OVERVIEW_CONFIG.density),
    watchlistCount: boundedChoice(config.watchlistCount, ROW_COUNTS, DEFAULT_OVERVIEW_CONFIG.watchlistCount),
    watchlistSort: boundedChoice(config.watchlistSort, SORTS, DEFAULT_OVERVIEW_CONFIG.watchlistSort),
    newsCount: boundedChoice(config.newsCount, ROW_COUNTS, DEFAULT_OVERVIEW_CONFIG.newsCount),
    newsPerTicker: boundedChoice(config.newsPerTicker, [1, 2, 3], DEFAULT_OVERVIEW_CONFIG.newsPerTicker),
    researchCount: boundedChoice(config.researchCount, ROW_COUNTS, DEFAULT_OVERVIEW_CONFIG.researchCount),
    researchDimensions: uniqueKnown(config.researchDimensions, DIMENSION_IDS, DEFAULT_OVERVIEW_CONFIG.researchDimensions),
    observationCategories: uniqueKnown(config.observationCategories, DIMENSION_IDS, DEFAULT_OVERVIEW_CONFIG.observationCategories),
  }
}

export function getOverviewConfig(preferences) {
  return normalizeOverviewConfig(preferences?.stock_analysis_config?.overview)
}

export function getOverviewWidgets(config) {
  const normalized = normalizeOverviewConfig(config)
  const visible = new Set(normalized.visibleWidgets)
  return normalized.widgetOrder
    .filter((id) => visible.has(id))
    .map((id) => OVERVIEW_WIDGETS.find((widget) => widget.id === id))
    .filter(Boolean)
}
