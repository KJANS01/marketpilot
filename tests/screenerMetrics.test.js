import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildScreenerRow,
  evaluateScreenerRow,
  filterUniverseDirectory,
} from '../src/analytics/screenerMetrics.js'

test('screener filters require every value and never treat missing metrics as zero', () => {
  const row = {
    status: 'evaluated',
    metrics: {
      marketCap: 1_000_000_000,
      revenueGrowth: null,
    },
  }

  assert.equal(evaluateScreenerRow(row, { marketCap: { min: 500_000_000 } }), 'MATCH')
  assert.equal(evaluateScreenerRow(row, {
    marketCap: { min: 500_000_000 },
    revenueGrowth: { min: 0 },
  }), 'NOT EVALUATED')
  assert.equal(evaluateScreenerRow(row, {
    marketCap: { min: 1_500_000_000 },
    revenueGrowth: { min: 0 },
  }), 'NO MATCH')
})

test('screener rows map real provider fields and leave unsupported analysis unavailable', () => {
  const row = buildScreenerRow(
    { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ' },
    {
      status: 'evaluated',
      data: {
        quote: { data: { price: 100, changePercent: 2 } },
        fundamentals: { marketCap: 1_000_000_000, revenueGrowth: 0.2 },
        technical: { sma200: 90, relativeVolume: 1.4 },
      },
    },
  )

  assert.equal(row.metrics.price, 100)
  assert.equal(row.metrics.dailyChangePercent, 0.02)
  assert.equal(row.metrics.marketCap, 1_000_000_000)
  assert.equal(row.metrics.priceVsSma200, 'above')
  assert.equal(row.metrics.forwardPe, undefined)
  assert.equal(row.metrics.signal, 'INSUFFICIENT DATA')
})

test('US directory search matches tickers and company names and cheap filters apply before enrichment', () => {
  const directory = [
    { symbol: 'NVDA', companyName: 'NVIDIA Corporation', exchange: 'NASDAQ', securityType: 'Common Stock' },
    { symbol: 'MSFT', companyName: 'Microsoft Corporation', exchange: 'NASDAQ', securityType: 'Common Stock' },
    { symbol: 'GOOGL', companyName: 'Alphabet Inc.', exchange: 'NASDAQ', securityType: 'Common Stock' },
    { symbol: 'SPY', companyName: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE ARCA', securityType: 'ETF' },
  ]
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'NVDA' }).map((item) => item.symbol), ['NVDA'])
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'NVIDIA' }).map((item) => item.symbol), ['NVDA'])
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'MSFT' }).map((item) => item.symbol), ['MSFT'])
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'Microsoft' }).map((item) => item.symbol), ['MSFT'])
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'GOOGL' }).map((item) => item.symbol), ['GOOGL'])
  assert.deepEqual(filterUniverseDirectory(directory, { query: 'Alphabet' }).map((item) => item.symbol), ['GOOGL'])
  assert.deepEqual(filterUniverseDirectory(directory, { exchange: 'NYSE ARCA' }).map((item) => item.symbol), ['SPY'])
  assert.deepEqual(filterUniverseDirectory(directory, { securityType: 'ETF' }).map((item) => item.symbol), ['SPY'])
})

test('unavailable enrichment and unrequested metrics are distinct from a definite no-match', () => {
  const unrequested = buildScreenerRow({ symbol: 'NVDA', companyName: 'NVIDIA Corporation', exchange: 'NASDAQ' })
  const unavailable = buildScreenerRow(
    { symbol: 'MSFT', companyName: 'Microsoft Corporation', exchange: 'NASDAQ' },
    { status: 'unavailable' },
  )

  assert.equal(unrequested.matchStatus, undefined)
  assert.equal(evaluateScreenerRow(unrequested, { revenueGrowth: { min: 0.2 } }), 'NOT EVALUATED')
  assert.equal(evaluateScreenerRow(unavailable, { revenueGrowth: { min: 0.2 } }), 'DATA UNAVAILABLE')
  assert.equal(evaluateScreenerRow({
    status: 'evaluated',
    metrics: { revenueGrowth: 0.24, epsGrowth: null },
  }, {
    revenueGrowth: { min: 0.2 },
    epsGrowth: { min: 0.15 },
  }), 'NOT EVALUATED')
  assert.equal(evaluateScreenerRow({
    status: 'evaluated',
    metrics: { revenueGrowth: 0.1 },
  }, { revenueGrowth: { min: 0.2 } }), 'NO MATCH')
})

test('whole-market signal screening returns only bullish matches before pagination', () => {
  const fixture = Array.from({ length: 100 }, (_, index) => {
    const signal = index < 25 ? 'Bullish'
      : index < 55 ? 'Neutral'
        : index < 75 ? 'Bearish'
          : index < 85 ? 'Insufficient data'
            : index < 95 ? 'Insufficient data'
              : index < 100 ? 'Neutral'
                : 'Neutral'
    return {
      symbol: `T${String(index).padStart(3, '0')}`,
      matchStatus: 'MATCH',
      status: 'evaluated',
      metrics: { signal },
    }
  }).map((row) => row.metrics.signal === 'Bullish'
    ? row
    : { ...row, matchStatus: row.metrics.signal === 'Neutral' ? 'NO MATCH' : 'NOT EVALUATED' })
  const matches = fixture.filter((row) => evaluateScreenerRow(row, { signal: { equals: 'Bullish' } }) === 'MATCH')
  assert.equal(matches.length, 25)
  assert.deepEqual(matches.slice(0, 10).map((row) => row.symbol), fixture.filter((row) => row.metrics.signal === 'Bullish').slice(0, 10).map((row) => row.symbol))
  assert.equal(matches.slice(10, 20).length, 10)
  assert.equal(matches.slice(20).length, 5)
})
