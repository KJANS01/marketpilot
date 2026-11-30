import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeMarket } from '../src/analytics/marketAnalysis.js'
import { calculateTechnicalIndicators } from '../src/analytics/technicalIndicators.js'

function risingCandles(count) {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: new Date(Date.UTC(2025, 0, index + 1)).toISOString(),
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100 + index,
    volume: 1000 + (index % 10) * 50,
  }))
}

test('technical indicators calculate real series and leave insufficient periods unavailable', () => {
  const candles = risingCandles(220)
  const indicators = calculateTechnicalIndicators(candles)
  for (const key of ['rsi14', 'sma20', 'sma50', 'sma200', 'ema12', 'ema26', 'macd', 'macdSignal', 'averageVolume', 'relativeVolume']) {
    assert.equal(Number.isFinite(indicators[key]), true, `${key} should be calculated`)
  }
  assert.equal(indicators.trendContext, 'Above 50/200 SMA')

  const insufficient = calculateTechnicalIndicators(risingCandles(30))
  assert.equal(insufficient.sma20 !== null, true)
  assert.equal(insufficient.sma50, null)
  assert.equal(insufficient.sma200, null)
  assert.equal(insufficient.trendContext, null)
})

test('directional signal requires technical, fundamental, and volume evidence', () => {
  const candles = risingCandles(220)
  const indicators = calculateTechnicalIndicators(candles)
  const complete = analyzeMarket({
    quote: { price: 400 },
    fundamentals: { revenueGrowth: 0.1, earningsGrowth: null },
    indicators,
  })
  assert.equal(complete.signal, 'Bullish')
  assert.equal(complete.influencingFactors.some((factor) => factor.category === 'technical'), true)
  assert.equal(complete.influencingFactors.some((factor) => factor.category === 'fundamental'), true)

  const noFundamentals = analyzeMarket({
    quote: { price: 400 },
    fundamentals: {},
    indicators,
  })
  assert.equal(noFundamentals.signal, 'INSUFFICIENT DATA')
  assert.equal(noFundamentals.score, null)

  const onlyFundamentals = analyzeMarket({
    quote: { price: 400 },
    fundamentals: { revenueGrowth: 0.1, earningsGrowth: 0.2 },
    indicators: {},
  })
  assert.equal(onlyFundamentals.signal, 'INSUFFICIENT DATA')
})
