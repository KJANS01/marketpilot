import assert from 'node:assert/strict'
import test from 'node:test'
import { buildThingsToWatch, calculateCoverageSummary, getRelevantNews, getUpcomingEarnings, loadOverviewData, sortWatchlistMovers, uniqueTrackedSymbols } from '../src/pages/overviewData.js'
import { DEFAULT_OVERVIEW_CONFIG, getOverviewConfig, getOverviewWidgets, normalizeOverviewConfig, OVERVIEW_WIDGETS } from '../src/pages/overviewRegistry.js'
import { getOverviewResearchSnapshots, publishOverviewResearchSnapshot, setOverviewResearchOwner } from '../src/pages/overviewResearchStore.js'

const source = {
  form: '10-K',
  status: 'VERIFIED',
  periodEnd: '2025-12-31',
  accessionNumber: 'current-accession',
}
const previousSource = { ...source, periodEnd: '2024-12-31', accessionNumber: 'previous-accession' }

function researchedSnapshot(overrides = {}) {
  const metricSource = { ...source }
  const latestAnnual = {
    periodType: 'annual',
    periodEnd: '2025-12-31',
    freeCashFlow: -10,
    sources: {
      freeCashFlow: metricSource,
      revenue: metricSource,
      operatingIncome: metricSource,
      netIncome: metricSource,
      totalDebt: metricSource,
      cashAndEquivalents: metricSource,
      shortTermInvestments: metricSource,
    },
    revenueYoy: 0.2,
    operatingIncome: -30,
    netIncome: -20,
    netDebt: -25,
    netDebtStatus: 'CALCULATED',
    canonicalDebt: { status: 'VERIFIED', components: [{ concept: 'totalDebt', value: 25 }] },
    cashAndShortTermInvestments: {
      status: 'VERIFIED',
      components: [
        { concept: 'cashAndEquivalents', value: 50 },
        { concept: 'shortTermInvestments', value: 0 },
      ],
    },
    priorComparable: {
      revenue: 100,
      operatingIncome: -10,
      netIncome: -5,
      periodEnd: '2024-12-31',
      sources: {
        revenue: previousSource,
        operatingIncome: previousSource,
        netIncome: previousSource,
      },
    },
  }
  return {
    symbol: 'MSFT',
    updatedAt: '2026-12-01T00:00:00.000Z',
    fundamentals: { trailingPe: 40 },
    latestAnnual,
    coverage: {
      requiredMetricCount: 2,
      VerifiedCount: 1,
      CalculatedCount: 0,
      unresolvedMetrics: [{ metric: 'forwardPE', status: 'UNAVAILABLE' }],
      metrics: { trailingPE: { status: 'VERIFIED' } },
    },
    assessment: {
      dimensions: [
        { category: 'valuation', state: 'Elevated' },
        { category: 'technical', state: 'Weak' },
      ],
    },
    ...overrides,
  }
}

test('Overview defaults are safe for legacy preferences and ignore unsupported settings', () => {
  const fromLegacy = getOverviewConfig({ stock_analysis_config: { annualHistoryLength: 5 } })
  assert.deepEqual(fromLegacy, normalizeOverviewConfig(DEFAULT_OVERVIEW_CONFIG))
  const normalized = normalizeOverviewConfig({
    visibleWidgets: ['paperPortfolio', 'unsupported'],
    widgetOrder: ['watchlistMovers'],
    density: 'compact',
    watchlistCount: 10,
    watchlistSort: 'gainers',
    newsCount: 3,
    newsPerTicker: 1,
    researchCount: 5,
    researchDimensions: ['growth', 'unsupported'],
    observationCategories: ['cashFlow'],
    provider: 'mock',
    providerSecret: 'must-not-be-persisted',
  })
  assert.deepEqual(normalized.visibleWidgets, ['paperPortfolio'])
  assert.deepEqual(normalized.widgetOrder.slice(0, 2), ['watchlistMovers', 'paperPortfolio'])
  assert.equal(normalized.density, 'compact')
  assert.equal(normalized.watchlistCount, 10)
  assert.equal(normalized.watchlistSort, 'gainers')
  assert.equal(normalized.provider, undefined)
  assert.equal(normalized.providerSecret, undefined)
})

test('Overview registry drives the visible widget order and default settings controls', () => {
  const config = normalizeOverviewConfig({
    visibleWidgets: ['watchlistMovers', 'paperPortfolio'],
    widgetOrder: ['watchlistMovers', 'paperPortfolio'],
  })
  assert.deepEqual(getOverviewWidgets(config).map(({ id }) => id), ['watchlistMovers', 'paperPortfolio'])
  assert.equal(OVERVIEW_WIDGETS.length, 7)
  assert.ok(OVERVIEW_WIDGETS.every(({ requiredCapabilities, supportedSettings }) => (
    Array.isArray(requiredCapabilities) && Array.isArray(supportedSettings)
  )))
})

test('watchlist sorting respects order and retains stocks with unavailable quotes', () => {
  const watchlist = [{ symbol: 'MSFT' }, { symbol: 'NVDA' }, { symbol: 'UNKNOWN' }]
  const quotes = {
    MSFT: { data: { changePercent: -1.5 } },
    NVDA: { data: { changePercent: 3.2 } },
  }
  assert.deepEqual(sortWatchlistMovers(watchlist, quotes, 'watchlist').map(({ symbol }) => symbol), ['MSFT', 'NVDA', 'UNKNOWN'])
  assert.deepEqual(sortWatchlistMovers(watchlist, quotes, 'gainers').map(({ symbol }) => symbol), ['NVDA', 'MSFT', 'UNKNOWN'])
  assert.deepEqual(sortWatchlistMovers(watchlist, quotes, 'losers').map(({ symbol }) => symbol), ['MSFT', 'NVDA', 'UNKNOWN'])
  assert.deepEqual(sortWatchlistMovers(watchlist, quotes, 'largestMove').map(({ symbol }) => symbol), ['NVDA', 'MSFT', 'UNKNOWN'])
})

test('watchlist and paper positions are deduplicated and portfolio symbols take priority', () => {
  assert.deepEqual(
    uniqueTrackedSymbols([{ symbol: 'MSFT' }, { symbol: 'NVDA' }], [{ symbol: 'MSFT' }, { symbol: 'COST' }]),
    ['MSFT', 'COST', 'NVDA'],
  )
})

test('upcoming earnings excludes past, malformed, and unqualified fallback dates', () => {
  const events = getUpcomingEarnings([
    { symbol: 'PAST', result: { data: { nextEarningsDate: '2026-12-01' } } },
    { symbol: 'FALLBACK', result: { data: { nextEarningsDate: '2099-01-01' } } },
    { symbol: 'INVALID', result: { data: { dateFields: { upcomingEstimatedDate: '2099-02-31' } } } },
    { symbol: 'EST', result: { data: { dateFields: { upcomingEstimatedDate: '2099-03-01' } } } },
    { symbol: 'CONF', result: { data: { earningsStatus: 'confirmed', dateFields: { earningsAnnouncementDate: '2099-02-01' } } } },
  ], Date.parse('2026-12-03T12:00:00Z'))
  assert.deepEqual(events.map(({ symbol, status }) => [symbol, status]), [
    ['CONF', 'confirmed'],
    ['EST', 'estimated'],
  ])
})

test('news is date ordered, only uses provided tracked entries, and respects per-ticker limits', () => {
  const entries = [
    { symbol: 'MSFT', result: { data: [
      { headline: 'MSFT newest', publishedAt: '2026-12-02T00:00:00Z' },
      { headline: 'MSFT older', publishedAt: '2026-12-01T00:00:00Z' },
    ] } },
    { symbol: 'NVDA', result: { data: [
      { headline: 'NVDA news', publishedAt: '2026-12-01T12:00:00Z' },
      { headline: 'NVDA future', publishedAt: '2099-01-01T00:00:00Z' },
    ] } },
  ]
  const news = getRelevantNews(entries, { count: 5, maxPerTicker: 1, now: Date.parse('2026-12-03T00:00:00Z') })
  assert.deepEqual(news.map(({ symbol, headline }) => [symbol, headline]), [
    ['MSFT', 'MSFT newest'],
    ['NVDA', 'NVDA news'],
  ])
  assert.deepEqual(getRelevantNews(entries, { count: 0, maxPerTicker: 2 }), [])
})

test('Things to Watch uses only source-backed canonical observations and prioritizes tracked companies', () => {
  const msft = researchedSnapshot()
  const nvda = { ...researchedSnapshot(), symbol: 'NVDA' }
  const observations = buildThingsToWatch([nvda, msft], {
    prioritySymbols: ['MSFT', 'NVDA'],
    categories: ['valuation', 'growth', 'profitability', 'financialHealth', 'cashFlow', 'technical'],
    limit: 5,
  })
  assert.deepEqual(observations.map(({ symbol, category }) => [symbol, category]), [
    ['MSFT', 'valuation'],
    ['MSFT', 'cashFlow'],
    ['MSFT', 'financialHealth'],
    ['MSFT', 'growth'],
    ['MSFT', 'technical'],
  ])
  assert.deepEqual(observations.map(({ messageKey }) => messageKey), [
    'overview.observation.elevatedValuation',
    'overview.observation.negativeFcf',
    'overview.observation.netCash',
    'overview.observation.growthLosses',
    'overview.observation.weakTechnical',
  ])
})

test('Things to Watch suppresses unavailable, disputed, or incomplete metrics', () => {
  const disputed = researchedSnapshot({
    fundamentals: { trailingPe: 40 },
    coverage: {
      metrics: { trailingPE: { status: 'DISPUTED' } },
    },
    latestAnnual: {
      freeCashFlow: -10,
      sources: {
        freeCashFlow: { ...source, status: 'DISPUTED' },
        revenue: null,
        operatingIncome: null,
        netIncome: null,
      },
      netDebt: -25,
      netDebtStatus: 'CALCULATED',
      canonicalDebt: { status: 'DISPUTED' },
      cashAndShortTermInvestments: {
        status: 'VERIFIED',
        components: [
          { concept: 'cashAndEquivalents', value: 50 },
          { concept: 'shortTermInvestments', value: 0 },
        ],
      },
    },
    assessment: { dimensions: [{ category: 'valuation', state: 'Elevated' }] },
  })
  assert.deepEqual(buildThingsToWatch([disputed], {
    prioritySymbols: ['MSFT'],
    categories: ['valuation', 'growth', 'financialHealth', 'cashFlow', 'technical'],
  }), [])
})

test('coverage percentages require a stable denominator and count only available statuses', () => {
  const coverage = calculateCoverageSummary([
    { coverage: { requiredMetricCount: 2, VerifiedCount: 1, CalculatedCount: 1, unresolvedMetrics: [] } },
    { coverage: { requiredMetricCount: 2, VerifiedCount: 1, CalculatedCount: 0, unresolvedMetrics: [{ metric: 'peg' }] } },
  ])
  assert.equal(coverage.companyCount, 2)
  assert.equal(coverage.availablePercent, 75)
  assert.equal(coverage.unresolvedMetricCount, 1)
  assert.equal(calculateCoverageSummary([
    { coverage: { requiredMetricCount: 2 } },
    { coverage: { requiredMetricCount: 3 } },
  ]), null)
  assert.equal(calculateCoverageSummary([]), null)
})

test('Overview requests each existing dataset once per distinct symbol and does not request full analysis', async () => {
  const calls = []
  const service = Object.fromEntries(['getQuote', 'getEarnings', 'getNews', 'getFundamentals', 'getFinancials'].map((method) => [
    method,
    async (symbol) => {
      calls.push(`${method}:${symbol}`)
      return { data: symbol }
    },
  ]))
  const results = await loadOverviewData({
    quoteSymbols: ['MSFT', 'MSFT', 'NVDA'],
    eventSymbols: ['MSFT', 'NVDA', 'MSFT'],
    service,
  })
  assert.deepEqual(calls, [
    'getQuote:MSFT',
    'getQuote:NVDA',
    'getEarnings:MSFT',
    'getNews:MSFT',
    'getEarnings:NVDA',
    'getNews:NVDA',
  ])
  assert.equal(results.length, 6)
})

test('research snapshots are in-memory and cleared when the signed-in user changes', () => {
  setOverviewResearchOwner('user-a')
  assert.equal(publishOverviewResearchSnapshot(researchedSnapshot()), true)
  assert.equal(getOverviewResearchSnapshots(['MSFT']).length, 1)
  setOverviewResearchOwner('user-b')
  assert.deepEqual(getOverviewResearchSnapshots(), [])
  setOverviewResearchOwner(null)
})
