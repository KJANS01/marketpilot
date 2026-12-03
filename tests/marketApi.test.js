import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createMarketApiServer } from '../server/marketApi.js'
import { filterUniverseDirectory } from '../src/analytics/screenerMetrics.js'

const servers = new Set()
const symbols = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'TSLA']
const ranges = {
  '1D': '5Min',
  '1W': '15Min',
  '1M': '1Hour',
  '3M': '1Day',
  '6M': '1Day',
  '1Y': '1Day',
  '5Y': '1Week',
}
const expectedTimeframes = Object.values(ranges)

afterEach(async () => {
  await Promise.all([...servers].map((server) => new Promise((resolve) => server.close(resolve))))
  servers.clear()
})

async function startApi(fetchImpl, options = {}) {
  const server = createMarketApiServer({
    apiKey: 'test-finnhub-key',
    alpacaApiKey: 'test-alpaca-key',
    alpacaSecretKey: 'test-alpaca-secret',
    secContactEmail: '',
    fetchImpl,
    ...options,
  })
  servers.add(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

function barsResponse() {
  return Response.json({
    bars: [
      { t: '2025-01-02T14:30:00Z', o: 10, h: 12, l: 9, c: 11, v: 10 },
      { t: '2025-01-01T14:30:00Z', o: 8, h: 10, l: 7, c: 9, v: 0 },
      { t: '2025-01-03T14:30:00Z', o: 9, h: 10, l: 8, c: 9, v: -1 },
    ],
  })
}

function secFactsResponse() {
  const duration = (start, end, val, form, fy, fp, filed, accn) => ({
    start, end, val, form, fy, fp, filed, accn,
  })
  return {
    entityName: 'Intel Corporation',
    facts: {
      'us-gaap': {
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [
          duration('2023-01-01', '2023-12-31', 500, '10-K', 2023, 'FY', '2024-02-01', 'annual-2023'),
          duration('2024-01-01', '2024-03-31', 120, '10-Q', 2024, 'Q1', '2024-04-25', 'quarter-2024-q1'),
          duration('2024-01-01', '2024-12-31', 600, '10-K', 2024, 'FY', '2025-02-01', 'annual-2024'),
        ] } },
        NetIncomeLoss: { units: { USD: [
          duration('2023-01-01', '2023-12-31', 50, '10-K', 2023, 'FY', '2024-02-01', 'annual-2023'),
          duration('2024-01-01', '2024-03-31', 20, '10-Q', 2024, 'Q1', '2024-04-25', 'quarter-2024-q1'),
          duration('2024-01-01', '2024-12-31', 60, '10-K', 2024, 'FY', '2025-02-01', 'annual-2024'),
        ] } },
      },
    },
  }
}

test('all requested symbol/range pairs return chronological normalized IEX OHLCV', async () => {
  let upstreamRequests = 0
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    upstreamRequests += 1
    assert.equal(url.origin, 'https://data.alpaca.markets')
    assert.match(url.pathname, /^\/v2\/stocks\/[A-Z]+\/bars$/)
    assert.equal(url.searchParams.get('feed'), 'iex')
    assert.equal(url.searchParams.get('timeframe'), expectedTimeframes[(upstreamRequests - 1) % expectedTimeframes.length])
    assert.equal(url.searchParams.get('sort'), 'asc')
    assert.equal(url.searchParams.get('adjustment'), 'split')
    assert.equal(init.headers['APCA-API-KEY-ID'], 'test-alpaca-key')
    assert.equal(init.headers['APCA-API-SECRET-KEY'], 'test-alpaca-secret')
    return barsResponse()
  })

  for (const symbol of symbols) {
    for (const range of Object.keys(ranges)) {
      const response = await fetch(`${base}/api/market/history?symbol=${symbol}&range=${range}`)
      assert.equal(response.status, 200)
      const result = await response.json()
      assert.equal(result.range, range)
      assert.equal(result.metadata.provider, 'alpaca')
      assert.equal(result.metadata.feed, 'iex')
      assert.equal(result.data.length, 2)
      assert.deepEqual(result.data.map((bar) => bar.timestamp), [
        '2025-01-01T14:30:00.000Z',
        '2025-01-02T14:30:00.000Z',
      ])
      assert.equal(result.data[0].high >= Math.max(result.data[0].open, result.data[0].close), true)
      assert.equal(result.data[0].low <= Math.min(result.data[0].open, result.data[0].close), true)
      assert.equal(typeof result.data[0].volume, 'number')
      assert.equal(result.data[0].volume >= 0, true)
      assert.equal(Date.parse(result.data[0].timestamp) < Date.parse(result.data[1].timestamp), true)
      for (const candle of result.data) {
        assert.deepEqual(Object.keys(candle), ['timestamp', 'open', 'high', 'low', 'close', 'volume'])
        assert.equal(candle.high >= Math.max(candle.open, candle.close), true)
        assert.equal(candle.low <= Math.min(candle.open, candle.close), true)
        assert.equal(typeof candle.volume, 'number')
        assert.equal(candle.volume >= 0, true)
      }
    }
  }
  assert.equal(upstreamRequests, symbols.length * Object.keys(ranges).length)
})

test('Alpaca requests are deduplicated and stale cached bars survive a 429', async () => {
  let currentTime = Date.parse('2025-01-03T00:00:00Z')
  let upstreamRequests = 0
  const base = await startApi(async () => {
    upstreamRequests += 1
    if (upstreamRequests === 1) {
      await new Promise((resolve) => setTimeout(resolve, 15))
      return barsResponse()
    }
    return new Response('', { status: 429, headers: { 'Retry-After': '1' } })
  }, { now: () => currentTime })

  const path = `${base}/api/market/history?symbol=NVDA&range=1D`
  const [first, duplicate] = await Promise.all([fetch(path), fetch(path)])
  assert.equal(first.status, 200)
  assert.equal(duplicate.status, 200)
  assert.equal(upstreamRequests, 1)

  currentTime += 6 * 60 * 1000
  const staleResponse = await fetch(path)
  const stale = await staleResponse.json()
  assert.equal(staleResponse.status, 200)
  assert.equal(stale.metadata.stale, true)
  assert.equal(stale.metadata.provider, 'alpaca')
  assert.equal(stale.data.length, 2)
  assert.equal(upstreamRequests, 2)
})

test('Finnhub quote and news remain server-authenticated and provider payloads omit credentials', async () => {
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    assert.equal(url.origin, 'https://finnhub.io')
    assert.equal(init.headers['X-Finnhub-Token'], 'test-finnhub-key')
    if (url.pathname === '/api/v1/quote') {
      return Response.json({ c: 123, d: 2, dp: 1.65, t: 1_735_689_600 })
    }
    if (url.pathname === '/api/v1/company-news') return Response.json([])
    throw new Error('Unexpected mocked upstream route')
  })

  const quoteResponse = await fetch(`${base}/api/market/quote?symbol=NVDA`)
  const quote = await quoteResponse.json()
  const newsResponse = await fetch(`${base}/api/market/news?symbol=NVDA`)
  const news = await newsResponse.json()
  const serialized = JSON.stringify([quote, news])
  assert.equal(quoteResponse.status, 200)
  assert.equal(newsResponse.status, 200)
  assert.equal(quote.data.c, 123)
  assert.deepEqual(news.data, [])
  assert.equal(serialized.includes('test-finnhub-key'), false)
  assert.equal(serialized.includes('test-alpaca-key'), false)
  assert.equal(serialized.includes('test-alpaca-secret'), false)
})

test('HTTP methods are allowed per route and read-only market GETs remain operational', async () => {
  const base = await startApi(async (input) => {
    const url = new URL(input)
    if (url.pathname === '/api/v1/quote') return Response.json({ c: 120, d: 2, dp: 1.7 })
    throw new Error(`Unexpected upstream route: ${url.pathname}`)
  })

  const runGet = await fetch(`${base}/api/screener/run`)
  assert.equal(runGet.status, 405)
  assert.equal(runGet.headers.get('allow'), 'POST')

  const quotePost = await fetch(`${base}/api/market/quote?symbol=NVDA`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(quotePost.status, 405)
  assert.equal(quotePost.headers.get('allow'), 'GET')

  const quoteGet = await fetch(`${base}/api/market/quote?symbol=NVDA`)
  assert.equal(quoteGet.status, 200)

  const unknown = await fetch(`${base}/api/market/unknown`, { method: 'POST' })
  assert.equal(unknown.status, 404)
})

test('screener POST validates JSON content type, syntax, size, and required fields', async () => {
  const base = await startApi(async () => {
    return Response.json([
      { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
    ])
  })
  const request = (headers, body) => fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers,
    body,
  })

  const wrongContentType = await request({ 'Content-Type': 'text/plain' }, '{}')
  assert.equal(wrongContentType.status, 415)

  const invalidJson = await request({ 'Content-Type': 'application/json' }, '{"filters":')
  assert.equal(invalidJson.status, 400)
  assert.equal((await invalidJson.json()).error.code, 'INVALID_JSON')

  const oversized = await request({ 'Content-Type': 'application/json' }, JSON.stringify({ padding: 'x'.repeat(65 * 1024) }))
  assert.equal(oversized.status, 413)

  const missingFilters = await request({ 'Content-Type': 'application/json' }, '{}')
  assert.equal(missingFilters.status, 400)
  assert.equal((await missingFilters.json()).error.code, 'MISSING_REQUIRED_FIELD')
})

test('universe enrichment only requests opted-in data', async () => {
  const requestedPaths = []
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    requestedPaths.push(url.pathname)
    assert.equal(init.headers['X-Finnhub-Token'], 'test-finnhub-key')
    if (url.pathname === '/api/v1/quote') return Response.json({ c: 120, d: 2, dp: 1.7 })
    if (url.pathname === '/api/v1/stock/metric') return Response.json({ metric: { marketCapitalization: 3 } })
    if (url.pathname === '/api/v1/stock/earnings') return Response.json([{ actual: 1, estimate: 0.8, period: '2025-01-01' }])
    throw new Error(`Unexpected mocked upstream route: ${url.pathname}`)
  })

  const noExtrasResponse = await fetch(`${base}/api/market/universe/enrich?symbols=NVDA`)
  const noExtras = await noExtrasResponse.json()
  assert.equal(noExtrasResponse.status, 200)
  assert.equal(noExtras.data[0].status, 'evaluated')
  assert.deepEqual(requestedPaths.sort(), ['/api/v1/quote', '/api/v1/stock/metric'])

  requestedPaths.length = 0
  const earningsResponse = await fetch(`${base}/api/market/universe/enrich?symbols=NVDA&earnings=true`)
  assert.equal(earningsResponse.status, 200)
  assert.equal(requestedPaths.includes('/api/v1/stock/earnings'), true)
  assert.equal(requestedPaths.includes('/api/v1/stock/financials-reported'), false)
})

test('Stock Universe SEC enrichment is opt-in and returns cached derived screening metrics', async () => {
  const requestedHosts = []
  const base = await startApi(async (input) => {
    const url = new URL(input)
    requestedHosts.push(url.hostname)
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/quote') {
      return Response.json({ c: 120, d: 2, dp: 1.7 })
    }
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/stock/metric') {
      return Response.json({ metric: { marketCapitalization: 3 } })
    }
    if (url.hostname === 'www.sec.gov') {
      return Response.json({ fields: ['cik', 'name', 'ticker', 'exchange'], data: [[50863, 'Intel Corporation', 'INTC', 'Nasdaq']] })
    }
    if (url.hostname === 'data.sec.gov') return Response.json(secFactsResponse())
    throw new Error(`Unexpected upstream request: ${url.hostname}${url.pathname}`)
  }, { secContactEmail: 'market-data@example.com' })

  const basic = await fetch(`${base}/api/market/universe/enrich?symbols=INTC`)
  assert.equal(basic.status, 200)
  assert.equal(requestedHosts.includes('www.sec.gov'), false)

  const enriched = await fetch(`${base}/api/market/universe/enrich?symbols=INTC&sec=true`)
  const body = await enriched.json()
  assert.equal(enriched.status, 200)
  assert.equal(body.data[0].data.secFundamentals.revenueGrowth, 0.2)
  assert.equal(body.data[0].metadata.sec.provider, 'SEC EDGAR')
  assert.equal(requestedHosts.filter((host) => host === 'www.sec.gov').length, 1)
  assert.equal(requestedHosts.filter((host) => host === 'data.sec.gov').length, 2)
})

test('US universe directory route uses paper Alpaca assets and returns active normalized assets', async () => {
  let upstreamRequests = 0
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    upstreamRequests += 1
    assert.equal(url.origin, 'https://paper-api.alpaca.markets')
    assert.notEqual(url.hostname, 'data.alpaca.markets')
    assert.equal(url.pathname, '/v2/assets')
    assert.equal(url.searchParams.get('status'), 'active')
    assert.equal(url.searchParams.get('asset_class'), 'us_equity')
    assert.equal(init.headers['APCA-API-KEY-ID'], 'test-alpaca-key')
    assert.equal(init.headers['APCA-API-SECRET-KEY'], 'test-alpaca-secret')
    return Response.json([
      { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      { symbol: 'INTC', name: 'Intel Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSEARCA', class: 'us_equity', type: 'ETF', status: 'active', tradable: true },
      { symbol: 'OLD', name: 'Inactive Corporation', exchange: 'NYSE', class: 'us_equity', status: 'inactive', tradable: false },
      { symbol: 'OTC', name: 'OTC Corporation', exchange: 'OTC', class: 'us_equity', status: 'active', tradable: true },
    ])
  })

  const response = await fetch(`${base}/api/market/universe`)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.data.length, 6)
  assert.equal(body.metadata.provider, 'alpaca')
  assert.equal(body.metadata.count, 6)
  assert.deepEqual(body.data.find((item) => item.symbol === 'NVDA'), {
    symbol: 'NVDA',
    companyName: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    securityType: null,
    tradable: true,
    status: 'active',
    assetClass: 'us_equity',
    currency: null,
  })
  for (const symbol of ['NVDA', 'AAPL', 'MSFT', 'INTC']) {
    const asset = body.data.find((item) => item.symbol === symbol)
    assert.ok(asset)
    assert.equal(asset.status, 'active')
    assert.equal(asset.assetClass, 'us_equity')
    assert.equal(typeof asset.companyName, 'string')
  }
  assert.deepEqual(filterUniverseDirectory(body.data, { query: 'NVIDIA' }).map((item) => item.symbol), ['NVDA'])
  assert.deepEqual(filterUniverseDirectory(body.data, { query: 'Microsoft' }).map((item) => item.symbol), ['MSFT'])
  assert.equal(body.data.find((item) => item.symbol === 'SPY').securityType, 'ETF')
  assert.equal(body.data.some((item) => item.symbol === 'OLD' || item.symbol === 'OTC'), false)
  assert.equal(JSON.stringify(body).includes('test-alpaca-secret'), false)
  assert.equal(upstreamRequests, 1)
})

test('directory cache is shared and in-flight requests are deduplicated', async () => {
  let upstreamRequests = 0
  let currentTime = Date.parse('2026-11-30T00:00:00Z')
  const base = await startApi(async () => {
    upstreamRequests += 1
    await new Promise((resolve) => setTimeout(resolve, 15))
    return Response.json([
      { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
    ])
  }, { now: () => currentTime })

  const [first, simultaneous] = await Promise.all([
    fetch(`${base}/api/market/universe`),
    fetch(`${base}/api/market/universe`),
  ])
  assert.equal(first.status, 200)
  assert.equal(simultaneous.status, 200)
  assert.equal(upstreamRequests, 1)
  assert.equal((await (await fetch(`${base}/api/market/universe`)).json()).data[0].symbol, 'NVDA')
  assert.equal(upstreamRequests, 1)

  currentTime += 24 * 60 * 60 * 1000 + 1
  assert.equal((await fetch(`${base}/api/market/universe`)).status, 200)
  assert.equal(upstreamRequests, 2)
})

test('directory returns a broad normalized US equity universe including NYSE American', async () => {
  const generated = Array.from({ length: 125 }, (_, index) => ({
    symbol: `TST${index}`,
    name: `Test Company ${index}`,
    exchange: index === 0 ? 'AMEX' : index % 2 ? 'NYSE' : 'NASDAQ',
    class: 'us_equity',
    status: 'active',
    tradable: true,
    currency: 'USD',
    type: 'Common Stock',
  }))
  generated.push(
    { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
    { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
    { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
    { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
  )
  const base = await startApi(async () => Response.json(generated))
  const response = await fetch(`${base}/api/market/universe`)
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.ok(body.data.length > 100)
  assert.equal(body.data.find((item) => item.symbol === 'NVDA').companyName, 'NVIDIA Corporation')
  assert.equal(body.data.find((item) => item.symbol === 'MSFT').companyName, 'Microsoft Corporation')
  assert.equal(body.data.some((item) => item.symbol === 'AAPL'), true)
  assert.equal(body.data.some((item) => item.symbol === 'GOOGL'), true)
  assert.equal(body.data.find((item) => item.symbol === 'TST0').exchange, 'NYSE American')
})

test('screening sessions evaluate on the server and cached result pages make no provider requests', async () => {
  let upstreamRequests = 0
  const base = await startApi(async (input) => {
    const url = new URL(input)
    upstreamRequests += 1
    if (url.hostname === 'paper-api.alpaca.markets') {
      return Response.json([
        { symbol: 'ALPH', name: 'Alpha Systems', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
        { symbol: 'BETA', name: 'Beta Systems', exchange: 'NYSE', class: 'us_equity', status: 'active', tradable: true },
      ])
    }
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/quote') {
      return Response.json(url.searchParams.get('symbol') === 'ALPH' ? { c: 42, dp: 1 } : { dp: 1 })
    }
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/stock/metric') {
      return Response.json({ metric: { marketCapitalization: 100 } })
    }
    throw new Error(`Unexpected upstream request: ${url.hostname}${url.pathname}`)
  })

  const response = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filters: [{ metric: 'price', operator: 'gte', value: 20 }],
      pageSize: 1,
      mode: 'PROGRESSIVE',
      constraints: { query: 'Alpha' },
      sort: { metric: 'marketCap', direction: 'desc' },
    }),
  })
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.exhausted, true)
  assert.equal(result.totals.candidatesEvaluated, 1)
  assert.equal(result.totals.confirmedMatches, 1)
  assert.equal(result.results[0].symbol, 'ALPH')
  assert.equal(result.results[0].metrics.price, 42)

  const afterRunCount = upstreamRequests
  const pageResponse = await fetch(`${base}/api/screener/session/${result.sessionId}/page/1`)
  const page = await pageResponse.json()
  assert.equal(pageResponse.status, 200)
  assert.deepEqual(page.results, result.results)
  assert.equal(upstreamRequests, afterRunCount)

  const cancelled = await fetch(`${base}/api/screener/session/${result.sessionId}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(cancelled.status, 200)
  assert.equal((await cancelled.json()).cancelled, true)

  const unavailableResponse = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filters: [{ metric: 'price', operator: 'gte', value: 20 }],
      pageSize: 1,
      constraints: { query: 'Beta' },
    }),
  })
  const unavailable = await unavailableResponse.json()
  assert.equal(unavailableResponse.status, 200)
  assert.equal(unavailable.results.length, 0)
  assert.equal(unavailable.totals.confirmedMatches, 0)
  assert.equal(unavailable.totals.dataUnavailable, 1)

  const deleted = await fetch(`${base}/api/screener/session/${result.sessionId}`, { method: 'DELETE' })
  assert.equal(deleted.status, 200)
  assert.equal((await fetch(`${base}/api/screener/session/${result.sessionId}/page/1`)).status, 404)
})

test('POST /api/screener/run accepts the documented forwardPE filter payload', async () => {
  const base = await startApi(async (input) => {
    const url = new URL(input)
    if (url.hostname === 'paper-api.alpaca.markets') {
      return Response.json([
        { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', class: 'us_equity', status: 'active', tradable: true },
      ])
    }
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/quote') return Response.json({ c: 120, dp: 1 })
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/stock/metric') {
      return Response.json({ metric: { marketCapitalization: 3_000_000, peForward: 20 } })
    }
    throw new Error(`Unexpected upstream route: ${url.hostname}${url.pathname}`)
  })

  const response = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filters: [{ metric: 'forwardPE', operator: 'lte', value: 30 }],
      pageSize: 50,
      mode: 'PROGRESSIVE',
    }),
  })
  const payload = await response.json()
  assert.equal(response.status, 200)
  assert.match(payload.sessionId, /^[0-9a-f-]{36}$/i)
  assert.equal(Array.isArray(payload.results), true)
  assert.equal(payload.results.length, 0)
  assert.equal(payload.results.some((row) => row.metrics?.forwardPe !== null), false)
  assert.equal(payload.progress.candidatesEvaluated, 1)
  assert.equal(payload.exhausted, true)
})

test('screening rejects unsupported filters and oversized request bodies explicitly', async () => {
  const base = await startApi(async () => {
    throw new Error('No provider call should be made for invalid screening requests.')
  })
  const invalidFilter = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters: [{ metric: 'notAMetric', operator: 'gte', value: 1 }] }),
  })
  assert.equal(invalidFilter.status, 400)
  assert.equal((await invalidFilter.json()).error.code, 'UNSUPPORTED_FILTER')

  const tooLarge = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ padding: 'x'.repeat(65 * 1024) }),
  })
  assert.equal(tooLarge.status, 413)
  assert.equal((await tooLarge.json()).error.code, 'REQUEST_BODY_TOO_LARGE')
})

test('screening passes are budgeted and final pages remain unique and cached', async () => {
  let upstreamRequests = 0
  const assets = Array.from({ length: 12 }, (_, index) => ({
    symbol: `TST${String(index).padStart(2, '0')}`,
    name: `Test Company ${index}`,
    exchange: 'NASDAQ',
    class: 'us_equity',
    status: 'active',
    tradable: true,
  }))
  const base = await startApi(async (input) => {
    const url = new URL(input)
    upstreamRequests += 1
    if (url.hostname === 'paper-api.alpaca.markets') return Response.json(assets)
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/quote') return Response.json({ c: 10, dp: 0 })
    if (url.hostname === 'finnhub.io' && url.pathname === '/api/v1/stock/metric') return Response.json({ metric: { marketCapitalization: 10 } })
    throw new Error(`Unexpected upstream request: ${url.hostname}${url.pathname}`)
  })

  const start = await fetch(`${base}/api/screener/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters: [{ metric: 'price', operator: 'gte', value: 1 }], pageSize: 5 }),
  })
  let session = await start.json()
  assert.equal(session.progress.candidatesEvaluated, 5)
  assert.equal(session.progress.remaining, 7)
  assert.equal(session.exhausted, false)
  assert.equal(session.results.length, 0)
  assert.equal(session.confirmedMatches.length, 5)

  for (let pass = 0; pass < 2; pass += 1) {
    const next = await fetch(`${base}/api/screener/session/${session.sessionId}/next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    session = await next.json()
  }
  assert.equal(session.exhausted, true)
  assert.equal(session.progress.candidatesEvaluated, 12)
  assert.equal(session.totals.confirmedMatches, 12)
  assert.equal(session.results.length, 5)

  const requestsAtCompletion = upstreamRequests
  const pageResponses = await Promise.all([1, 2, 3].map((page) => fetch(
    `${base}/api/screener/session/${session.sessionId}/page/${page}`,
  )))
  const pages = await Promise.all(pageResponses.map((response) => response.json()))
  const symbolsInPages = pages.flatMap((page) => page.results.map((result) => result.symbol))
  assert.deepEqual(symbolsInPages, assets.map((asset) => asset.symbol))
  assert.equal(new Set(symbolsInPages).size, 12)
  assert.equal(upstreamRequests, requestsAtCompletion)
})

test('universe enrichment rejects oversized batches before provider requests', async () => {
  let upstreamRequests = 0
  const base = await startApi(async () => {
    upstreamRequests += 1
    return Response.json({})
  })
  const symbols = Array.from({ length: 11 }, (_, index) => `TEST${index}`).join(',')
  const response = await fetch(`${base}/api/market/universe/enrich?symbols=${symbols}`)
  const body = await response.json()
  assert.equal(response.status, 400)
  assert.equal(body.error.code, 'INVALID_QUERY')
  assert.equal(upstreamRequests, 0)
})

test('invalid stock symbols fail gracefully before reaching a provider', async () => {
  let upstreamRequests = 0
  const base = await startApi(async () => {
    upstreamRequests += 1
    return Response.json({})
  })

  const response = await fetch(`${base}/api/market/history?symbol=NOT%20A%20SYMBOL&range=1D`)
  const body = await response.json()
  assert.equal(response.status, 400)
  assert.equal(body.error.code, 'INVALID_SYMBOL')
  assert.equal(upstreamRequests, 0)
})

test('single-symbol routes still require a symbol while unknown routes return not found', async () => {
  let upstreamRequests = 0
  const base = await startApi(async () => {
    upstreamRequests += 1
    return Response.json({})
  })
  const missingSymbol = await fetch(`${base}/api/market/quote`)
  const missingBody = await missingSymbol.json()
  assert.equal(missingSymbol.status, 400)
  assert.equal(missingBody.error.message, 'A valid US stock symbol is required.')
  const missingFinancialSymbol = await fetch(`${base}/api/market/financials?period=annual`)
  assert.equal(missingFinancialSymbol.status, 400)
  const unknown = await fetch(`${base}/api/market/not-a-route`)
  assert.equal(unknown.status, 404)
  assert.equal(upstreamRequests, 0)
})

test('annual and quarterly financial statement routes stay separate and do not collide with universe', async () => {
  const requested = []
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    requested.push(`${url.pathname}?${url.searchParams}`)
    assert.equal(url.origin, 'https://finnhub.io')
    assert.equal(init.headers['X-Finnhub-Token'], 'test-finnhub-key')
    if (url.pathname === '/api/v1/stock/financials-reported') {
      return Response.json({
        data: [{
          year: 2025,
          period: '2025-12-31',
          ic: [{ concept: 'revenues', value: 100 }],
          cf: [{ concept: 'netcashprovidedbyusedinoperatingactivities', value: 40 }],
          bs: [{ concept: 'assets', value: 500 }],
        }],
      })
    }
    throw new Error(`Unexpected mocked upstream route: ${url.pathname}`)
  })

  const annual = await fetch(`${base}/api/market/financials?symbol=INTC&period=annual`)
  const quarterly = await fetch(`${base}/api/market/financials?symbol=NVDA&period=quarterly`)
  assert.equal(annual.status, 200)
  assert.equal(quarterly.status, 200)
  assert.equal((await annual.json()).data.data[0].year, 2025)
  assert.equal((await quarterly.json()).data.data[0].year, 2025)
  assert.equal(requested.length, 2)
  assert.equal(requested.some((request) => request.includes('freq=annual')), true)
  assert.equal(requested.some((request) => request.includes('freq=quarterly')), true)

  const universe = await fetch(`${base}/api/market/universe`)
  assert.equal(universe.status, 502)
})

test('financials use cached SEC Company Facts with a server-only User-Agent and normalized responses', async () => {
  const secRequests = []
  const base = await startApi(async (input, init) => {
    const url = new URL(input)
    if (url.hostname === 'www.sec.gov') {
      secRequests.push({ url, init, startedAt: Date.now() })
      assert.equal(url.pathname, '/files/company_tickers_exchange.json')
      return Response.json({
        fields: ['cik', 'name', 'ticker', 'exchange'],
        data: [[50863, 'Intel Corporation', 'INTC', 'Nasdaq']],
      })
    }
    if (url.hostname === 'data.sec.gov') {
      secRequests.push({ url, init, startedAt: Date.now() })
      if (url.pathname.includes('/submissions/')) {
        return Response.json({
          filings: {
            recent: {
              form: ['10-K', '10-Q'],
              accessionNumber: ['fixture-10k', 'fixture-10q'],
              filingDate: ['2025-02-20', '2025-05-10'],
            },
          },
        })
      }
      assert.equal(url.pathname, '/api/xbrl/companyfacts/CIK0000050863.json')
      return Response.json(secFactsResponse())
    }
    throw new Error(`Unexpected external host: ${url.hostname}`)
  }, { secContactEmail: 'market-data@example.com' })

  const [response, quarterlyResponse] = await Promise.all([
    fetch(`${base}/api/market/financials?symbol=INTC&period=annual`),
    fetch(`${base}/api/market/financials?symbol=INTC&period=quarterly`),
  ])
  const [body, quarterly] = await Promise.all([response.json(), quarterlyResponse.json()])
  assert.equal(response.status, 200)
  assert.equal(body.metadata.provider, 'SEC EDGAR')
  assert.equal(body.metadata.cik, '0000050863')
  assert.equal(body.metadata.normalizedSchemaVersion, 3)
  assert.equal(body.data.data[0].form, '10-K')
  assert.equal(body.data.data[0].revenue, 600)
  assert.equal(body.data.data[0].sources.revenue.directOrCalculated, 'direct')
  assert.equal(body.data.data[0].sources.revenue.concept, 'RevenueFromContractWithCustomerExcludingAssessedTax')
  assert.equal(secRequests.length, 3)
  assert.ok(secRequests.every(({ init }) => init.headers['User-Agent'] === 'MarketPilot/1.0 (market-data@example.com)'))
  assert.ok(secRequests[1].startedAt - secRequests[0].startedAt >= 200)
  assert.equal(JSON.stringify(body).includes('RevenueFromContractWithCustomerExcludingAssessedTax'), true)
  assert.equal(JSON.stringify([body, quarterly]).includes('market-data@example.com'), false)
  assert.equal(JSON.stringify([body, quarterly]).includes('User-Agent'), false)
  assert.equal(quarterlyResponse.status, 200)
  assert.equal(quarterly.data.data[0].periodType, 'quarterly')
  assert.equal(quarterly.data.data.some((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 1), true)
  assert.equal(secRequests.length, 3)
})

test('SEC financial cache serves stale normalized statements after a rate limit', async () => {
  let currentTime = Date.parse('2026-03-01T00:00:00Z')
  let failRefresh = false
  let upstreamRequests = 0
  const base = await startApi(async (input) => {
    upstreamRequests += 1
    const url = new URL(input)
    if (failRefresh) return new Response('', { status: 429, headers: { 'Retry-After': '1' } })
    if (url.hostname === 'www.sec.gov') {
      return Response.json({ fields: ['cik', 'name', 'ticker', 'exchange'], data: [[50863, 'Intel Corporation', 'INTC', 'Nasdaq']] })
    }
    return Response.json(secFactsResponse())
  }, { now: () => currentTime, secContactEmail: 'market-data@example.com' })

  const path = `${base}/api/market/financials?symbol=INTC&period=annual`
  assert.equal((await fetch(path)).status, 200)
  currentTime += 24 * 60 * 60 * 1000 + 1
  failRefresh = true
  const staleResponse = await fetch(path)
  const stale = await staleResponse.json()
  assert.equal(staleResponse.status, 200)
  assert.equal(stale.metadata.provider, 'SEC EDGAR')
  assert.equal(stale.metadata.stale, true)
  assert.ok(stale.metadata.cacheTimestamp)
  assert.ok(upstreamRequests >= 3)
})

test('SEC failure without cached facts falls back to Finnhub financials when configured', async () => {
  const base = await startApi(async (input) => {
    const url = new URL(input)
    if (url.hostname === 'www.sec.gov') {
      return Response.json({ fields: ['cik', 'name', 'ticker', 'exchange'], data: [[50863, 'Intel Corporation', 'INTC', 'Nasdaq']] })
    }
    if (url.hostname === 'data.sec.gov') return new Response('', { status: 503 })
    if (url.hostname === 'finnhub.io') {
      return Response.json({ data: [{ year: 2025, period: '2025-12-31', ic: [] }] })
    }
    throw new Error(`Unexpected host: ${url.hostname}`)
  }, { secContactEmail: 'market-data@example.com' })
  const response = await fetch(`${base}/api/market/financials?symbol=INTC&period=annual`)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.metadata.provider, 'Finnhub')
  assert.equal(body.metadata.sourceType, 'fallback reported statement')
  assert.equal(body.data.data[0].year, 2025)
})

test('SEC and Finnhub financials unavailable without cache return a financial-specific error', async () => {
  const base = await startApi(async (input) => {
    const url = new URL(input)
    if (url.hostname === 'www.sec.gov') {
      return Response.json({ fields: ['cik', 'name', 'ticker', 'exchange'], data: [[50863, 'Intel Corporation', 'INTC', 'Nasdaq']] })
    }
    return new Response('', { status: 503 })
  }, {
    apiKey: '',
    secContactEmail: 'market-data@example.com',
  })
  const response = await fetch(`${base}/api/market/financials?symbol=INTC&period=annual`)
  const body = await response.json()
  assert.equal(response.status, 502)
  assert.equal(body.error.code, 'FINANCIALS_UNAVAILABLE')
  assert.match(body.error.message, /reported financial statements are unavailable/)
})

