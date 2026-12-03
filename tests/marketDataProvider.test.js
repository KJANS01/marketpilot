import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveMarketDataProvider } from '../src/services/marketData/marketDataService.js'

test('mock provider is isolated to explicitly selected development mock mode', () => {
  assert.equal(resolveMarketDataProvider({ VITE_MARKET_DATA_PROVIDER: 'finnhub', DEV: true }).id, 'finnhub')
  assert.equal(resolveMarketDataProvider({ VITE_MARKET_DATA_PROVIDER: 'mock', DEV: true }).id, 'mock')
  assert.equal(resolveMarketDataProvider({ VITE_MARKET_DATA_PROVIDER: 'mock', DEV: false }).id, 'mock')
})
