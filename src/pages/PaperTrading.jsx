import { useEffect, useState } from 'react'
import { marketDataService } from '../services/marketData/marketDataService.js'
import { paperTradingService } from '../services/paperTradingService.js'
import './PaperTrading.css'

const money = (value, currency = 'USD') => Number.isFinite(value)
  ? new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
  : 'N/A'
const percent = (value) => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%` : 'N/A'

function SimulationForm({ onCancel, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', startingCapital: 10000, baseCurrency: 'USD', benchmarkSymbol: 'SPY' })
  const [error, setError] = useState('')
  function update(key, value) { setForm((current) => ({ ...current, [key]: value })) }
  function submit(event) {
    event.preventDefault()
    try { onCreated(paperTradingService.createSimulation({ ...form, startingCapital: Number(form.startingCapital) })) } catch (saveError) { setError(saveError.message) }
  }
  return (
    <div className="paper-modal-backdrop">
      <form className="paper-dialog" onSubmit={submit} aria-labelledby="create-simulation-title">
        <p className="eyebrow">SIMULATION SETUP</p><h2 id="create-simulation-title">Create simulation</h2>
        <label>Simulation name<input autoFocus required value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Main Strategy" /></label>
        <label>Strategy note<textarea rows="3" value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="What are you testing?" /></label>
        <fieldset><legend>Starting capital</legend><div className="paper-choice-grid">{[10000, 25000, 50000, 100000].map((amount) => <button type="button" className={form.startingCapital === amount ? 'selected' : ''} key={amount} onClick={() => update('startingCapital', amount)}>{money(amount, form.baseCurrency)}</button>)}</div><label>Custom amount<input type="number" min="0.01" step="0.01" value={form.startingCapital} onChange={(event) => update('startingCapital', event.target.value)} /></label></fieldset>
        <fieldset><legend>Base currency</legend><div className="paper-choice-grid two">{['USD', 'EUR'].map((currency) => <button type="button" className={form.baseCurrency === currency ? 'selected' : ''} key={currency} onClick={() => update('baseCurrency', currency)}>{currency}</button>)}</div></fieldset>
        <fieldset><legend>Benchmark</legend><div className="paper-choice-grid three">{['SPY', 'QQQ', null].map((benchmark) => <button type="button" className={form.benchmarkSymbol === benchmark ? 'selected' : ''} key={benchmark || 'none'} onClick={() => update('benchmarkSymbol', benchmark)}>{benchmark || 'None'}</button>)}</div></fieldset>
        {error && <p className="paper-error" role="alert">{error}</p>}
        <div className="paper-dialog-actions"><button type="button" className="paper-secondary" onClick={onCancel}>Cancel</button><button className="paper-primary">Create Draft</button></div>
      </form>
    </div>
  )
}

function OrderDialog({ simulation, initialSymbol, onCancel, onComplete }) {
  const [symbol, setSymbol] = useState(initialSymbol || '')
  const [quantity, setQuantity] = useState(1)
  const [side, setSide] = useState('BUY')
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!symbol.trim()) return undefined
    let active = true
    marketDataService.getQuote(symbol.trim().toUpperCase()).then((result) => { if (active) setQuote(result) }).catch((loadError) => { if (active) setError(loadError.message) })
    return () => { active = false }
  }, [symbol])
  const price = quote?.data?.price
  const value = Number(quantity) * price
  function submit(event) {
    event.preventDefault()
    try {
      const transaction = side === 'BUY'
        ? paperTradingService.buy(simulation.id, { symbol, quantity: Number(quantity), price, companyName: quote?.data?.companyName || symbol, quoteTimestamp: quote?.metadata?.timestamp, quoteSource: quote?.metadata?.provider })
        : paperTradingService.sell(simulation.id, { symbol, quantity: Number(quantity), price, companyName: quote?.data?.companyName || symbol, quoteTimestamp: quote?.metadata?.timestamp, quoteSource: quote?.metadata?.provider })
      onComplete(transaction)
    } catch (tradeError) { setError(tradeError.message) }
  }
  return (
    <div className="paper-modal-backdrop">
      <form className="paper-dialog" onSubmit={submit} aria-labelledby="order-title">
        <p className="eyebrow">SIMULATED ORDER · NO REAL MONEY</p><h2 id="order-title">{side === 'BUY' ? 'Paper buy' : 'Paper sell'}</h2>
        <p className="paper-dialog-note">This order is recorded only inside MarketPilot. No brokerage order is submitted.</p>
        <label>Simulation<input value={simulation.name} readOnly /></label>
        <label>Ticker<input autoFocus value={symbol} onChange={(event) => setSymbol(event.target.value)} placeholder="NVDA" /></label>
        <div className="paper-form-row"><label>Side<select value={side} onChange={(event) => setSide(event.target.value)}><option>BUY</option><option>SELL</option></select></label><label>Whole shares<input type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label></div>
        <dl className="paper-order-summary"><div><dt>Latest price</dt><dd>{money(price, simulation.baseCurrency)}</dd></div><div><dt>Estimated gross value</dt><dd>{money(value, simulation.baseCurrency)}</dd></div><div><dt>Available paper cash</dt><dd>{money(simulation.cash, simulation.baseCurrency)}</dd></div><div><dt>Estimated remaining cash</dt><dd>{money(side === 'BUY' ? simulation.cash - value : simulation.cash + value, simulation.baseCurrency)}</dd></div></dl>
        {error && <p className="paper-error" role="alert">{error}</p>}
        <div className="paper-dialog-actions"><button type="button" className="paper-secondary" onClick={onCancel}>Cancel</button><button className="paper-primary" disabled={!Number.isFinite(price)}>Place Paper Order</button></div>
      </form>
    </div>
  )
}

export default function PaperTrading({ initialSymbol = '' , onSelectSymbol }) {
  const [revision, setRevision] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [showOrder, setShowOrder] = useState(false)
  const [message, setMessage] = useState('')
  const [symbol, setSymbol] = useState(initialSymbol)
  const [prices, setPrices] = useState({})
  const [benchmarkPrice, setBenchmarkPrice] = useState(null)
  const simulations = paperTradingService.getSimulations()
  const active = paperTradingService.getActiveSimulation()
  const activeId = active?.id
  useEffect(() => {
    if (!activeId) return undefined
    const symbols = [...new Set(paperTradingService.getTransactions(activeId).map((transaction) => transaction.symbol))]
    if (!symbols.length && !active.benchmarkSymbol) return undefined
    let current = true
    Promise.allSettled([...symbols, active.benchmarkSymbol].filter(Boolean).map((item) => marketDataService.getQuote(item))).then((results) => {
      if (!current) return
      const trackedSymbols = [...symbols, active.benchmarkSymbol].filter(Boolean)
      const next = Object.fromEntries(results.slice(0, symbols.length).flatMap((result, index) => result.status === 'fulfilled' && Number.isFinite(result.value?.data?.price)
        ? [[symbols[index], result.value.data.price]]
        : []))
      setPrices(next)
      const benchmarkResult = results[trackedSymbols.indexOf(active.benchmarkSymbol)]
      setBenchmarkPrice(benchmarkResult?.status === 'fulfilled' ? benchmarkResult.value?.data?.price ?? null : null)
    })
    return () => { current = false }
  }, [activeId, active?.benchmarkSymbol, revision])
  const summary = active ? paperTradingService.getPortfolioSummary(active.id, prices) : null
  const positions = summary?.positions ?? []
  void revision
  useEffect(() => paperTradingService.subscribe(() => setRevision((value) => value + 1)), [])
  function refresh(text = '') { setRevision((value) => value + 1); setMessage(text) }
  async function start() {
    try {
      const benchmark = active.benchmarkSymbol ? await marketDataService.getQuote(active.benchmarkSymbol) : null
      paperTradingService.startSimulation(active.id, benchmark?.data?.price ? {
        price: benchmark.data.price,
        timestamp: benchmark.metadata?.timestamp,
      } : null)
      refresh('Simulation started.')
    } catch (error) { setMessage(error.message) }
  }
  function end() {
    if (!window.confirm('End this simulation? It will become read-only.')) return
    try { paperTradingService.endSimulation(active.id); refresh('Simulation ended.') } catch (error) { setMessage(error.message) }
  }
  function reset() {
    if (!window.confirm(`Reset “${active.name}”? This removes simulated trades, cash flows and snapshots.`)) return
    try { paperTradingService.resetSimulation(active.id); refresh('Simulation reset to draft.') } catch (error) { setMessage(error.message) }
  }
  function clone() {
    try { const simulation = paperTradingService.cloneSimulation(active.id); refresh(`Draft “${simulation.name}” created from this simulation.`) } catch (error) { setMessage(error.message) }
  }
  function remove() {
    if (!window.confirm(`Delete “${active.name}”? This permanently removes simulated portfolio history and never affects a real brokerage account.`)) return
    try { paperTradingService.deleteSimulation(active.id); refresh('Simulation deleted.') } catch (error) { setMessage(error.message) }
  }
  function createDraft(simulation) { setShowCreate(false); refresh(`Draft “${simulation.name}” created.`) }
  const hasActive = active?.state === 'ACTIVE'
  const ended = active?.state === 'ENDED'
  const transactionCount = active ? paperTradingService.getTransactions(active.id).length : 0
  return (
    <main className="paper-page">
      <div className="paper-safety-banner"><strong>SIMULATED TRADING</strong><span>NO REAL MONEY · MarketPilot-only investment simulation</span></div>
      <header className="paper-page-heading"><div><p className="eyebrow">MARKETPILOT WORKSPACE</p><h1>Paper Trading</h1><p>Practice portfolio decisions with virtual cash and real market quotes.</p></div><div className="paper-heading-actions"><button className="paper-secondary" onClick={() => setShowCreate(true)}>New Simulation</button>{hasActive && <button className="paper-primary" onClick={() => setShowOrder(true)}>Paper Trade</button>}</div></header>
      <section className="paper-selector card"><label>Simulation<select value={active?.id || ''} onChange={(event) => paperTradingService.setActiveSimulation(event.target.value)}><option value="" disabled>Select a simulation</option>{simulations.map((simulation) => <option key={simulation.id} value={simulation.id}>{simulation.name} · {simulation.state}</option>)}</select></label>{active && <span className={`paper-state ${active.state.toLowerCase()}`}>{active.state}</span>}</section>
      {message && <p className="paper-message" role="status">{message}</p>}
      {!active ? <section className="paper-empty card"><h2>Start your first investment simulation</h2><p>Build and manage a long-term portfolio using real market data and virtual money.</p><button className="paper-primary" onClick={() => setShowCreate(true)}>Create Simulation</button></section> : (
        <>
          {active.state === 'DRAFT' && <section className="paper-draft card"><div><h2>{active.name}</h2><p>{active.description || 'Configure your strategy, then explicitly start the simulation.'}</p><strong>{money(active.startingCapital, active.baseCurrency)} starting capital</strong></div><button className="paper-primary" onClick={start}>Start Simulation</button></section>}
          <section className="paper-summary-grid">{[['Portfolio Value', summary ? money(summary.portfolioValue, active.baseCurrency) : money(active.startingCapital, active.baseCurrency)], ['Paper Cash', money(summary?.cash ?? active.cash, active.baseCurrency)], ['Invested Value', money(summary?.investedValue ?? 0, active.baseCurrency)], ['Investment Return', percent(summary?.investmentReturn)], ['Unrealized P/L', money(summary?.unrealizedPnL, active.baseCurrency)], ['Realized P/L', money(summary?.realizedPnL, active.baseCurrency)], ['Trades', transactionCount], ['Benchmark Return', active.benchmarkSymbol && active.benchmarkStart?.price && benchmarkPrice ? percent((benchmarkPrice - active.benchmarkStart.price) / active.benchmarkStart.price) : 'N/A']].map(([label, value]) => <article className="paper-stat card" key={label}><span>{label}</span><strong>{value}</strong></article>)}</section>
          <section className="paper-content-grid">
            <article className="paper-panel card">
              <div className="paper-panel-heading"><div><h2>Holdings</h2><p>Current market values use the latest available quote.</p></div>{hasActive && <button className="paper-secondary" onClick={() => setShowOrder(true)}>Paper Buy / Sell</button>}</div>
              {positions.length === 0 ? <p className="paper-muted">No holdings yet. Place a simulated order to begin.</p> : (
                <div className="paper-table-wrap"><table className="paper-table"><thead><tr><th>Company</th><th>Qty</th><th>Average cost</th><th>Market value</th><th>Unrealized P/L</th><th>Return</th><th>Actions</th></tr></thead><tbody>{positions.map((position) => <tr key={position.symbol}><th scope="row"><button type="button" className="paper-link" onClick={() => onSelectSymbol?.(position.symbol)}>{position.companyName}<small>{position.symbol}</small></button></th><td>{position.quantity}</td><td>{money(position.weightedAverageCost, active.baseCurrency)}</td><td>{money(position.marketValue, active.baseCurrency)}</td><td>{money(position.unrealizedPnL, active.baseCurrency)}</td><td>{percent(position.unrealizedPnLPercent)}</td><td>{hasActive && <button type="button" className="paper-link" onClick={() => { setSymbol(position.symbol); setShowOrder(true) }}>Sell</button>}</td></tr>)}</tbody></table></div>
              )}
              <h3>Transaction history</h3>
              {transactionCount === 0 ? <p className="paper-muted">No paper transactions yet.</p> : (
                <div className="paper-table-wrap"><table className="paper-table"><thead><tr><th>Timestamp</th><th>Side</th><th>Ticker</th><th>Qty</th><th>Execution price</th><th>Source</th></tr></thead><tbody>{paperTradingService.getTransactions(active.id).map((transaction) => <tr key={transaction.id}><td>{new Date(transaction.executionTimestamp).toLocaleString()}</td><td>{transaction.side}</td><td><button type="button" className="paper-link" onClick={() => onSelectSymbol?.(transaction.symbol)}>{transaction.symbol}</button></td><td>{transaction.quantity}</td><td>{money(transaction.executionPrice, active.baseCurrency)}</td><td>{transaction.marketDataSource || 'Unavailable'}</td></tr>)}</tbody></table></div>
              )}
            </article>
            <article className="paper-panel card">
              <h2>Simulation controls</h2><p className="paper-muted">Virtual cash actions are separate from investment performance.</p>
              {hasActive && <>
                <button type="button" className="paper-secondary paper-wide" onClick={() => { const amount = window.prompt('Virtual cash contribution amount'); if (amount) { try { paperTradingService.addCashContribution(active.id, Number(amount)); refresh('Virtual cash added.') } catch (error) { setMessage(error.message) } } }}>Add Virtual Cash</button>
                <button type="button" className="paper-secondary paper-wide" onClick={() => { const amount = window.prompt('Virtual cash withdrawal amount'); if (amount) { try { paperTradingService.withdrawCash(active.id, Number(amount)); refresh('Virtual cash withdrawn.') } catch (error) { setMessage(error.message) } } }}>Withdraw Virtual Cash</button>
                <button type="button" className="paper-danger paper-wide" onClick={end}>End Simulation</button>
              </>}
              {ended && <><p className="paper-muted">This simulation is read-only.</p><button type="button" className="paper-secondary paper-wide" onClick={clone}>Clone as New Simulation</button></>}
              <button type="button" className="paper-secondary paper-wide" onClick={reset}>Reset Simulation</button>
              <button type="button" className="paper-danger paper-wide" onClick={remove}>Delete Simulation</button>
              <h3>Auditability</h3><p className="paper-muted">Trade timestamps, quote timestamps, provider, price and simulation ID are retained.</p>
            </article>
          </section>
        </>
      )}
      {showCreate && <SimulationForm onCancel={() => setShowCreate(false)} onCreated={createDraft} />}
      {showOrder && active && <OrderDialog simulation={active} initialSymbol={symbol} onCancel={() => setShowOrder(false)} onComplete={(transaction) => { setShowOrder(false); refresh(`${transaction.side === 'BUY' ? 'Bought' : 'Sold'} ${transaction.quantity} ${transaction.symbol} at ${money(transaction.executionPrice, active.baseCurrency)}. No real order was submitted.`) }} />}
    </main>
  )
}
