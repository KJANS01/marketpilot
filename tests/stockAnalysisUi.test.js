import assert from 'node:assert/strict'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import test from 'node:test'
import { createServer } from 'vite'
import fs from 'node:fs'
import { Window } from 'happy-dom'
import { getVisibleStockAnalysisSections } from '../src/pages/stockAnalysisFinancials.js'

const financialRow = (fiscalYear, periodEnd, revenue) => ({
  fiscalYear,
  periodType: 'annual',
  periodEnd,
  revenue,
  sources: { revenue: { form: '10-K', periodEnd, filedAt: `${fiscalYear + 1}-02-01`, accessionNumber: `${fiscalYear}-accession` } },
})

test('the Stock Analysis composition renders one chart volume label and one validated-years message', async () => {
  const vite = await createServer({
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true },
  })

  try {
    const {
      FinancialStatementResults,
      PriceChart,
      StockAnalysisProfileSection,
    } = await vite.ssrLoadModule('/src/pages/StockAnalysis.jsx')
    const visibleSections = getVisibleStockAnalysisSections(
      ['chart', 'financials', 'chart', 'financials'],
      new Set(['chart', 'financials']),
    )
    assert.deepEqual(visibleSections, ['chart', 'financials'])

    const chart = renderToStaticMarkup(createElement(StockAnalysisProfileSection, {
      section: 'chart',
      density: 'cozy',
    }, createElement(PriceChart, {
      candles: [{ timestamp: '2026-12-01T00:00:00Z', open: 10, high: 12, low: 9, close: 11, volume: 100 }],
      range: '1M',
      onRangeChange() {},
      loading: false,
      error: null,
      currency: 'USD',
      stale: false,
      metadata: { provider: 'alpaca', feedDescription: 'IEX', timestamp: '2026-12-02T00:00:00Z' },
      quote: { price: 11 },
      quoteTimestamp: '2026-12-02T00:00:00Z',
      options: { showRangeSelector: false, showModeSelector: false },
    })))
    assert.equal(chart.match(/Latest bar volume:/g)?.length, 1)

    const financials = renderToStaticMarkup(createElement(StockAnalysisProfileSection, {
      section: 'financials',
      density: 'compact',
    }, createElement(FinancialStatementResults, {
      annualFinancials: [
        financialRow(2025, '2025-12-31', 120),
        financialRow(2024, '2024-12-31', 100),
        financialRow(2023, null, 90),
      ],
      quarterlyFinancials: [],
      annualMetadata: { provider: 'SEC EDGAR' },
      currency: 'USD',
      options: { annualHistoryLength: 10 },
    })))
    assert.equal(financials.match(/validated fiscal years/g)?.length, 1)
    assert.match(financials, /Showing 2 of up to 10 validated fiscal years/)
    assert.doesNotMatch(financials, /FY2023/)
    assert.match(financials, /stock-profile-section compact/)
  } finally {
    await vite.close()
  }
})

test('the mounted StockAnalysis page renders each live section message once with duplicate profile entries', async () => {
  const authStub = {
    name: 'stock-analysis-test-auth',
    enforce: 'pre',
    resolveId(source) {
      if (source === '../auth/AuthContext.jsx') return '\0stock-analysis-test-auth'
      return null
    },
    load(id) {
      if (id === '\0stock-analysis-test-auth') {
        return 'export function useAuth() { return { preferences: null } }'
      }
      return null
    },
  }
  const vite = await createServer({
    appType: 'custom',
    logLevel: 'error',
    plugins: [authStub],
    server: { middlewareMode: true },
  })
  const browser = new Window()
  const previousGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    actEnvironment: globalThis.IS_REACT_ACT_ENVIRONMENT,
  }
  Object.assign(globalThis, {
    window: browser,
    document: browser.document,
    localStorage: browser.localStorage,
    HTMLElement: browser.HTMLElement,
    Node: browser.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: browser.navigator,
  })

  let root
  try {
    const { marketDataService } = await vite.ssrLoadModule('/src/services/marketData/marketDataService.js')
    const { default: StockAnalysis } = await vite.ssrLoadModule('/src/pages/StockAnalysis.jsx')
    const timestamp = '2026-12-01T00:00:00.000Z'
    const candle = { timestamp, open: 100, high: 102, low: 99, close: 101, volume: 12345 }
    const annualRows = [
      financialRow(2025, '2025-12-31', 120),
      financialRow(2024, '2024-12-31', 100),
    ]
    Object.assign(marketDataService, {
      getQuote: async (symbol) => ({
        data: { symbol, price: 101, change: 1, changePercent: 1 },
        metadata: { provider: 'finnhub', currency: 'USD', timestamp },
      }),
      getCompanyProfile: async (symbol) => ({
        data: { symbol, companyName: symbol, currency: 'USD' },
        metadata: { provider: 'finnhub' },
      }),
      getFundamentals: async () => ({ data: {}, metadata: { provider: 'finnhub' } }),
      getEarnings: async () => ({ data: {}, metadata: { provider: 'finnhub' } }),
      getAnalystData: async () => ({ data: {}, metadata: { provider: 'finnhub' } }),
      getFinancials: async (_symbol, period) => ({
        data: period === 'annual' ? annualRows : [],
        metadata: { provider: 'SEC EDGAR' },
      }),
      getNews: async () => ({ data: [], metadata: { provider: 'finnhub' } }),
      getMarketStatus: async () => ({ data: { status: 'closed' }, metadata: {} }),
      getHistoricalPrices: async () => ({
        data: [candle],
        metadata: { provider: 'alpaca', feedDescription: 'IEX', timestamp },
      }),
    })

    const config = {
      sections: ['chart', 'financials', 'chart', 'financials'],
      sectionOrder: ['chart', 'financials', 'chart', 'financials'],
      defaultSection: 'chart',
      density: 'cozy',
      chart: { range: '1M', showVolume: true, showRangeSelector: false, showModeSelector: false },
      financials: { annualHistoryLength: 10, annualSummary: false, annualMatrix: false },
      annualHistoryLength: 10,
    }

    for (const symbol of ['NVDA', 'MSFT', 'INTC']) {
      const container = browser.document.createElement('div')
      browser.document.body.append(container)
      root = createRoot(container)
      await act(async () => {
        root.render(createElement(StrictMode, null, createElement(StockAnalysis, {
          initialSymbol: symbol,
          watchlist: [],
          activeViewProfile: { id: 'duplicate-sections', name: 'Duplicate sections', config },
          profiles: [],
        })))
        await new Promise((resolve) => setTimeout(resolve, 20))
      })

      assert.equal(container.querySelectorAll('.stock-volume-caption').length, 1, `${symbol}: chart volume caption`)
      assert.equal(container.textContent.match(/Latest bar volume:/g)?.length, 1, `${symbol}: volume text`)
      assert.equal(container.querySelectorAll('#stock-profile-section-chart').length, 1, `${symbol}: chart section`)
      assert.equal(container.querySelectorAll('#stock-profile-section-financials').length, 1, `${symbol}: financial section`)
      assert.equal([...container.querySelectorAll('.stock-financial-empty')]
        .filter((element) => element.textContent.includes('validated fiscal years')).length, 1, `${symbol}: annual history message`)
      assert.equal(container.textContent.match(/validated fiscal years/g)?.length, 1, `${symbol}: validated-years text`)
      assert.match(container.textContent, /Latest bar volume: 12\.35K/)
      assert.match(container.textContent, /Showing 2 of up to 10 validated fiscal years/)
      await act(async () => root.unmount())
      root = null
      container.remove()
    }
  } finally {
    if (root) await act(async () => root.unmount())
    await vite.close()
    browser.happyDOM.abort()
    for (const [key, value] of Object.entries(previousGlobals)) {
      if (key === 'actEnvironment') {
        if (value === undefined) delete globalThis.IS_REACT_ACT_ENVIRONMENT
        else globalThis.IS_REACT_ACT_ENVIRONMENT = value
      } else if (value === undefined) delete globalThis[key]
      else if (key === 'navigator') {
        Object.defineProperty(globalThis, key, { configurable: true, value })
      } else globalThis[key] = value
    }
  }
})

test('Cozy and Compact use visibly different Stock Analysis table row spacing', () => {
  const css = fs.readFileSync('src/pages/StockAnalysis.css', 'utf8')
  assert.match(css, /\.stock-profile-section\.compact \.stock-financial-table th,[\s\S]*?padding-top: 6px; padding-bottom: 6px/)
  assert.match(css, /\.stock-profile-section:not\(\.compact\) \.stock-financial-table th,[\s\S]*?padding-top: 12px; padding-bottom: 12px/)
})

test('Stock Analysis transparency settings independently change rendered fundamentals', async () => {
  const vite = await createServer({
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true },
  })

  try {
    const { FundamentalGrid } = await vite.ssrLoadModule('/src/pages/StockAnalysis.jsx')
    const fundamentals = {
      revenue: 100,
      freeCashFlow: null,
      cash: 20,
      cashAndShortTermInvestments: { value: 30 },
      debtEquity: 0.5,
      debtEquityStatus: 'CALCULATED',
      calculatedFields: ['revenue', 'debtEquity'],
      financialHealthAsOf: '2025-12-31',
      dataSources: { debtEquity: 'Calculated from SEC EDGAR filings' },
      dataUnavailableReasons: { freeCashFlow: 'CapEx TTM unavailable: no compatible SEC concept.' },
    }
    const profile = (transparency) => ({
      fundamentalMetrics: ['revenue', 'freeCashFlow', 'cash', 'cashAndShortTermInvestments', 'debtEquity'],
      periods: { growthPeriod: 'Latest FY' },
      explanations: { fundamentals: 'on-click' },
      transparency,
    })
    const render = (transparency) => renderToStaticMarkup(createElement(FundamentalGrid, {
      fundamentals,
      currency: 'USD',
      profileConfig: profile(transparency),
    }))
    const full = render({
      showSources: true,
      showPeriods: true,
      showQuality: true,
      showCalculations: true,
      showUnavailable: true,
    })
    assert.match(full, /Calculated from SEC EDGAR filings/)
    assert.match(full, /2025-12-31/)
    assert.match(full, /Calculated/)
    assert.match(full, /CapEx TTM unavailable/)
    assert.match(full, /Cash &amp; short-term investments/)

    const sourcesOff = render({
      showSources: false,
      showPeriods: true,
      showQuality: true,
      showCalculations: true,
      showUnavailable: true,
    })
    assert.doesNotMatch(sourcesOff, /Calculated from SEC EDGAR filings/)

    const periodsOff = render({
      showSources: true,
      showPeriods: false,
      showQuality: true,
      showCalculations: true,
      showUnavailable: true,
    })
    assert.doesNotMatch(periodsOff, /financial-health-as-of/)

    const qualityOff = render({
      showSources: true,
      showPeriods: true,
      showQuality: false,
      showCalculations: true,
      showUnavailable: true,
    })
    assert.doesNotMatch(qualityOff, />Calculated</)

    const calculationsOff = render({
      showSources: true,
      showPeriods: true,
      showQuality: true,
      showCalculations: false,
      showUnavailable: true,
    })
    assert.match(calculationsOff, /aria-label="Free cash flow TTM: N\/A\. CapEx TTM unavailable/)
    assert.doesNotMatch(calculationsOff, /class="stock-value-reason"/)

    const unavailableOff = render({
      showSources: true,
      showPeriods: true,
      showQuality: true,
      showCalculations: true,
      showUnavailable: false,
    })
    assert.doesNotMatch(unavailableOff, /Free cash flow TTM/)
  } finally {
    await vite.close()
  }
})
