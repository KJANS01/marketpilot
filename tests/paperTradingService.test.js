import assert from 'node:assert/strict'
import test from 'node:test'
import { createPaperTradingService } from '../src/services/paperTradingService.js'

class MemoryStorage {
  values = new Map()
  getItem(key) { return this.values.get(key) ?? null }
  setItem(key, value) { this.values.set(key, value) }
}

function service() {
  return createPaperTradingService(new MemoryStorage(), null, { now: (() => {
    let count = 0
    return () => new Date(Date.UTC(2026, 0, 1, 0, count++)).toISOString()
  })() })
}

test('creates an isolated draft and starts with locked capital', () => {
  const trading = service()
  const first = trading.createSimulation({ name: 'Main Strategy', startingCapital: 10000 })
  const second = trading.createSimulation({ name: 'Growth Experiment', startingCapital: 25000 })
  assert.equal(first.state, 'DRAFT')
  assert.equal(trading.getSimulations().length, 2)
  trading.startSimulation(first.id)
  assert.equal(trading.getSimulation(first.id).state, 'ACTIVE')
  assert.throws(() => trading.updateDraftSimulation(first.id, { startingCapital: 50000 }), /Only draft/)
  assert.equal(trading.getSimulation(second.id).state, 'DRAFT')
})

test('buy and sell enforce cash and ownership while preserving weighted cost', () => {
  const trading = service()
  const simulation = trading.createSimulation({ name: 'Test', startingCapital: 1000 })
  trading.startSimulation(simulation.id)
  trading.buy(simulation.id, { symbol: 'NVDA', quantity: 2, price: 100, companyName: 'NVIDIA' })
  trading.buy(simulation.id, { symbol: 'NVDA', quantity: 1, price: 160, companyName: 'NVIDIA' })
  const position = trading.getPositions(simulation.id, { NVDA: 140 })[0]
  assert.equal(position.quantity, 3)
  assert.equal(position.weightedAverageCost, 120)
  assert.equal(position.unrealizedPnL, 60)
  assert.throws(() => trading.sell(simulation.id, { symbol: 'NVDA', quantity: 4, price: 140 }), /more shares/)
  const sale = trading.sell(simulation.id, { symbol: 'NVDA', quantity: 1, price: 150 })
  assert.equal(sale.side, 'SELL')
  assert.equal(trading.getPortfolioSummary(simulation.id, { NVDA: 150 }).realizedPnL, 30)
})

test('cash flows remain separate and withdrawals cannot create negative cash', () => {
  const trading = service()
  const simulation = trading.createSimulation({ name: 'Cash Test', startingCapital: 500 })
  trading.startSimulation(simulation.id)
  trading.addCashContribution(simulation.id, 100, 'Test contribution')
  trading.withdrawCash(simulation.id, 50)
  assert.equal(trading.getSimulation(simulation.id).cash, 550)
  assert.equal(trading.getCashLedger(simulation.id).filter((entry) => entry.type === 'CONTRIBUTION').length, 1)
  assert.throws(() => trading.withdrawCash(simulation.id, 551), /exceeds available/)
})

test('ended simulations are immutable and reset removes only that simulation history', () => {
  const trading = service()
  const first = trading.createSimulation({ name: 'First', startingCapital: 1000 })
  const second = trading.createSimulation({ name: 'Second', startingCapital: 1000 })
  trading.startSimulation(first.id)
  trading.buy(first.id, { symbol: 'AAPL', quantity: 1, price: 100 })
  trading.endSimulation(first.id)
  assert.throws(() => trading.buy(first.id, { symbol: 'AAPL', quantity: 1, price: 100 }), /ACTIVE/)
  trading.resetSimulation(first.id)
  assert.equal(trading.getSimulation(first.id).state, 'DRAFT')
  assert.equal(trading.getTransactions(first.id).length, 0)
  assert.equal(trading.getSimulation(second.id).state, 'DRAFT')
})

test('corrupt persisted records are isolated without crashing the service', () => {
  const storage = new MemoryStorage()
  storage.setItem('marketpilot.paper-trading.v1', JSON.stringify({
    schemaVersion: 1,
    activeSimulationId: 'valid',
    simulations: [
      { id: 'valid', name: 'Valid', state: 'DRAFT', baseCurrency: 'USD', benchmarkSymbol: 'SPY', startingCapital: 100, cash: 100 },
      { id: 'broken', name: '', state: 'ACTIVE' },
    ],
    transactions: [],
    cashLedger: [],
    snapshots: [],
  }))
  const trading = createPaperTradingService(storage)
  trading.load()
  assert.equal(trading.getSimulations().length, 1)
  assert.equal(trading.getActiveSimulation().id, 'valid')
})

test('multi-simulation trades remain isolated and switch active portfolio', () => {
  const trading = service()
  const first = trading.createSimulation({ name: 'Growth Experiment', startingCapital: 10000 })
  const second = trading.createSimulation({ name: 'Value Portfolio', startingCapital: 10000 })
  trading.startSimulation(first.id)
  trading.startSimulation(second.id)
  trading.buy(first.id, { symbol: 'NVDA', quantity: 10, price: 150, companyName: 'NVIDIA' })
  trading.buy(second.id, { symbol: 'NVDA', quantity: 2, price: 150, companyName: 'NVIDIA' })
  assert.equal(trading.getPositions(first.id)[0].quantity, 10)
  assert.equal(trading.getPositions(second.id)[0].quantity, 2)
  trading.setActiveSimulation(second.id)
  assert.equal(trading.getActiveSimulation().id, second.id)
  trading.sell(second.id, { symbol: 'NVDA', quantity: 1, price: 160, companyName: 'NVIDIA' })
  assert.equal(trading.getPositions(second.id)[0].quantity, 1)
  assert.equal(trading.getPositions(first.id)[0].quantity, 10)
  assert.equal(trading.getPortfolioSummary(second.id, { NVDA: 160 }).realizedPnL, 10)
})
