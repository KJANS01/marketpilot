import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import test from 'node:test'
import { createServer } from 'vite'
import { Window } from 'happy-dom'

function createOverviewPlugin() {
  const modules = {
    market: '\0overview-test-market',
    paper: '\0overview-test-paper',
    auth: '\0overview-test-auth',
    profiles: '\0overview-test-profiles',
    supabase: '\0overview-test-supabase',
  }
  return {
    name: 'overview-ui-test-stubs',
    enforce: 'pre',
    resolveId(source) {
      if (source === '../services/marketData/marketDataService.js') return modules.market
      if (source === '../services/paperTradingService.js') return modules.paper
      if (source === '../auth/AuthContext.jsx') return modules.auth
      if (source === '../services/stockAnalysisProfileService.js') return modules.profiles
      if (source === './supabaseClient.js') return modules.supabase
      return null
    },
    load(id) {
      if (id === modules.market) return `
        const fixture = () => globalThis.__overviewFixture ?? {};
        const record = (kind, symbol) => globalThis.__overviewCalls.push(kind + ':' + symbol);
        async function get(kind, symbol) {
          record(kind, symbol);
          const value = fixture()[kind]?.[symbol];
          if (value === '__reject') throw new Error(kind + ' unavailable');
          return value ?? { data: null, metadata: {} };
        }
        export const marketDataService = {
          getQuote: (symbol) => get('quote', symbol),
          getEarnings: (symbol) => get('earnings', symbol),
          getNews: (symbol) => get('news', symbol),
          getFundamentals: (symbol) => get('fundamentals', symbol),
          getFinancials: (symbol) => get('financials', symbol),
        };
      `
      if (id === modules.paper) return `
        export const paperTradingService = {
          getState: () => globalThis.__overviewPaperState ?? { simulations: [], activeSimulationId: null },
          getActiveSimulation: () => null,
          getPositions: () => [...(globalThis.__overviewPositions ?? [])],
          subscribe: () => () => {},
        };
      `
      if (id === modules.auth) return `
        export function useAuth() {
          return {
            ...(globalThis.__overviewAuthState ?? {}),
            setPreferencesLocally: (value) => { globalThis.__overviewSavedPreferences = value; },
            refreshAccount: async () => {},
          };
        }
      `
      if (id === modules.profiles) return `
        export const FINANCIAL_ROWS = [];
        export const FUNDAMENTAL_METRICS = [];
        export const STOCK_ANALYSIS_SECTIONS = [];
        export const TECHNICAL_METRICS = [];
        export const stockAnalysisProfileService = {
          load: () => {},
          getProfiles: () => [],
          getActiveProfile: () => null,
          getDefaultProfile: () => null,
        };
      `
      if (id === modules.supabase) return 'export const supabase = globalThis.__overviewSupabase'
      return null
    },
  }
}

async function createHarness() {
  const vite = await createServer({
    appType: 'custom',
    logLevel: 'error',
    plugins: [createOverviewPlugin()],
    server: { middlewareMode: true },
  })
  const browser = new Window({ url: 'http://localhost/?page=Overview' })
  const previousGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    actEnvironment: globalThis.IS_REACT_ACT_ENVIRONMENT,
    fixture: globalThis.__overviewFixture,
    calls: globalThis.__overviewCalls,
    paperState: globalThis.__overviewPaperState,
    positions: globalThis.__overviewPositions,
    authState: globalThis.__overviewAuthState,
    supabase: globalThis.__overviewSupabase,
    savedPreferences: globalThis.__overviewSavedPreferences,
  }
  Object.assign(globalThis, {
    window: browser,
    document: browser.document,
    localStorage: browser.localStorage,
    HTMLElement: browser.HTMLElement,
    Node: browser.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
    __overviewCalls: [],
    __overviewFixture: {},
    __overviewPaperState: { simulations: [], activeSimulationId: null },
    __overviewPositions: [],
    __overviewAuthState: null,
    __overviewSupabase: null,
    __overviewSavedPreferences: null,
  })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: browser.navigator,
  })

  const roots = new Set()
  return {
    vite,
    browser,
    roots,
    mount(container) {
      const root = createRoot(container)
      roots.add(root)
      return root
    },
    async close() {
      for (const root of roots) await act(async () => root.unmount())
      roots.clear()
      browser.happyDOM.abort()
      await vite.close()
      for (const [key, value] of Object.entries(previousGlobals)) {
        if (key === 'navigator' || key === 'actEnvironment') continue
        const globalKey = ({
          fixture: '__overviewFixture',
          calls: '__overviewCalls',
          paperState: '__overviewPaperState',
          positions: '__overviewPositions',
          authState: '__overviewAuthState',
          supabase: '__overviewSupabase',
          savedPreferences: '__overviewSavedPreferences',
        })[key] || key
        if (value === undefined) delete globalThis[globalKey]
        else globalThis[globalKey] = value
      }
      if (previousGlobals.navigator === undefined) delete globalThis.navigator
      else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: previousGlobals.navigator })
      if (previousGlobals.actEnvironment === undefined) delete globalThis.IS_REACT_ACT_ENVIRONMENT
      else globalThis.IS_REACT_ACT_ENVIRONMENT = previousGlobals.actEnvironment
    },
  }
}

function researchSnapshot() {
  const source = {
    form: '10-K',
    status: 'VERIFIED',
    periodEnd: '2025-12-31',
    accessionNumber: 'current-accession',
  }
  const previousSource = { ...source, periodEnd: '2024-12-31', accessionNumber: 'previous-accession' }
  return {
    symbol: 'MSFT',
    updatedAt: '2026-12-01T00:00:00.000Z',
    assessment: {
      dimensions: [
        { category: 'valuation', state: 'Elevated' },
        { category: 'growth', state: 'Strong' },
        { category: 'profitability', state: 'Healthy' },
        { category: 'financialHealth', state: 'Healthy' },
        { category: 'cashFlow', state: 'Weak' },
        { category: 'technical', state: 'Weak' },
      ],
    },
    fundamentals: { trailingPe: 40 },
    latestAnnual: {
      periodType: 'annual',
      periodEnd: '2025-12-31',
      freeCashFlow: -10,
      sources: {
        freeCashFlow: source,
        revenue: source,
        operatingIncome: source,
        netIncome: source,
        totalDebt: source,
        cashAndEquivalents: source,
        shortTermInvestments: source,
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
        periodEnd: '2024-12-31',
        revenue: 100,
        operatingIncome: -10,
        netIncome: -5,
        sources: {
          revenue: previousSource,
          operatingIncome: previousSource,
          netIncome: previousSource,
        },
      },
    },
    coverage: {
      requiredMetricCount: 2,
      VerifiedCount: 1,
      CalculatedCount: 0,
      unresolvedMetrics: [{ metric: 'forwardPE', status: 'UNAVAILABLE' }],
      metrics: { trailingPE: { status: 'VERIFIED' } },
    },
  }
}

test('the mounted Overview page uses existing data, scopes output, and renders real-data states', async () => {
  const harness = await createHarness()
  let root
  try {
    const { default: Overview } = await harness.vite.ssrLoadModule('/src/pages/Overview.jsx')
    const researchStore = await harness.vite.ssrLoadModule('/src/pages/overviewResearchStore.js')
    const { setLocale } = await harness.vite.ssrLoadModule('/src/i18n.js')
    setLocale('en')
    await act(async () => {
      researchStore.setOverviewResearchOwner('user-1')
      researchStore.publishOverviewResearchSnapshot(researchSnapshot())
    })

    globalThis.__overviewPaperState = {
      simulations: [{ id: 'paper-1', state: 'ACTIVE', cash: 5000, baseCurrency: 'USD' }],
      activeSimulationId: 'paper-1',
    }
    globalThis.__overviewPositions = [{
      symbol: 'MSFT',
      companyName: 'Microsoft',
      quantity: 2,
      costBasis: 300,
      realizedPnL: 0,
    }]
    globalThis.__overviewFixture = {
      quote: {
        MSFT: { data: { price: 180, currency: 'USD', changePercent: -2.3 }, metadata: {} },
        NVDA: { data: { price: 50, currency: 'USD', changePercent: 3.2 }, metadata: {} },
        UNKNOWN: '__reject',
      },
      earnings: {
        MSFT: { data: { earningsStatus: 'confirmed', dateFields: { earningsAnnouncementDate: '2099-12-15' } } },
        NVDA: { data: { dateFields: { upcomingEstimatedDate: '2099-12-20' } } },
      },
      news: {
        MSFT: { data: [
          { headline: 'MSFT current story', publishedAt: new Date(Date.now() - 60_000).toISOString(), source: 'Provider' },
          { headline: 'MSFT second story', publishedAt: new Date(Date.now() - 120_000).toISOString(), source: 'Provider' },
        ] },
        NVDA: { data: [
          { headline: 'NVDA current story', publishedAt: new Date(Date.now() - 180_000).toISOString(), source: 'Provider' },
        ] },
      },
    }
    const openedSymbols = []
    const props = {
      profile: { display_name: 'Ada Lovelace' },
      authUser: { id: 'user-1', user_metadata: {} },
      preferences: {
        language: 'en',
        stock_analysis_config: {
          overview: { newsCount: 5, newsPerTicker: 1, density: 'cozy' },
        },
      },
      watchlist: [
        { symbol: 'MSFT', companyName: 'Microsoft' },
        { symbol: 'NVDA', companyName: 'NVIDIA' },
        { symbol: 'UNKNOWN', companyName: 'Unavailable quote' },
      ],
      onOpenStock: (symbol) => openedSymbols.push(symbol),
      onOpenPaperTrading() {},
      onOpenWatchlist() {},
      onOpenNews() {},
      onOpenSettings() {},
      onSearchStocks() {},
    }
    const container = harness.browser.document.createElement('div')
    harness.browser.document.body.append(container)
    root = harness.mount(container)
    await act(async () => {
      root.render(createElement(Overview, props))
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    assert.match(container.textContent, /Ada Lovelace/)
    assert.match(container.textContent, /\$5,360\.00/)
    assert.match(container.textContent, /\$180\.00/)
    assert.match(container.textContent, /UNKNOWN/)
    assert.match(container.textContent, /quote unavailable/i)
    assert.match(container.textContent, /MSFT current story/)
    assert.doesNotMatch(container.textContent, /MSFT second story/)
    assert.match(container.textContent, /NVDA current story/)
    assert.match(container.textContent, /Confirmed/)
    assert.match(container.textContent, /Estimated/)
    assert.doesNotMatch(container.textContent, /S&P 500|Market movers|Top gainers/)
    assert.equal(container.querySelector('.overview-page').classList.contains('overview-page--cozy'), true)
    assert.deepEqual(
      globalThis.__overviewCalls.filter((call) => call.startsWith('fundamentals:') || call.startsWith('financials:')),
      [],
    )
    for (const symbol of ['MSFT', 'NVDA', 'UNKNOWN']) {
      assert.equal(globalThis.__overviewCalls.filter((call) => call === `quote:${symbol}`).length, 1)
      assert.equal(globalThis.__overviewCalls.filter((call) => call === `earnings:${symbol}`).length, 1)
      assert.equal(globalThis.__overviewCalls.filter((call) => call === `news:${symbol}`).length, 1)
    }

    const symbolButton = [...container.querySelectorAll('.overview-symbol-link')]
      .find((button) => button.textContent.includes('NVDA'))
    await act(async () => symbolButton.dispatchEvent(new harness.browser.MouseEvent('click', { bubbles: true })))
    assert.deepEqual(openedSymbols, ['NVDA'])

    setLocale('nl')
    await act(async () => root.render(createElement(Overview, {
      ...props,
      preferences: { ...props.preferences, language: 'nl' },
      authUser: { id: 'user-1', user_metadata: {} },
    })))
    assert.match(container.textContent, /Goedemiddag|Goedemorgen|Goedenavond/)
    assert.match(container.textContent, /Virtuele portefeuille/)
    assert.match(container.textContent, /Volglijst/)
    assert.equal(globalThis.__overviewCalls.length, 9)

    setLocale('en')
    await act(async () => root.render(createElement(Overview, {
      ...props,
      preferences: {
        ...props.preferences,
        language: 'en',
        stock_analysis_config: {
          overview: { visibleWidgets: ['watchlistMovers'], density: 'compact' },
        },
      },
    })))
    assert.equal(container.querySelector('.overview-page').classList.contains('overview-page--compact'), true)
    assert.equal(container.querySelectorAll('.overview-widget').length, 1)
    assert.equal(container.querySelector('.overview-widget--watchlistMovers') !== null, true)
    assert.equal(globalThis.__overviewCalls.length, 9)

    await act(async () => root.unmount())
    root = null
    container.remove()
    await act(async () => {
      globalThis.__overviewPaperState = { simulations: [], activeSimulationId: null }
      globalThis.__overviewPositions = []
      researchStore.setOverviewResearchOwner('new-user')
    })
    globalThis.__overviewCalls = []
    const emptyContainer = harness.browser.document.createElement('div')
    harness.browser.document.body.append(emptyContainer)
    root = harness.mount(emptyContainer)
    await act(async () => {
      root.render(createElement(Overview, {
        ...props,
        authUser: { id: 'new-user', user_metadata: {} },
        profile: null,
        preferences: { language: 'en' },
        watchlist: [],
      }))
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    assert.match(emptyContainer.textContent, /No active paper portfolio yet/)
    assert.match(emptyContainer.textContent, /No watchlist companies yet/)
    assert.equal(emptyContainer.querySelector('.overview-widget--researchWatch').textContent.includes('No saved research assessments yet'), true)
    assert.deepEqual(globalThis.__overviewCalls, [])
  } finally {
    if (root) await act(async () => root.unmount())
    await researchStoreCleanup(harness)
    await harness.close()
  }
})

function researchStoreCleanup(harness) {
  return harness.vite.ssrLoadModule('/src/pages/overviewResearchStore.js')
    .then(({ setOverviewResearchOwner }) => setOverviewResearchOwner(null))
}

test('the actual Overview Settings screen saves per-user preferences and preserves Stock Analysis config', async () => {
  const harness = await createHarness()
  let root
  const upserts = []
  try {
    const { setLocale } = await harness.vite.ssrLoadModule('/src/i18n.js')
    const { DEFAULT_OVERVIEW_CONFIG } = await harness.vite.ssrLoadModule('/src/pages/overviewRegistry.js')
    setLocale('en')
    const initialPreferences = {
      language: 'en',
      stock_analysis_config: { annualHistoryLength: 8, periods: { growthPeriod: 'Latest FY' } },
    }
    globalThis.__overviewAuthState = {
      authUser: { id: 'user-one' },
      profile: null,
      preferences: initialPreferences,
      isAdmin: false,
    }
    globalThis.__overviewSupabase = {
      from(table) {
        assert.equal(table, 'user_preferences')
        return {
          upsert(payload, options) {
            upserts.push({ payload, options })
            return {
              select() {
                return { maybeSingle: async () => ({ data: payload, error: null }) }
              },
            }
          },
        }
      },
    }
    const { default: SettingsPage } = await harness.vite.ssrLoadModule('/src/pages/SettingsPage.jsx')

    const container = harness.browser.document.createElement('div')
    harness.browser.document.body.append(container)
    root = harness.mount(container)
    await act(async () => root.render(createElement(SettingsPage, { initialSection: 'Overview' })))

    const widgetCheckbox = [...container.querySelectorAll('.settings-option-row')]
      .find((row) => row.textContent.includes('News for My Stocks'))
      .querySelector('input[type="checkbox"]')
    const densitySelect = [...container.querySelectorAll('label')]
      .find((label) => label.textContent.includes('Density'))
      .querySelector('select')
    await act(async () => {
      widgetCheckbox.click()
      densitySelect.value = 'compact'
      densitySelect.dispatchEvent(new harness.browser.Event('change', { bubbles: true }))
    })
    await act(async () => container.querySelector('button.settings-primary').click())
    assert.equal(upserts[0].payload.user_id, 'user-one')
    assert.equal(upserts[0].options.onConflict, 'user_id')
    assert.equal(upserts[0].payload.stock_analysis_config.annualHistoryLength, 8)
    assert.equal(upserts[0].payload.stock_analysis_config.periods.growthPeriod, 'Latest FY')
    assert.equal(upserts[0].payload.stock_analysis_config.overview.density, 'compact')
    assert.equal(upserts[0].payload.stock_analysis_config.overview.visibleWidgets.includes('stockNews'), false)

    globalThis.__overviewAuthState = {
      ...globalThis.__overviewAuthState,
      authUser: { id: 'user-two' },
    }
    await act(async () => root.render(createElement(SettingsPage, { initialSection: 'Overview' })))
    await act(async () => container.querySelector('button.settings-primary').click())
    assert.equal(upserts[1].payload.user_id, 'user-two')

    await act(async () => container.querySelector('button.settings-secondary').click())
    assert.equal(upserts[2].payload.user_id, 'user-two')
    assert.equal(upserts[2].payload.stock_analysis_config.annualHistoryLength, 8)
    assert.deepEqual(upserts[2].payload.stock_analysis_config.overview, DEFAULT_OVERVIEW_CONFIG)
    assert.match(container.textContent, /Overview settings restored to defaults/)
  } finally {
    if (root) await act(async () => root.unmount())
    await harness.close()
  }
})
