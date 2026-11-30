import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterUniverseDirectory } from '../src/analytics/screenerMetrics.js'
import { createWatchlistService } from '../src/services/watchlistService.js'

const key = 'marketpilot.watchlist.v1'

class MemoryStorage {
  values = new Map()

  getItem(name) {
    return this.values.get(name) ?? null
  }

  setItem(name, value) {
    this.values.set(name, value)
  }

  removeItem(name) {
    this.values.delete(name)
  }
}

function createService(storage = new MemoryStorage()) {
  const events = new EventTarget()
  return { storage, events, service: createWatchlistService(storage, events) }
}

test('watchlist persists normalized unique entries and publishes membership changes', () => {
  const { storage, events, service } = createService()
  const observedCounts = []
  const unsubscribe = service.subscribe((items) => observedCounts.push(items.length))

  assert.deepEqual(service.getWatchlist(), [])
  service.addToWatchlist({ symbol: 'nvda', name: 'NVIDIA Corporation', exchange: 'NASDAQ' })
  assert.equal(service.isWatchlisted('NVDA'), true)
  service.addToWatchlist({ symbol: 'NVDA', companyName: 'NVIDIA Corporation' })
  service.addToWatchlist({ symbol: 'MSFT', companyName: 'Microsoft Corporation' })
  assert.equal(service.getWatchlist().length, 2)
  assert.equal(observedCounts.at(-1), 2)

  const reinitialized = createWatchlistService(storage, events)
  assert.deepEqual(reinitialized.getWatchlist().map((item) => item.symbol), ['NVDA', 'MSFT'])
  reinitialized.removeFromWatchlist('NVDA')
  assert.equal(reinitialized.getWatchlist().length, 1)
  assert.equal(service.isWatchlisted('NVDA'), false)
  unsubscribe()
})

test('watchlist toggle adds and removes a symbol without duplicate entries', () => {
  const { service } = createService()
  service.toggleWatchlist({ symbol: 'NVDA', companyName: 'NVIDIA Corporation' })
  service.toggleWatchlist({ symbol: 'NVDA', companyName: 'NVIDIA Corporation' })
  assert.equal(service.getWatchlist().length, 0)
  service.toggleWatchlist({ symbol: 'NVDA', companyName: 'NVIDIA Corporation' })
  service.toggleWatchlist({ symbol: 'MSFT', companyName: 'Microsoft Corporation' })
  assert.equal(service.getWatchlist().length, 2)
})

test('corrupt local watchlist data is discarded safely', () => {
  const storage = new MemoryStorage()
  storage.setItem(key, '{not json')
  const { service } = createService(storage)
  assert.deepEqual(service.getWatchlist(), [])
  assert.equal(storage.getItem(key), null)
})

test('watchlist-only universe selection uses saved symbols without enrichment', () => {
  const { service } = createService()
  service.addToWatchlist({ symbol: 'NVDA', companyName: 'NVIDIA Corporation' })
  const directory = [
    { symbol: 'NVDA', companyName: 'NVIDIA Corporation' },
    { symbol: 'MSFT', companyName: 'Microsoft Corporation' },
  ]
  const saved = new Set(service.getWatchlist().map((item) => item.symbol))
  assert.deepEqual(filterUniverseDirectory(directory, {
    watchlistOnly: true,
    watchlistSymbols: saved,
  }).map((item) => item.symbol), ['NVDA'])
})
