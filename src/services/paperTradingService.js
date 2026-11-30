const STORAGE_KEY = 'marketpilot.paper-trading.v1'
const SCHEMA_VERSION = 1
const CHANGE_EVENT = 'marketpilot:paper-trading-change'
const STATES = new Set(['DRAFT', 'ACTIVE', 'ENDED'])
const CURRENCIES = new Set(['USD', 'EUR'])
const BENCHMARKS = new Set(['SPY', 'QQQ', null])

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function positive(value, label) {
  const number = finite(Number(value))
  if (number === null || number <= 0) throw new TypeError(`${label} must be greater than zero.`)
  return number
}

function clone(value) {
  return structuredClone(value)
}

function id(prefix) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`
}

function nowIso() {
  return new Date().toISOString()
}

function emptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    activeSimulationId: null,
    simulations: [],
    transactions: [],
    cashLedger: [],
    snapshots: [],
  }
}

function validSimulation(simulation) {
  return simulation && typeof simulation.id === 'string'
    && typeof simulation.name === 'string' && simulation.name.trim().length > 0
    && STATES.has(simulation.state)
    && CURRENCIES.has(simulation.baseCurrency)
    && BENCHMARKS.has(simulation.benchmarkSymbol ?? null)
    && finite(simulation.startingCapital) !== null && simulation.startingCapital > 0
    && finite(simulation.cash) !== null && simulation.cash >= 0
}

function validTransaction(transaction) {
  return transaction && typeof transaction.id === 'string'
    && typeof transaction.simulationId === 'string'
    && ['BUY', 'SELL'].includes(transaction.side)
    && typeof transaction.symbol === 'string'
    && finite(transaction.quantity) !== null && transaction.quantity > 0
    && finite(transaction.executionPrice) !== null && transaction.executionPrice > 0
    && finite(transaction.grossValue) !== null && transaction.grossValue > 0
}

function validCashEntry(entry) {
  return entry && typeof entry.id === 'string'
    && typeof entry.simulationId === 'string'
    && ['INITIAL_CAPITAL', 'CONTRIBUTION', 'WITHDRAWAL'].includes(entry.type)
    && finite(entry.amount) !== null && entry.amount > 0
}

function validSnapshot(snapshot) {
  return snapshot && typeof snapshot.id === 'string'
    && typeof snapshot.simulationId === 'string'
    && finite(snapshot.portfolioValue) !== null
    && finite(snapshot.cash) !== null
}

export function createPaperTradingService(storage = null, eventTarget = null, { now = nowIso } = {}) {
  let state = emptyState()
  let committedState = clone(state)
  const listeners = new Set()

  function getState() {
    return clone(state)
  }

  function persist() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch (error) {
      state = clone(committedState)
      throw new Error('Unable to save paper trading data in this browser.', { cause: error })
    }
    committedState = clone(state)
    eventTarget?.dispatchEvent?.(new Event(CHANGE_EVENT))
    listeners.forEach((listener) => listener(getState()))
    return true
  }

  function load() {
    if (!storage) return getState()
    try {
      const saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null')
      if (!saved || typeof saved !== 'object') return getState()
      const simulations = Array.isArray(saved.simulations) ? saved.simulations.filter(validSimulation) : []
      const simulationIds = new Set(simulations.map(({ id: simulationId }) => simulationId))
      state = {
        schemaVersion: SCHEMA_VERSION,
        simulations,
        activeSimulationId: simulationIds.has(saved.activeSimulationId) ? saved.activeSimulationId : (simulations[0]?.id ?? null),
        transactions: Array.isArray(saved.transactions) ? saved.transactions.filter((item) => validTransaction(item) && simulationIds.has(item.simulationId)) : [],
        cashLedger: Array.isArray(saved.cashLedger) ? saved.cashLedger.filter((item) => validCashEntry(item) && simulationIds.has(item.simulationId)) : [],
        snapshots: Array.isArray(saved.snapshots) ? saved.snapshots.filter((item) => validSnapshot(item) && simulationIds.has(item.simulationId)) : [],
      }
      committedState = clone(state)
    } catch {
      state = emptyState()
      committedState = clone(state)
      try { storage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* unavailable storage is non-fatal */ }
    }
    return getState()
  }

  function getSimulation(simulationId) {
    const simulation = state.simulations.find(({ id: itemId }) => itemId === simulationId)
    return simulation ? clone(simulation) : null
  }

  function requireSimulation(simulationId) {
    const simulation = getSimulation(simulationId ?? state.activeSimulationId)
    if (!simulation) throw new TypeError('Paper simulation does not exist.')
    return simulation
  }

  function updateSimulation(simulation) {
    state.simulations = state.simulations.map((item) => item.id === simulation.id ? simulation : item)
  }

  function createSimulation(input = {}) {
    const startingCapital = positive(input.startingCapital ?? 10000, 'Starting capital')
    const simulation = {
      id: id('simulation'),
      name: String(input.name || 'New Simulation').trim(),
      description: String(input.description || '').trim(),
      state: 'DRAFT',
      baseCurrency: CURRENCIES.has(input.baseCurrency) ? input.baseCurrency : 'USD',
      benchmarkSymbol: BENCHMARKS.has(input.benchmarkSymbol ?? null) ? (input.benchmarkSymbol ?? null) : 'SPY',
      startingCapital,
      cash: startingCapital,
      createdAt: now(),
      startedAt: null,
      endedAt: null,
      updatedAt: now(),
    }
    if (!simulation.name) throw new TypeError('Simulation name is required.')
    state.simulations.push(simulation)
    state.activeSimulationId = simulation.id
    persist()
    return clone(simulation)
  }

  function updateDraftSimulation(simulationId, updates = {}) {
    const simulation = requireSimulation(simulationId)
    if (simulation.state !== 'DRAFT') throw new TypeError('Only draft simulations can be edited.')
    const next = {
      ...simulation,
      name: updates.name === undefined ? simulation.name : String(updates.name).trim(),
      description: updates.description === undefined ? simulation.description : String(updates.description).trim(),
      baseCurrency: updates.baseCurrency === undefined ? simulation.baseCurrency : updates.baseCurrency,
      benchmarkSymbol: updates.benchmarkSymbol === undefined ? simulation.benchmarkSymbol : (updates.benchmarkSymbol || null),
      startingCapital: updates.startingCapital === undefined ? simulation.startingCapital : positive(updates.startingCapital, 'Starting capital'),
    }
    if (!next.name) throw new TypeError('Simulation name is required.')
    if (!CURRENCIES.has(next.baseCurrency)) throw new TypeError('Base currency must be USD or EUR.')
    if (!BENCHMARKS.has(next.benchmarkSymbol)) throw new TypeError('Benchmark must be SPY, QQQ, or None.')
    next.cash = next.startingCapital
    next.updatedAt = now()
    updateSimulation(next)
    persist()
    return clone(next)
  }

  function setActiveSimulation(simulationId) {
    requireSimulation(simulationId)
    state.activeSimulationId = simulationId
    persist()
    return getSimulation(simulationId)
  }

  function startSimulation(simulationId, benchmark = null) {
    const simulation = requireSimulation(simulationId)
    if (simulation.state !== 'DRAFT') throw new TypeError('Only draft simulations can be started.')
    simulation.state = 'ACTIVE'
    simulation.startedAt = now()
    simulation.benchmarkStart = benchmark?.price > 0 ? { price: benchmark.price, timestamp: benchmark.timestamp || now() } : null
    simulation.cash = simulation.startingCapital
    simulation.updatedAt = now()
    updateSimulation(simulation)
    state.cashLedger.push({
      id: id('cash'),
      simulationId: simulation.id,
      type: 'INITIAL_CAPITAL',
      amount: simulation.startingCapital,
      timestamp: simulation.startedAt,
      note: 'Starting capital',
    })
    addSnapshot(simulation.id)
    persist()
    return clone(simulation)
  }

  function endSimulation(simulationId) {
    const simulation = requireSimulation(simulationId)
    if (simulation.state !== 'ACTIVE') throw new TypeError('Only active simulations can be ended.')
    simulation.state = 'ENDED'
    simulation.endedAt = now()
    simulation.updatedAt = now()
    updateSimulation(simulation)
    addSnapshot(simulation.id)
    persist()
    return clone(simulation)
  }

  function resetSimulation(simulationId) {
    const simulation = requireSimulation(simulationId)
    state.transactions = state.transactions.filter((item) => item.simulationId !== simulation.id)
    state.cashLedger = state.cashLedger.filter((item) => item.simulationId !== simulation.id)
    state.snapshots = state.snapshots.filter((item) => item.simulationId !== simulation.id)
    simulation.state = 'DRAFT'
    simulation.cash = simulation.startingCapital
    simulation.startedAt = null
    simulation.endedAt = null
    simulation.benchmarkStart = null
    simulation.updatedAt = now()
    updateSimulation(simulation)
    persist()
    return clone(simulation)
  }

  function deleteSimulation(simulationId) {
    const simulation = requireSimulation(simulationId)
    state.simulations = state.simulations.filter((item) => item.id !== simulation.id)
    state.transactions = state.transactions.filter((item) => item.simulationId !== simulation.id)
    state.cashLedger = state.cashLedger.filter((item) => item.simulationId !== simulation.id)
    state.snapshots = state.snapshots.filter((item) => item.simulationId !== simulation.id)
    state.activeSimulationId = state.simulations[0]?.id ?? null
    persist()
    return true
  }

  function cloneSimulation(simulationId) {
    const source = requireSimulation(simulationId)
    return createSimulation({
      name: `${source.name} copy`,
      description: source.description,
      baseCurrency: source.baseCurrency,
      benchmarkSymbol: source.benchmarkSymbol,
      startingCapital: source.startingCapital,
    })
  }

  function getTransactions(simulationId = state.activeSimulationId) {
    return clone(state.transactions.filter((item) => item.simulationId === simulationId).sort((a, b) => b.executionTimestamp.localeCompare(a.executionTimestamp)))
  }

  function getCashLedger(simulationId = state.activeSimulationId) {
    return clone(state.cashLedger.filter((item) => item.simulationId === simulationId).sort((a, b) => b.timestamp.localeCompare(a.timestamp)))
  }

  function getPositions(simulationId = state.activeSimulationId, prices = {}) {
    const transactions = state.transactions.filter((item) => item.simulationId === simulationId)
    const positions = new Map()
    for (const transaction of transactions) {
      const position = positions.get(transaction.symbol) || {
        symbol: transaction.symbol,
        companyName: transaction.companyName || transaction.symbol,
        quantity: 0,
        weightedAverageCost: 0,
        realizedPnL: 0,
      }

      if (transaction.side === 'BUY') {
        const totalCost = position.quantity * position.weightedAverageCost + transaction.grossValue
        position.quantity += transaction.quantity
        position.weightedAverageCost = totalCost / position.quantity
      } else {
        position.realizedPnL += (transaction.executionPrice - position.weightedAverageCost) * transaction.quantity
        position.quantity -= transaction.quantity
      }

      positions.set(transaction.symbol, position)
    }
    return [...positions.values()].filter((position) => position.quantity > 0).map((position) => {
      const currentPrice = finite(prices[position.symbol]) ?? position.weightedAverageCost
      const marketValue = position.quantity * currentPrice
      const costBasis = position.quantity * position.weightedAverageCost
      return {
        ...position,
        currentPrice,
        marketValue,
        costBasis,
        unrealizedPnL: marketValue - costBasis,
        unrealizedPnLPercent: costBasis ? (marketValue - costBasis) / costBasis : null,
      }
    })
  }

  function getRealizedPnL(simulationId) {
    const costBySymbol = new Map()
    let realizedPnL = 0
    for (const transaction of state.transactions.filter((item) => item.simulationId === simulationId)) {
      const position = costBySymbol.get(transaction.symbol) || { quantity: 0, averageCost: 0 }
      if (transaction.side === 'BUY') {
        position.averageCost = ((position.quantity * position.averageCost) + transaction.grossValue) / (position.quantity + transaction.quantity)
        position.quantity += transaction.quantity
      } else {
        realizedPnL += (transaction.executionPrice - position.averageCost) * transaction.quantity
        position.quantity -= transaction.quantity
        if (position.quantity === 0) position.averageCost = 0
      }
      costBySymbol.set(transaction.symbol, position)
    }
    return realizedPnL
  }

  function addSnapshot(simulationId, prices = {}) {
    const simulation = requireSimulation(simulationId)
    const positions = getPositions(simulationId, prices)
    const investedValue = positions.reduce((sum, position) => sum + position.marketValue, 0)
    const snapshot = {
      id: id('snapshot'),
      simulationId,
      timestamp: now(),
      cash: simulation.cash,
      investedValue,
      portfolioValue: simulation.cash + investedValue,
      netContributions: state.cashLedger.filter((item) => item.simulationId === simulationId && item.type === 'CONTRIBUTION').reduce((sum, item) => sum + item.amount, 0),
      netWithdrawals: state.cashLedger.filter((item) => item.simulationId === simulationId && item.type === 'WITHDRAWAL').reduce((sum, item) => sum + item.amount, 0),
    }
    state.snapshots.push(snapshot)
    return snapshot
  }

  function execute(side, simulationId, order = {}) {
    const simulation = requireSimulation(simulationId)
    if (simulation.state !== 'ACTIVE') throw new TypeError('Paper orders require an ACTIVE simulation.')
    const symbol = String(order.symbol || '').trim().toUpperCase()
    const quantity = Number(order.quantity)
    const price = finite(order.price)
    if (!symbol || !Number.isInteger(quantity) || quantity <= 0) throw new TypeError('Quantity must be a positive whole number.')
    if (price === null || price <= 0) throw new TypeError('A valid latest quote is required.')
    const grossValue = quantity * price
    const existing = getPositions(simulation.id).find((position) => position.symbol === symbol)
    if (side === 'BUY' && grossValue > simulation.cash) throw new TypeError('Insufficient paper cash.')
    if (side === 'SELL' && (!existing || quantity > existing.quantity)) throw new TypeError('You cannot sell more shares than you own.')
    simulation.cash += side === 'BUY' ? -grossValue : grossValue
    simulation.updatedAt = now()
    updateSimulation(simulation)
    const transaction = {
      id: id('transaction'),
      simulationId: simulation.id,
      symbol,
      companyName: String(order.companyName || symbol),
      side,
      orderType: 'MARKET',
      quantity,
      executionPrice: price,
      executionTimestamp: now(),
      marketDataTimestamp: order.quoteTimestamp || null,
      marketDataSource: order.quoteSource || 'Finnhub',
      grossValue,
    }
    state.transactions.push(transaction)
    addSnapshot(simulation.id, { [symbol]: price })
    persist()
    return clone(transaction)
  }

  function addCash(simulationId, amount, type, note = '') {
    const simulation = requireSimulation(simulationId)
    if (simulation.state !== 'ACTIVE') throw new TypeError('Cash actions require an ACTIVE simulation.')
    const value = positive(amount, 'Cash amount')
    if (type === 'WITHDRAWAL' && value > simulation.cash) throw new TypeError('Withdrawal exceeds available paper cash.')
    simulation.cash += type === 'WITHDRAWAL' ? -value : value
    simulation.updatedAt = now()
    updateSimulation(simulation)
    state.cashLedger.push({ id: id('cash'), simulationId, type, amount: value, timestamp: now(), note: String(note || '') })
    addSnapshot(simulationId)
    persist()
    return clone(simulation)
  }

  function getPortfolioSummary(simulationId = state.activeSimulationId, prices = {}) {
    const simulation = requireSimulation(simulationId)
    const positions = getPositions(simulationId, prices)
    const investedValue = positions.reduce((sum, position) => sum + position.marketValue, 0)
    const contributions = state.cashLedger.filter((item) => item.simulationId === simulationId && item.type === 'CONTRIBUTION').reduce((sum, item) => sum + item.amount, 0)
    const withdrawals = state.cashLedger.filter((item) => item.simulationId === simulationId && item.type === 'WITHDRAWAL').reduce((sum, item) => sum + item.amount, 0)
    const realizedPnL = getRealizedPnL(simulationId)
    const currentValue = simulation.cash + investedValue
    const investmentReturn = simulation.startingCapital + contributions > 0
      ? (currentValue + withdrawals - contributions - simulation.startingCapital) / simulation.startingCapital
      : null
    return {
      simulation: clone(simulation),
      positions,
      cash: simulation.cash,
      investedValue,
      portfolioValue: currentValue,
      startingCapital: simulation.startingCapital,
      netContributions: contributions,
      netWithdrawals: withdrawals,
      realizedPnL,
      unrealizedPnL: positions.reduce((sum, position) => sum + position.unrealizedPnL, 0),
      investmentReturn,
      tradeCount: state.transactions.filter((item) => item.simulationId === simulationId).length,
    }
  }

  function subscribe(callback) {
    listeners.add(callback)
    const storageListener = (event) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        load()
        callback(getState())
      }
    }
    eventTarget?.addEventListener?.('storage', storageListener)
    return () => {
      listeners.delete(callback)
      eventTarget?.removeEventListener?.('storage', storageListener)
    }
  }

  return {
    load,
    getState,
    getSimulations: () => clone(state.simulations),
    getSimulation,
    getActiveSimulation: () => getSimulation(state.activeSimulationId),
    createSimulation,
    updateDraftSimulation,
    renameSimulation: (simulationId, name) => updateDraftSimulation(simulationId, { name }),
    cloneSimulation,
    setActiveSimulation,
    startSimulation,
    endSimulation,
    resetSimulation,
    deleteSimulation,
    buy: (simulationId, order) => execute('BUY', simulationId, order),
    sell: (simulationId, order) => execute('SELL', simulationId, order),
    addCashContribution: (simulationId, amount, note) => addCash(simulationId, amount, 'CONTRIBUTION', note),
    withdrawCash: (simulationId, amount, note) => addCash(simulationId, amount, 'WITHDRAWAL', note),
    getPositions,
    getTransactions,
    getCashLedger,
    getPortfolioSummary,
    getPerformance: (simulationId = state.activeSimulationId, prices = {}) => getPortfolioSummary(simulationId, prices),
    getSnapshots: (simulationId = state.activeSimulationId) => clone(state.snapshots.filter((item) => item.simulationId === simulationId)),
    subscribe,
  }
}

let storage = null
if (typeof window !== 'undefined') {
  try { storage = window.localStorage } catch { storage = null }
}

export const paperTradingService = createPaperTradingService(storage, typeof window !== 'undefined' ? window : null)
paperTradingService.load()
