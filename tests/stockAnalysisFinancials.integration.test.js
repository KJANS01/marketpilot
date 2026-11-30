import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import test from 'node:test'
import { createServer } from 'vite'
import { createMarketDataService } from '../src/services/marketData/marketDataService.js'
import { finnhubProvider } from '../src/services/marketData/providers/finnhubProvider.js'
import {
  createStockAnalysisRequestGuard,
  loadStockAnalysisData,
} from '../src/pages/stockAnalysisFinancials.js'

const issuers = [
  ['INTC', ['annual', 'quarterly']],
  ['NVDA', ['annual', 'quarterly']],
  ['AAPL', ['annual', 'quarterly']],
  ['MSFT', ['annual', 'quarterly']],
  ['AMZN', ['annual']],
  ['META', ['annual']],
  ['GOOGL', ['annual']],
  ['TSLA', ['annual']],
]

function financialRow(symbol, periodType, { missingOperatingIncome = false } = {}) {
  const form = periodType === 'annual' ? '10-K' : '10-Q'
  const source = {
    form,
    filedAt: periodType === 'annual' ? '2026-02-01' : '2026-05-01',
    periodEnd: periodType === 'annual' ? '2025-12-27' : '2026-03-28',
    directOrCalculated: 'direct',
    accessionNumber: `${symbol}-${periodType}-accession`,
    currency: 'USD',
    unit: 'USD',
  }
  const values = {
    revenue: 52_000_000_000,
    grossProfit: 20_000_000_000,
    operatingIncome: 10_000_000_000,
    netIncome: 8_000_000_000,
    dilutedEPS: 2.5,
    operatingCashFlow: 12_000_000_000,
    capitalExpenditure: 4_000_000_000,
    freeCashFlow: 8_000_000_000,
  }
  const sources = Object.fromEntries(Object.keys(values).map((key) => [
    key,
    { ...source, ...(key === 'freeCashFlow' ? { directOrCalculated: 'calculated' } : {}) },
  ]))
  const unavailableReasons = {}
  if (missingOperatingIncome) {
    values.operatingIncome = null
    delete sources.operatingIncome
    unavailableReasons.operatingIncome = 'No compatible SEC XBRL concept was reported for this filing period.'
  }
  return {
    fiscalYear: periodType === 'annual' ? 2025 : 2026,
    fiscalQuarter: periodType === 'quarterly' ? 1 : null,
    periodType,
    periodEnd: source.periodEnd,
    filedAt: source.filedAt,
    form,
    currency: 'USD',
    ...values,
    sources,
    unavailableReasons,
  }
}

function testService(financialService) {
  return {
    getQuote: async (symbol) => ({ data: { symbol, price: 100 }, metadata: { provider: 'finnhub' } }),
    getCompanyProfile: async (symbol) => ({ data: { symbol, companyName: `${symbol} Corporation` } }),
    getFundamentals: async () => ({ data: { forwardPe: 20 } }),
    getEarnings: async () => ({ data: { forwardEps: 5 } }),
    getFinancials: (symbol, period) => financialService.getFinancials(symbol, period),
    getNews: async () => ({ data: [] }),
    getMarketStatus: async () => ({ data: { status: 'open' } }),
  }
}

test('Stock Analysis uses SEC statements generically across supported issuers and periods', async () => {
  const vite = await createServer({
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true },
  })
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window

  try {
    const stockAnalysisModule = await vite.ssrLoadModule('/src/pages/StockAnalysis.jsx')
    const FinancialStatementResults = stockAnalysisModule.FinancialStatementResults
    globalThis.window = { location: { origin: 'https://marketpilot.test' } }
    const requestedUrls = []
    globalThis.fetch = async (input) => {
      const url = new URL(input)
      requestedUrls.push(url)
      const symbol = url.searchParams.get('symbol')
      const period = url.searchParams.get('period')
      if (symbol === 'UNKNOWN') {
        return Response.json({ error: { code: 'SEC_CIK_NOT_FOUND', message: 'No SEC mapping.' } }, { status: 404 })
      }
      if (symbol === 'FAIL') {
        return Response.json({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'SEC unavailable.' } }, { status: 502 })
      }
      return Response.json({
        data: {
          data: [financialRow(symbol, period)],
          metadata: { provider: 'SEC EDGAR', sourceType: 'reported filing' },
        },
        metadata: { provider: 'Finnhub', timestamp: '2026-06-01T00:00:00.000Z' },
      })
    }

    const financialService = createMarketDataService(finnhubProvider)
    const service = testService(financialService)
    for (const [symbol, periods] of issuers) {
      const state = await loadStockAnalysisData(symbol, service)
      assert.equal(state.error, undefined)
      assert.equal(state.data.quote.data.symbol, symbol)
      for (const period of periods) {
        const key = period === 'annual' ? 'annualFinancials' : 'quarterlyFinancials'
        const result = state.data[key]
        const expectedForm = period === 'annual' ? '10-K' : '10-Q'
        assert.equal(result.metadata.provider, 'SEC EDGAR')
        assert.equal(result.data[0].periodType, period)
        assert.equal(result.data[0].form, expectedForm)
        assert.equal(result.data[0].fiscalYear, period === 'annual' ? 2025 : 2026)
        assert.equal(result.data[0].periodEnd, period === 'annual' ? '2025-12-27' : '2026-03-28')
        assert.equal(result.data[0].filedAt, period === 'annual' ? '2026-02-01' : '2026-05-01')
        assert.equal(result.data[0].sources.revenue.directOrCalculated, 'direct')

        const markup = renderToStaticMarkup(createElement(FinancialStatementResults, {
          annualFinancials: state.data.annualFinancials.data,
          quarterlyFinancials: state.data.quarterlyFinancials.data,
          annualMetadata: state.data.annualFinancials.metadata,
          quarterlyMetadata: state.data.quarterlyFinancials.metadata,
          currency: 'USD',
        }))
        assert.ok(markup.includes(`SEC · ${expectedForm}`))
        assert.ok(markup.includes('$52B'))
        assert.doesNotMatch(markup, /finnhub reported periods/i)
      }
    }

    for (const [symbol] of issuers) {
      for (const period of ['annual', 'quarterly']) {
        assert.ok(requestedUrls.some((url) => url.pathname === '/api/market/financials'
          && url.searchParams.get('symbol') === symbol
          && url.searchParams.get('period') === period))
      }
    }

    const missingConcept = financialRow('TEST', 'annual', { missingOperatingIncome: true })
    const missingMarkup = renderToStaticMarkup(createElement(FinancialStatementResults, {
      annualFinancials: [missingConcept],
      quarterlyFinancials: [],
      annualMetadata: { provider: 'SEC EDGAR' },
      currency: 'USD',
    }))
    assert.ok(missingMarkup.includes('$52B'))
    assert.ok(missingMarkup.includes('SEC · 10-K'))
    assert.match(missingMarkup, /N\/A/)
    assert.ok(missingMarkup.includes('No compatible SEC XBRL concept was reported'))
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
    await vite.close()
  }
})

test('unmapped symbols and SEC failures remain isolated to financial statements', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  globalThis.window = { location: { origin: 'https://marketpilot.test' } }
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    const code = url.searchParams.get('symbol') === 'UNKNOWN' ? 'SEC_CIK_NOT_FOUND' : 'UPSTREAM_UNAVAILABLE'
    return Response.json({ error: { code, message: 'Financial statements unavailable.' } }, { status: 502 })
  }

  try {
    const service = testService(createMarketDataService(finnhubProvider))
    for (const [symbol, expectedCode] of [['UNKNOWN', 'SEC_CIK_NOT_FOUND'], ['FAIL', 'UPSTREAM_UNAVAILABLE']]) {
      const result = await loadStockAnalysisData(symbol, service)
      assert.equal(result.error, undefined)
      assert.equal(result.data.quote.data.symbol, symbol)
      assert.equal(result.data.profile.data.symbol, symbol)
      assert.equal(result.data.annualFinancials, null)
      assert.equal(result.data.errors.annualFinancials.code, expectedCode)
      assert.equal(result.data.errors.quarterlyFinancials.code, expectedCode)
    }
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('cancelled symbol requests cannot overwrite the newest Stock Analysis result', () => {
  const committed = []
  const intcRequest = createStockAnalysisRequestGuard((result) => committed.push(result))
  const aaplRequest = createStockAnalysisRequestGuard((result) => committed.push(result))
  const nvdaRequest = createStockAnalysisRequestGuard((result) => committed.push(result))

  intcRequest.cancel()
  aaplRequest.cancel()
  nvdaRequest.resolve({ symbol: 'NVDA' })
  aaplRequest.resolve({ symbol: 'AAPL' })
  intcRequest.resolve({ symbol: 'INTC' })

  assert.deepEqual(committed, [{ symbol: 'NVDA' }])
})
