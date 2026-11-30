import assert from 'node:assert/strict'
import test from 'node:test'
import { finnhubProvider } from '../src/services/marketData/providers/finnhubProvider.js'

const row = (symbol, periodType) => ({
  fiscalYear: 2025,
  fiscalQuarter: periodType === 'quarterly' ? 1 : null,
  periodType,
  periodEnd: '2025-03-31',
  form: periodType === 'quarterly' ? '10-Q' : '10-K',
  revenue: symbol === 'INTC' ? 12_000 : 25_000,
  grossProfit: 4_000,
  operatingIncome: 2_000,
  netIncome: 1_000,
  dilutedEPS: 0.25,
  operatingCashFlow: 3_000,
  capitalExpenditure: 500,
  sources: {
    revenue: {
      form: periodType === 'quarterly' ? '10-Q' : '10-K',
      directOrCalculated: 'direct',
    },
  },
})

test('financials accepts normalized SEC rows for INTC and NVDA in either response envelope', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  globalThis.window = { location: { origin: 'https://marketpilot.test' } }
  const responses = new Map([
    ['INTC:annual', { data: { data: [row('INTC', 'annual')] }, metadata: { provider: 'SEC EDGAR' } }],
    ['INTC:quarterly', { data: [row('INTC', 'quarterly')], metadata: { provider: 'SEC EDGAR' } }],
    ['NVDA:annual', { data: [row('NVDA', 'annual')], metadata: { provider: 'SEC EDGAR' } }],
    ['NVDA:quarterly', { data: { data: [row('NVDA', 'quarterly')] }, metadata: { provider: 'SEC EDGAR' } }],
  ])
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    const key = `${url.searchParams.get('symbol')}:${url.searchParams.get('period')}`
    return Response.json(responses.get(key))
  }

  try {
    for (const symbol of ['INTC', 'NVDA']) {
      for (const period of ['annual', 'quarterly']) {
        const result = await finnhubProvider.getFinancials(symbol, period)
        assert.equal(result.metadata.provider, 'SEC EDGAR')
        assert.equal(result.data.length, 1)
        assert.equal(result.data[0].periodType, period)
        assert.equal(result.data[0].form, period === 'annual' ? '10-K' : '10-Q')
        assert.equal(result.data[0].revenue, symbol === 'INTC' ? 12_000 : 25_000)
      }
    }
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('screening client starts a session with exactly one POST to the MarketPilot screener route', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  globalThis.window = { location: { origin: 'https://marketpilot.test' } }
  const requests = []
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(input), init })
    return Response.json({ sessionId: 'session-id', results: [] })
  }
  const payload = {
    filters: [{ metric: 'revenueGrowthYoY', operator: 'gte', value: 0.15 }],
    pageSize: 10,
    mode: 'PROGRESSIVE',
  }

  try {
    const result = await finnhubProvider.runScreener(payload)
    assert.equal(result.sessionId, 'session-id')
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url.href, 'https://marketpilot.test/api/screener/run')
    assert.equal(requests[0].init.method, 'POST')
    assert.deepEqual(JSON.parse(requests[0].init.body), payload)
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})
