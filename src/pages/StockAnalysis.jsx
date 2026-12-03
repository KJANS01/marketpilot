import { useEffect, useMemo, useState } from 'react'
import { analyzeMarket, buildLongTermAssessment, buildTechnicalReadings } from '../analytics/marketAnalysis.js'
import { calculateTechnicalIndicators } from '../analytics/technicalIndicators.js'
import { calculateFinancialMetrics, compareComparablePeriods, enrichFundamentals, finiteOrNull } from '../analytics/financialMetrics.js'
import { MarketDataError, marketDataService } from '../services/marketData/marketDataService.js'
import { paperTradingService } from '../services/paperTradingService.js'
import { TECHNICAL_METRICS } from '../services/stockAnalysisProfileService.js'
import { createStockAnalysisRequestGuard, getVisibleStockAnalysisSections, loadStockAnalysisData } from './stockAnalysisFinancials.js'
import { buildCoverageReport } from '../analytics/dataCoverage.js'
import './StockAnalysis.css'
import { t } from '../i18n.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { publishOverviewResearchSnapshot } from './overviewResearchStore.js'

const RANGES = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y']
const EMPTY_ARRAY = []

const FUNDAMENTAL_FIELDS = [
  { label: 'Market cap', key: 'marketCap', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Enterprise value', key: 'enterpriseValue', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Trailing P/E', key: 'trailingPe', format: formatRatio },
  { label: 'Forward P/E', key: 'forwardPe', format: formatRatio },
  { label: 'PEG', key: 'peg', format: formatRatio },
  { label: 'Price / sales', key: 'priceSales', format: formatRatio },
  { label: 'Price / book', key: 'priceBook', format: formatRatio },
  { label: 'EV / EBITDA', key: 'evEbitda', format: formatRatio },
  { label: 'Earnings yield', key: 'earningsYield', format: formatPercent },
  { label: 'EPS', key: 'eps', format: (value, currency) => formatMoney(value, currency) },
  { label: 'Revenue TTM', key: 'revenue', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Revenue growth — period qualified', key: 'revenueGrowth', format: formatPercent },
  { label: 'Revenue growth · 3Y', key: 'revenueGrowth3Y', format: formatPercent },
  { label: 'Revenue growth · 5Y', key: 'revenueGrowth5Y', format: formatPercent },
  { label: 'EPS growth', key: 'epsGrowth', format: formatPercent },
  { label: 'EPS growth · 3Y', key: 'epsGrowth3Y', format: formatPercent },
  { label: 'EPS growth · 5Y', key: 'epsGrowth5Y', format: formatPercent },
  { label: 'Operating income growth', key: 'operatingIncomeGrowth', format: formatPercent },
  { label: 'Net income growth', key: 'netIncomeGrowth', format: formatPercent },
  { label: 'Net income TTM', key: 'netIncome', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Earnings growth', key: 'earningsGrowth', format: formatPercent },
  { label: 'Free cash flow TTM', key: 'freeCashFlow', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Capital expenditure TTM', key: 'capitalExpenditure', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'FCF growth YoY', key: 'freeCashFlowGrowth', format: formatPercent },
  { label: 'FCF yield', key: 'fcfYield', format: formatPercent },
  { label: 'Operating cash flow TTM', key: 'operatingCashFlow', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Operating cash conversion', key: 'cashConversion', format: formatPercent },
  { label: 'Gross margin', key: 'grossMargin', format: formatPercent },
  { label: 'Operating margin', key: 'operatingMargin', format: formatPercent },
  { label: 'Net margin', key: 'netMargin', format: formatPercent },
  { label: 'FCF margin', key: 'fcfMargin', format: formatPercent },
  { label: 'ROE', key: 'roe', format: formatPercent },
  { label: 'ROA', key: 'roa', format: formatPercent },
  { label: 'ROIC', key: 'roic', format: formatPercent },
  { label: 'Debt / equity', key: 'debtEquity', format: formatRatio },
  { label: 'Net debt', key: 'netDebt', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Current ratio', key: 'currentRatio', format: formatRatio },
  { label: 'Quick ratio', key: 'quickRatio', format: formatRatio },
  { label: 'Cash and cash equivalents', key: 'cash', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Cash & short-term investments', key: 'cashAndShortTermInvestments', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Total debt', key: 'totalDebt', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Dividend yield', key: 'dividendYield', format: formatPercent },
  { label: 'Dividend payout ratio', key: 'dividendPayoutRatio', format: formatPercent },
  { label: 'Dividend growth · 5Y', key: 'dividendGrowth5Y', format: formatPercent },
  { label: '52-week return', key: 'week52Return', format: formatPercent },
  { label: '52-week high', key: 'week52High', format: (value, currency) => formatMoney(value, currency) },
  { label: '52-week low', key: 'week52Low', format: (value, currency) => formatMoney(value, currency) },
]

const FUNDAMENTAL_EXPLANATIONS = {
  marketCap: 'Share price multiplied by shares outstanding; Finnhub-reported market capitalization.',
  revenue: 'Trailing twelve-month revenue is calculated from four consecutive comparable SEC-reported quarters when available.',
  enterpriseValue: 'Market capitalization plus reported total debt minus reported cash. N/A unless all three components are available.',
  trailingPe: 'Current share price relative to trailing twelve-month earnings per share.',
  forwardPe: 'Formula: current price divided by compatible forward EPS estimate. It is only calculated when the provider supplies a positive-compatible estimate; direct Finnhub forward P/E is preferred.',
  peg: 'Price/earnings ratio relative to expected earnings growth when supplied by Finnhub.',
  priceSales: 'Market capitalization relative to trailing revenue.',
  priceBook: 'Market price relative to reported book value per share.',
  evEbitda: 'Enterprise value relative to trailing EBITDA.',
  earningsYield: 'Reciprocal of positive trailing P/E; a descriptive ratio, not a return forecast.',
  revenueGrowth: 'Latest trailing-twelve-month revenue growth versus the comparable prior-year period.',
  revenueGrowth3Y: 'Reported three-year revenue growth rate. Coverage varies by company.',
  revenueGrowth5Y: 'Reported five-year revenue growth rate. Coverage varies by company.',
  epsGrowth: 'Latest trailing-twelve-month EPS growth versus the comparable prior-year period.',
  epsGrowth3Y: 'Reported three-year EPS growth rate. Coverage varies by company.',
  epsGrowth5Y: 'Reported five-year EPS growth rate. Coverage varies by company.',
  freeCashFlow: 'Formula: operating cash flow minus absolute capital expenditure. SEC TTM free cash flow requires four consecutive reported quarters; missing statement inputs remain N/A.',
  capitalExpenditure: 'Capital expenditure magnitude aggregated from four consecutive compatible SEC-reported quarters.',
  cashAndShortTermInvestments: 'Cash and cash equivalents plus separately reported short-term investments.',
  fcfYield: 'Formula: SEC TTM free cash flow divided by current Finnhub market capitalization when both are available.',
  operatingCashFlow: 'Calculated from the provider cash-flow statement when the operating activities line is sufficiently clear.',
  cashConversion: 'Formula: operating cash flow divided by positive net income.',
  grossMargin: 'Gross profit divided by revenue.',
  operatingMargin: 'Operating income divided by revenue.',
  netMargin: 'Net income divided by revenue.',
  roe: 'Net income relative to shareholder equity.',
  roa: 'Net income relative to total assets.',
  roic: 'Return on invested capital as reported by Finnhub.',
  debtEquity: 'Formula: total debt divided by shareholder equity.',
  netDebt: 'Formula: interest-bearing debt minus cash and short-term investments. N/A unless reliable components are available.',
  currentRatio: 'Formula: current assets divided by current liabilities.',
  quickRatio: 'Liquid current assets relative to current liabilities.',
  dividendYield: 'Indicated annual dividend relative to current share price.',
  dividendPayoutRatio: 'Reported share of earnings paid as dividends.',
  week52Return: 'Reported price change over the prior 52 weeks.',
}

const EXPLANATIONS = {
  rsi: 'RSI measures recent price momentum on a 0–100 scale. Readings above 70 are commonly described as overbought and below 30 as oversold; neither guarantees a reversal.',
  average: 'A moving average smooths historical closing prices over a chosen number of observations. It describes past data and is not a forecast.',
  ema: 'An exponential moving average weights newer closing prices more heavily than older ones.',
  macd: 'MACD compares shorter and longer exponential moving averages. The signal line is an EMA of MACD; crossovers can be wrong and are not guarantees.',
  averageVolume: 'The mean number of shares traded in each of the 20 most recent available candles.',
  relativeVolume: 'Latest candle volume divided by the 20-candle average. Above 1× means activity is higher than that recent baseline.',
  trend: 'Trend context compares the latest quote with available 50- and 200-period averages. Missing averages are not inferred.',
}

function formatMoney(value, currency = 'USD', compact = false) {
  if (!Number.isFinite(value)) return 'N/A'
  if (!/^[A-Z]{3}$/.test(currency)) return 'N/A'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency || 'USD',
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 2 : 2,
  }).format(value)
}

function formatRatio(value) {
  return Number.isFinite(value) ? `${value.toFixed(2)}×` : 'N/A'
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : 'N/A'
}

function formatNumber(value) {
  return Number.isFinite(value) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value) : 'N/A'
}

function formatVolume(value) {
  if (!Number.isFinite(value)) return 'N/A'
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value)
}

function formatTimestamp(value) {
  if (!value) return 'Timestamp unavailable'
  const timestamp = new Date(value)
  return Number.isNaN(timestamp.getTime())
    ? 'Timestamp unavailable'
    : timestamp.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'
}

function formatChartDate(value, range) {
  if (!value) return 'Date unavailable'
  const timestamp = new Date(value)
  if (Number.isNaN(timestamp.getTime())) return 'Date unavailable'
  if (range === '1D') {
    return timestamp.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
  }
  return timestamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

function errorText(error) {
  if (error?.code === 'RATE_LIMITED' || error?.status === 429) return 'The data provider rate limit has been reached. Wait before retrying.'
  if (error?.code === 'PROVIDER_NOT_CONFIGURED') return 'No market-data provider is configured for this environment.'
  if (error?.code === 'INVALID_SYMBOL') return error.message
  if (error?.code === 'NETWORK_ERROR') return 'The market-data service could not be reached. Check the connection and try again.'
  return error?.message || 'Market data could not be loaded.'
}

function dataBadge(metadata, marketStatus) {
  if (metadata?.provider === 'mock') return { label: 'DEMO DATA', className: 'demo' }
  if (metadata?.stale === true) return { label: 'STALE DATA', className: 'stale' }
  if (marketStatus === 'closed') return { label: 'MARKET CLOSED', className: 'unknown' }
  if (metadata?.isRealtime === true) return { label: 'REAL-TIME', className: 'realtime' }
  if (metadata?.isDelayed === true && Number.isFinite(metadata.delayMinutes)) {
    return { label: `DELAYED ${metadata.delayMinutes} MIN`, className: 'delayed' }
  }
  if (metadata?.isDelayed === true) return { label: 'DELAYED DATA', className: 'delayed' }
  if (metadata?.provider === 'finnhub') return { label: 'FINNHUB · TIMING UNVERIFIED', className: 'unknown' }
  return { label: 'DATA STATUS UNKNOWN', className: 'unknown' }
}

function getFailure(result) {
  return result.status === 'rejected' ? result.reason : null
}

function SectionHeading({ title, note }) {
  return (
    <div className="stock-section-heading">
      <h2>{title}</h2>
      {note && <span>{note}</span>}
    </div>
  )
}

function DataState({ title, message, action, onAction }) {
  return (
    <section className="stock-state-card" role="status">
      <span className="stock-state-mark">!</span>
      <h2>{title}</h2>
      <p>{message}</p>
      {action && <button type="button" onClick={onAction}>{action}</button>}
    </section>
  )
}

function CoverageSummary({ coverage, profileConfig }) {
  if (!coverage) return null
  return (
    <section className="stock-section" aria-label="Data Quality coverage summary">
      <SectionHeading title="Data Quality" note="Canonical coverage summary" />
      <details open={profileConfig?.transparency?.dataQualityDetails === true}>
        <summary>{coverage.requiredMetricCount} metrics · {coverage.unresolvedMetrics?.length ?? 0} unresolved</summary>
        {coverage.unresolvedMetrics?.length > 0 ? (
          <table className="stock-fundamental-table">
            <thead><tr><th>Metric</th><th>Status</th><th>Reason</th></tr></thead>
            <tbody>{coverage.unresolvedMetrics.map((item) => (
              <tr key={item.metric}><th>{item.metric}</th><td>{item.status}</td><td>{item.reason || 'No defensible value is available.'}</td></tr>
            ))}</tbody>
          </table>
        ) : <p>All required metrics have a defensible value or an explicit status.</p>}
      </details>
    </section>
  )
}

function PaperTradeDialog({ symbol, companyName, quote, currency, onCancel, onComplete, onCreateSimulation, onOpenPaperTrading, onStartDraft }) {
  const [quantity, setQuantity] = useState(1)
  const [side, setSide] = useState('BUY')
  const [selectedSimulationId, setSelectedSimulationId] = useState(paperTradingService.getActiveSimulation()?.id || '')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)
  const simulations = paperTradingService.getSimulations()
  const activeSimulations = simulations.filter((simulation) => simulation.state === 'ACTIVE')
  const drafts = simulations.filter((simulation) => simulation.state === 'DRAFT')
  const simulation = activeSimulations.find((item) => item.id === selectedSimulationId)
    ?? activeSimulations.find((item) => item.id === paperTradingService.getActiveSimulation()?.id)
    ?? null
  const price = finiteOrNull(quote?.price)
  const grossValue = finiteOrNull(Number(quantity)) !== null ? Number(quantity) * (price ?? 0) : 0

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !success) onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onCancel, success])

  function submit(event) {
    event.preventDefault()
    setError('')
    if (!simulation) {
      setError('No active paper simulation.')
      return
    }
    if (!price || price <= 0) {
      setError('A valid latest quote is required.')
      return
    }
    try {
      const transaction = side === 'BUY'
        ? paperTradingService.buy(simulation.id, {
            symbol,
            companyName,
            quantity: Number(quantity),
            price,
            quoteTimestamp: quote?.timestamp,
            quoteSource: quote?.provider || 'Finnhub',
          })
        : paperTradingService.sell(simulation.id, {
            symbol,
            companyName,
            quantity: Number(quantity),
            price,
            quoteTimestamp: quote?.timestamp,
            quoteSource: quote?.provider || 'Finnhub',
          })
      setSuccess(transaction)
      onComplete?.(transaction, simulation)
    } catch (tradeError) {
      setError(tradeError.message)
    }
  }

  return (
    <div className="stock-modal-backdrop" role="presentation">
      <form className="stock-paper-dialog" onSubmit={submit} aria-labelledby="paper-order-title">
        {success ? (
          <>
            <p className="eyebrow">PAPER ORDER EXECUTED</p>
            <h2 id="paper-order-title">{success.side === 'BUY' ? 'Bought' : 'Sold'} {success.quantity} {success.symbol} at {formatMoney(success.executionPrice, currency)}</h2>
            <p>Simulation: <strong>{simulation?.name}</strong></p>
            <p className="stock-paper-safety">Simulated value: {formatMoney(success.grossValue, currency)}. No real order was submitted.</p>
            <div className="stock-paper-dialog-actions">
              <button type="button" className="stock-paper-secondary" onClick={onOpenPaperTrading}>View Paper Portfolio</button>
              <button type="button" className="stock-paper-secondary" onClick={() => setSuccess(null)}>Trade Again</button>
              <button type="button" className="stock-paper-primary" onClick={onCancel}>Close</button>
            </div>
          </>
        ) : (
          <>
            <p className="eyebrow">SIMULATED TRADE · NO REAL MONEY</p>
            <h2 id="paper-order-title">Paper Trade</h2>
            {!simulation ? (
              <div className="stock-paper-no-active" role="status">
                <strong>No active paper simulation.</strong>
                <p>Create a simulation or start an existing draft before placing a simulated trade.</p>
                <div className="stock-paper-dialog-actions">
                  <button type="button" className="stock-paper-primary" onClick={onCreateSimulation}>Create Simulation</button>
                  <button type="button" className="stock-paper-secondary" onClick={onOpenPaperTrading}>Open Paper Trading</button>
                  {drafts.length > 0 && <button type="button" className="stock-paper-secondary" onClick={onStartDraft}>Start Existing Draft</button>}
                </div>
                <button type="button" className="stock-paper-secondary" onClick={onCancel}>Close</button>
              </div>
            ) : (
              <>
                <label>Simulation
                  <select value={selectedSimulationId || simulation.id} onChange={(event) => setSelectedSimulationId(event.target.value)}>
                    {activeSimulations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <div className="stock-paper-company"><strong>{companyName}</strong><span>{symbol}</span></div>
                <div className="stock-paper-form-row">
                  <label>Side<select value={side} onChange={(event) => setSide(event.target.value)}><option value="BUY">BUY</option><option value="SELL">SELL</option></select></label>
                  <label>Whole shares<input type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
                </div>
                <dl className="stock-paper-summary">
                  <div><dt>Latest price</dt><dd>{formatMoney(price, currency)}</dd></div>
                  <div><dt>Estimated gross value</dt><dd>{formatMoney(grossValue, currency)}</dd></div>
                  <div><dt>Available virtual cash</dt><dd>{formatMoney(simulation.cash, simulation.baseCurrency)}</dd></div>
                  <div><dt>Estimated remaining cash</dt><dd>{formatMoney(side === 'BUY' ? simulation.cash - grossValue : simulation.cash + grossValue, simulation.baseCurrency)}</dd></div>
                </dl>
                {error && <p className="stock-paper-error" role="alert">{error}</p>}
                <div className="stock-paper-dialog-actions">
                  <button type="button" className="stock-paper-secondary" onClick={onCancel}>Cancel</button>
                  <button type="submit" className="stock-paper-primary" disabled={!price || price <= 0}>Place Paper Order</button>
                </div>
              </>
            )}
          </>
        )}
      </form>
    </div>
  )
}

export function PriceChart({
  candles,
  range,
  onRangeChange,
  loading,
  error,
  currency,
  stale,
  metadata,
  quote,
  quoteTimestamp,
  options,
}) {
  const [selectedIndex, setSelectedIndex] = useState(null)
  const [chartType, setChartType] = useState(options?.mode ?? 'line')
  const chart = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return null
    const closes = candles.map((candle) => candle?.close).filter(Number.isFinite)
    if (closes.length === 0) return null
    const validCandles = candles.filter((candle) => Number.isFinite(candle?.close))
    const latestHistoricalTime = Date.parse(candles.at(-1)?.timestamp)
    const hasNewerQuote = options?.showLatestQuote !== false && Number.isFinite(quote?.price)
      && Number.isFinite(Date.parse(quoteTimestamp))
      && Date.parse(quoteTimestamp) > latestHistoricalTime
    const prices = candles.flatMap((candle) => [candle?.open, candle?.high, candle?.low, candle?.close]).filter(Number.isFinite)
    if (hasNewerQuote) prices.push(quote.price)
    const low = Math.min(...prices)
    const high = Math.max(...prices)
    const spread = high - low || Math.max(high * 0.02, 1)
    const plotWidth = hasNewerQuote ? 970 : 1000
    const plottedCandles = validCandles.map((candle, index) => ({
      ...candle,
      x: (index / Math.max(1, validCandles.length - 1)) * plotWidth,
      yOpen: 235 - ((candle.open - low) / spread) * 210,
      yHigh: 235 - ((candle.high - low) / spread) * 210,
      yLow: 235 - ((candle.low - low) / spread) * 210,
      yClose: 235 - ((candle.close - low) / spread) * 210,
    }))
    return {
      lines: plottedCandles.length
        ? `M${plottedCandles[0].x.toFixed(2)},${plottedCandles[0].yClose.toFixed(2)}${plottedCandles.length > 1 ? ` L${plottedCandles.slice(1).map(({ x, yClose }) => `${x.toFixed(2)},${yClose.toFixed(2)}`).join(' L')}` : ''}`
        : '',
      area: plottedCandles.length > 1
        ? `M${plottedCandles[0].x.toFixed(2)},${plottedCandles[0].yClose.toFixed(2)} L${plottedCandles.slice(1).map(({ x, yClose }) => `${x.toFixed(2)},${yClose.toFixed(2)}`).join(' L')} L${plottedCandles.at(-1).x.toFixed(2)},250 L${plottedCandles[0].x.toFixed(2)},250 Z`
        : '',
      plottedCandles,
      plotWidth,
      historicalLast: candles.at(-1)?.close,
      latest: Number.isFinite(quote?.price) ? quote.price : closes.at(-1),
      first: closes[0],
      high,
      low,
      quoteY: hasNewerQuote ? 235 - ((quote.price - low) / spread) * 210 : null,
    }
  }, [candles, quote, quoteTimestamp, options?.showLatestQuote])

  const selectedCandle = selectedIndex === null ? null : candles[selectedIndex]
  const historySource = metadata?.provider === 'mock'
    ? 'Demo fixture data'
    : `Alpaca ${metadata?.feedDescription || 'IEX'}`

  return (
    <section className="stock-card stock-chart-card">
      <div className="stock-card-title">
        <h2>Historical price</h2>
      </div>
      {loading ? (
        <div className="stock-chart-state" role="status">Loading historical candles…</div>
      ) : error ? (
        <div className="stock-chart-state stock-chart-error" role="status">{errorText(error)}</div>
      ) : !chart ? (
        <div className="stock-chart-state" role="status">No {historySource} bars are available for this range.</div>
      ) : (
        <>
          {stale && <p className="stock-inline-warning" role="status">Showing cached historical data; the latest refresh failed.</p>}
          <p className={`stock-chart-source${options?.showSource === false ? ' compact' : ''}`} aria-label={`Source: ${historySource}${options?.showTimestamp !== false ? `, latest bar ${formatTimestamp(metadata?.dataTimestamp)}` : ''}`}>
            {options?.showSource === false ? historySource : `${historySource}${options?.showTimestamp !== false ? ` · latest bar ${formatTimestamp(metadata?.dataTimestamp)} · retrieved ${formatTimestamp(metadata?.timestamp)}` : ''}`}
          </p>
          {options?.showVolume !== false && <p className="stock-volume-caption">Latest bar volume: {formatVolume(candles.at(-1)?.volume)}</p>}
          {options?.showModeSelector !== false && <div className="stock-chart-modes" role="group" aria-label="Chart display">
            <button type="button" className={chartType === 'line' ? 'selected' : ''} aria-pressed={chartType === 'line'} onClick={() => setChartType('line')}>Line</button>
            <button type="button" className={chartType === 'candles' ? 'selected' : ''} aria-pressed={chartType === 'candles'} onClick={() => setChartType('candles')}>Candles</button>
          </div>}
          <div className="stock-price-chart">
            <div className="stock-chart-y-axis"><span>{formatMoney(chart.high, currency)}</span><span>{formatMoney((chart.high + chart.low) / 2, currency)}</span><span>{formatMoney(chart.low, currency)}</span></div>
            <svg
              viewBox="0 0 1000 260"
              preserveAspectRatio="none"
              role="img"
              tabIndex="0"
              aria-label={`Historical closing price plot with ${candles.length} bars. Use left and right arrow keys to inspect OHLCV values.`}
              onPointerMove={options?.showTooltip === false ? undefined : (event) => {
                const bounds = event.currentTarget.getBoundingClientRect()
                const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
                setSelectedIndex(Math.round(fraction * (candles.length - 1)))
              }}
              onPointerLeave={() => setSelectedIndex(null)}
              onKeyDown={options?.showTooltip === false ? undefined : (event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                event.preventDefault()
                setSelectedIndex((current) => {
                  const index = current ?? candles.length - 1
                  return Math.max(0, Math.min(candles.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))
                })
              }}
            >
              <defs><linearGradient id="historicalPriceFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#2676e5" stopOpacity=".17" /><stop offset="100%" stopColor="#2676e5" stopOpacity="0" /></linearGradient></defs>
              {chartType === 'line' && chart.area && <path className="stock-chart-area" d={chart.area} />}
              <path className="stock-chart-grid" d="M0 20H1000 M0 127H1000 M0 235H1000" />
              {chartType === 'line' && <path className={`stock-chart-line ${chart.latest >= chart.first ? 'positive' : 'negative'}`} d={chart.lines} />}
              {chartType === 'candles' && chart.plottedCandles.map((candle) => {
                const up = candle.close >= candle.open
                const bodyTop = Math.min(candle.yOpen, candle.yClose)
                const bodyHeight = Math.max(1, Math.abs(candle.yOpen - candle.yClose))
                const candleWidth = Math.max(1, Math.min(8, chart.plotWidth / chart.plottedCandles.length * 0.6))
                return (
                  <g className={`stock-candle ${up ? 'positive' : 'negative'}`} key={candle.timestamp}>
                    <line x1={candle.x} x2={candle.x} y1={candle.yHigh} y2={candle.yLow} />
                    <rect x={candle.x - candleWidth / 2} y={bodyTop} width={candleWidth} height={bodyHeight} />
                  </g>
                )
              })}
              {chart.quoteY !== null && <circle className="stock-chart-quote-marker" cx="985" cy={chart.quoteY} r="5" aria-label="Finnhub latest quote" />}
              {selectedIndex !== null && candles[selectedIndex] && <line className="stock-chart-crosshair" x1={(selectedIndex / Math.max(1, candles.length - 1)) * (chart.quoteY === null ? 1000 : 970)} x2={(selectedIndex / Math.max(1, candles.length - 1)) * (chart.quoteY === null ? 1000 : 970)} y1="15" y2="250" />}
            </svg>
            {options?.showTooltip !== false && selectedCandle && <div className="stock-chart-tooltip" role="status">
              <strong>{formatChartDate(selectedCandle.timestamp, range)}</strong>
              <span>O {formatMoney(selectedCandle.open, currency)} · H {formatMoney(selectedCandle.high, currency)}</span>
              <span>L {formatMoney(selectedCandle.low, currency)} · C {formatMoney(selectedCandle.close, currency)}</span>
            </div>}
          </div>
          <div className="stock-chart-x-axis"><span>{formatChartDate(candles[0]?.timestamp, range)}</span><span>{formatChartDate(candles.at(-1)?.timestamp, range)}</span></div>
        </>
      )}
      {options?.showRangeSelector !== false && <div className="stock-chart-ranges" aria-label="Historical price range">
        {RANGES.map((item) => <button type="button" key={item} className={range === item ? 'selected' : ''} aria-pressed={range === item} onClick={() => { setSelectedIndex(null); onRangeChange(item) }}>{item}</button>)}
      </div>}
    </section>
  )
}

export function FundamentalGrid({ fundamentals, currency, error, profileConfig }) {
  const enabledMetrics = new Set(profileConfig?.fundamentalMetrics ?? FUNDAMENTAL_FIELDS.map(({ key }) => key))
  const metricOrder = profileConfig?.fundamentalMetrics ?? FUNDAMENTAL_FIELDS.map(({ key }) => key)
  const fieldValue = (field) => field.key === 'marketCap'
    ? fundamentals?.canonicalMarketCap?.value ?? fundamentals?.marketCap ?? null
    : field.key === 'cashAndShortTermInvestments'
      ? fundamentals?.cashAndShortTermInvestments?.value ?? null
      : fundamentals?.[field.key]
  const fields = FUNDAMENTAL_FIELDS
    .filter((field) => enabledMetrics.has(field.key))
    .filter((field) => profileConfig?.transparency?.showUnavailable !== false
      || fieldValue(field) != null)
    .sort((left, right) => metricOrder.indexOf(left.key) - metricOrder.indexOf(right.key))
  const groups = [
    ['Valuation', ['marketCap', 'enterpriseValue', 'trailingPe', 'forwardPe', 'peg', 'priceSales', 'priceBook', 'evEbitda', 'fcfYield']],
    ['Growth', ['revenueGrowth', 'epsGrowth', 'operatingIncomeGrowth', 'netIncomeGrowth', 'freeCashFlowGrowth', 'revenueGrowth3Y', 'revenueGrowth5Y', 'epsGrowth3Y', 'epsGrowth5Y']],
    ['Profitability', ['grossMargin', 'operatingMargin', 'netMargin', 'fcfMargin', 'roe', 'roic']],
    ['Financial health', ['cash', 'cashAndShortTermInvestments', 'totalDebt', 'netDebt', 'debtEquity', 'currentRatio', 'quickRatio']],
    ['Cash flow', ['operatingCashFlow', 'capitalExpenditure', 'freeCashFlow', 'fcfMargin', 'fcfYield', 'cashConversion']],
    ['Shareholder returns', ['dividendYield', 'dividendPayoutRatio', 'dividendGrowth5Y']],
  ]
  return (
    <section className="stock-section">
      <SectionHeading title={t('Key fundamentals')} note="Tables distinguish provider-reported and MarketPilot-calculated values." />
      {profileConfig?.transparency?.showPeriods !== false
        && (fundamentals?.financialHealthAsOf || fundamentals?.balanceSheetPeriod) && (
        <p className="stock-inline-note" data-testid="financial-health-as-of">
          {fundamentals?.financialHealthAsOf
            ? `${t('Financial Health metrics as of')} ${fundamentals.financialHealthAsOf}${profileConfig?.transparency?.showSources === false ? '.' : ` · ${fundamentals.balanceSheetProvider ?? 'SEC EDGAR'}.`}`
            : `${t('Financial Health metrics use the')} ${fundamentals.balanceSheetPeriod} ${t('balance-sheet series; report date unavailable.')}`}
        </p>
      )}
      {error && <p className="stock-inline-warning" role="status">{errorText(error)} Fundamental metrics may be incomplete.</p>}
      {!fundamentals && !error && <p className="stock-inline-warning" role="status">Fundamental data is unavailable.</p>}
      <div className="stock-fundamental-tables">
        {groups.map(([title, keys]) => {
          const rows = fields.filter((field) => keys.includes(field.key))
          if (!rows.length) return null
          return (
            <div className="stock-fundamental-table-wrap" key={title}>
              <h3>{title}</h3>
              <table className="stock-fundamental-table">
                <thead><tr><th scope="col">Metric</th><th scope="col">Current</th><th scope="col">Status</th></tr></thead>
                <tbody>{rows.map((field) => {
                  const value = fieldValue(field)
                  const calculated = fundamentals?.calculatedFields?.includes(field.key)
                  const reason = fundamentals?.dataUnavailableReasons?.[field.key]
                  const status = calculated ? 'Calculated'
                    : value == null ? 'Unavailable'
                      : field.key === 'debtEquity' && fundamentals?.debtEquityStatus === 'PROVIDER_REPORTED'
                        ? 'Provider reported' : 'Reported'
                  return (
                    <tr key={field.key}>
                      <th scope="row">
                        {field.key === 'revenueGrowth'
                          ? `${profileConfig?.periods?.growthPeriod ? `Revenue growth — ${profileConfig.periods.growthPeriod}` : (fundamentals?.revenueGrowthLabel || 'Revenue growth — unavailable')}`
                          : field.label}
                          {profileConfig?.explanations?.fundamentals !== 'hidden'
                            && profileConfig?.transparency?.showCalculation !== false
                            && profileConfig?.transparency?.showCalculations !== false
                            && (
                          <details className="stock-metric-definition">
                            <summary aria-label={`Definition: ${field.label}`}>i</summary>
                            <p>{FUNDAMENTAL_EXPLANATIONS[field.key] || 'Financial metric. Coverage and calculation conventions vary by provider.'}</p>
                            {profileConfig?.transparency?.showSources !== false && fundamentals?.dataSources?.[field.key] && <p><strong>Source:</strong> {fundamentals.dataSources[field.key]}</p>}
                            {reason && <p><strong>Reason:</strong> {reason}</p>}
                          </details>
                        )}
                      </th>
                      <td title={reason || undefined} aria-label={value == null && reason ? `${field.label}: N/A. ${reason}` : undefined}>
                        {field.format(value, currency)}
                        {value == null && reason && profileConfig?.transparency?.showCalculations !== false
                          && <small className="stock-value-reason">{reason}</small>}
                      </td>
                      <td>{profileConfig?.transparency?.showQuality !== false
                        ? <span className={`stock-value-status ${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
                        : <span aria-label={status}>·</span>}</td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function FinancialStatementResults({
  annualFinancials,
  quarterlyFinancials,
  annualError,
  quarterlyError,
  annualMetadata,
  quarterlyMetadata,
  currency,
  options = {},
  financialRows,
}) {
  const validPeriods = (rows, type) => {
    const unique = new Map()
    for (const row of [...(Array.isArray(rows) ? rows : [])]
      .filter((item) => item?.periodEnd && Number.isInteger(item?.fiscalYear))
      .sort((left, right) => String(right.periodEnd).localeCompare(String(left.periodEnd)))) {
      const periodId = type === 'annual'
        ? String(row.fiscalYear)
        : `${row.fiscalYear}:${row.fiscalQuarter ?? 'unknown'}`
      if (!unique.has(periodId)) unique.set(periodId, row)
    }
    return [...unique.values()]
  }
  const annualRows = compareComparablePeriods(validPeriods(annualFinancials, 'annual'), 'annual')
  const quarterlyRows = compareComparablePeriods(validPeriods(quarterlyFinancials, 'quarterly'), 'quarterly')
  const allMetrics = [
    ['revenue', 'Revenue'],
    ['grossProfit', 'Gross profit'],
    ['operatingIncome', 'Operating income'],
    ['netIncome', 'Net income'],
    ['dilutedEPS', 'Diluted EPS'],
    ['operatingCashFlow', 'Operating cash flow'],
    ['capitalExpenditure', 'Capital expenditure'],
    ['freeCashFlow', 'Free cash flow'],
  ]
  const enabledMetrics = new Set(financialRows ?? allMetrics.map(([key]) => key))
  const metricOrder = financialRows ?? allMetrics.map(([key]) => key)
  const metrics = allMetrics
    .filter(([key]) => enabledMetrics.has(key))
    .sort((left, right) => metricOrder.indexOf(left[0]) - metricOrder.indexOf(right[0]))
  const settings = {
    annualSummary: true,
    quarterlySummary: true,
    annualMatrix: true,
    quarterlyMatrix: true,
    yoy: true,
    previousQuarter: true,
    cagr3Y: true,
    cagr5Y: true,
    sourceBadges: true,
    trendCharts: true,
    ...options,
  }
  const visibleAnnualRows = annualRows
    .filter((row) => row?.periodEnd && Number.isInteger(row?.fiscalYear))
    .slice(0, settings.annualHistoryLength ?? 10)
  const visibleQuarterlyRows = quarterlyRows
    .filter((row) => row?.periodEnd && Number.isInteger(row?.fiscalYear))
    .slice(0, 8)
  const isAvailable = (key, rows) => rows.some((row) => Number.isFinite(row?.[key]))
  const visibleMetrics = metrics.filter(([key]) => settings.transparency?.showUnavailable !== false
    || isAvailable(key, [...visibleAnnualRows, ...visibleQuarterlyRows]))
  const financialProvider = annualMetadata?.provider ?? quarterlyMetadata?.provider ?? 'Unavailable'
  const financialStale = annualMetadata?.stale === true || quarterlyMetadata?.stale === true
  const secFallback = financialProvider.toLowerCase() === 'finnhub'
    && Boolean(annualMetadata?.fallbackReason || quarterlyMetadata?.fallbackReason)
  const periodSource = (row) => {
    if (settings.transparency?.showSources === false && settings.transparency?.showPeriods === false) return null
    const sources = Object.values(row?.sources ?? {}).filter((source) => source?.form)
    const source = sources[0] ?? null
    const form = source?.form ?? row?.form ?? (row?.periodType === 'quarterly' ? '10-Q' : '10-K')
    const showSources = settings.transparency?.showSources !== false
    const showPeriods = settings.transparency?.showPeriods !== false
    const showCalculations = settings.transparency?.showCalculations !== false
    const provenance = [
      ...(showSources ? [['Provider', 'SEC EDGAR'], ['Filing form', form]] : []),
      ...(showPeriods ? [['Period end', source?.periodEnd ?? row?.periodEnd], ['Filing date', source?.filedAt ?? row?.filedAt]] : []),
      ...(showSources ? [['Accession number', source?.accessionNumber ?? row?.accessionNumber]] : []),
      ...(showCalculations ? [['Direct/calculated', source?.directOrCalculated ?? row?.directOrCalculated ?? 'reported']] : []),
    ]
    const sourceSummary = showSources
      ? source ? `SEC · ${form}` : financialProvider
      : showPeriods ? 'Period details' : null
    if (sourceSummary === null) return null
    return (
      <details className={`stock-financial-source-details${settings.sourceBadges ? '' : ' compact'}`}>
        <summary aria-label={`Source details for FY${row?.fiscalYear ?? ''}${row?.fiscalQuarter ? ` Q${row.fiscalQuarter}` : ''}`}>{sourceSummary}</summary>
        <dl>{provenance.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Unavailable'}</dd></div>)}</dl>
        {showCalculations && sources.some((item) => item.derivedFrom?.length > 0) && <p>One or more values are calculated from aligned SEC filings.</p>}
      </details>
    )
  }
  const renderTable = (rows, type) => {
    const renderRows = type === 'annual' ? visibleAnnualRows : visibleQuarterlyRows
    return (
    <div className="stock-financial-table-wrap">
      <table className="stock-financial-table">
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {renderRows.map((row) => (
              <th scope="col" key={`${row.fiscalYear}-${row.fiscalQuarter ?? 'annual'}-${row.periodEnd}`}>
                {type === 'quarterly' ? `Q${row.fiscalQuarter || 'N/A'} FY${row.fiscalYear || 'N/A'}` : `FY${row.fiscalYear || 'N/A'}`}
                <span className="stock-financial-column-source">{periodSource(row)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleMetrics.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {renderRows.map((row) => (
                <td key={`${key}-${row.fiscalYear}-${row.fiscalQuarter ?? 'annual'}-${row.periodEnd}`}>
                  <span title={row?.unavailableReasons?.[key] || undefined} aria-label={row?.unavailableReasons?.[key]
                    ? `${label}: N/A. ${row.unavailableReasons[key]}`
                    : undefined}>
                    {key === 'dilutedEPS'
                      ? formatNumber(Number.isFinite(row[key]) ? row[key] : null)
                      : formatMoney(Number.isFinite(row[key]) ? row[key] : null, currency, true)}
                  </span>
                  {settings.transparency?.showCalculations !== false && row?.unavailableReasons?.[key]
                    && <small className="stock-value-reason">{row.unavailableReasons[key]}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    )
  }
  const renderComparison = (rows, type) => (
    <div className="stock-financial-table-wrap">
      <table className="stock-financial-table stock-financial-comparison">
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">Latest period{rows[0] && <span className="stock-financial-column-source">{periodSource(rows[0])}</span>}</th>
            <th scope="col">{type === 'quarterly' ? 'Year-ago quarter' : 'Previous FY'}</th>
            {settings.yoy && <th scope="col">YoY</th>}
            {(type === 'quarterly' ? settings.previousQuarter : settings.cagr3Y) && <th scope="col">{type === 'quarterly' ? 'Previous quarter' : '3Y CAGR'}</th>}
            {type === 'annual' && settings.cagr5Y && <th scope="col">5Y CAGR</th>}
          </tr>
        </thead>
        <tbody>
          {visibleMetrics.map(([key, label]) => {
            const latest = rows[0] ?? null
            const prior = latest?.priorComparable ?? null
            const previousQuarter = latest?.previousQuarter ?? null
            const yoy = latest ? latest[`${key}Yoy`] : null
            const cagr3Y = latest?.[`${key}Cagr3Y`] ?? null
            const cagr5Y = latest?.[`${key}Cagr5Y`] ?? null
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{key === 'dilutedEPS' ? formatNumber(latest?.[key]) : formatMoney(finiteOrNull(latest?.[key]), currency, true)}</td>
                <td>{key === 'dilutedEPS' ? formatNumber(prior?.[key]) : formatMoney(finiteOrNull(prior?.[key]), currency, true)}</td>
                {settings.yoy && <td>{Number.isFinite(yoy) ? (yoy < 0 ? '−' : '') + formatPercent(Math.abs(yoy)) : 'N/A'}</td>}
                {(type === 'quarterly' ? settings.previousQuarter : settings.cagr3Y) && <td>{type === 'quarterly'
                  ? (key === 'dilutedEPS' ? formatNumber(previousQuarter?.[key]) : formatMoney(finiteOrNull(previousQuarter?.[key]), currency, true))
                  : formatPercent(cagr3Y)}</td>}
                {type === 'annual' && settings.cagr5Y && <td>{formatPercent(cagr5Y)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  const trendCards = [
    ['Revenue', 'revenue', (value) => formatMoney(value, currency, true)],
    ['Diluted EPS', 'dilutedEPS', (value) => formatNumber(value)],
    ['Free cash flow', 'freeCashFlow', (value) => formatMoney(value, currency, true)],
    ['Gross margin', 'grossMargin', (value) => formatPercent(value)],
    ['Operating margin', 'operatingMargin', (value) => formatPercent(value)],
    ['Net margin', 'netMargin', (value) => formatPercent(value)],
  ]
  const sparkPoints = (rows, key) => {
    const values = [...rows].reverse()
      .map((row) => Number.isFinite(row[key]) ? row[key] : null)
      .filter((value) => value !== null)
    if (values.length < 2) return null
    const minimum = Math.min(...values)
    const maximum = Math.max(...values)
    const range = maximum - minimum
    return values.map((value, index) => {
      const x = values.length === 1 ? 0 : (index / (values.length - 1)) * 100
      const y = range === 0 ? 20 : 40 - ((value - minimum) / range) * 34
      return `${x.toFixed(1)},${y.toFixed(1)}`
    }).join(' ')
  }

  return (
    <section className="stock-section stock-financial-results">
      <SectionHeading title="Financial statements" note={`${financialProvider} reported periods; YoY compares aligned fiscal periods${secFallback ? ' · SEC unavailable; Finnhub fallback' : ''}${financialStale ? ' · STALE cache' : ''}.`} />
      {settings.trendCharts && visibleAnnualRows.length > 0 && (
        <div className="stock-financial-trends" aria-label="Available annual financial trends">
          {trendCards.map(([label, key, formatter]) => {
            const points = sparkPoints(visibleAnnualRows, key)
            const latest = visibleAnnualRows.find((row) => Number.isFinite(row[key]))?.[key]
            return (
              <article className="stock-financial-trend-card" key={label}>
                <span>{label}</span>
                <strong>{formatter(finiteOrNull(latest))}</strong>
                {points
                  ? <svg viewBox="0 0 100 45" role="img" aria-label={`${label} historical trend from available annual reports`}><polyline points={points} /></svg>
                  : <small>Insufficient history</small>}
              </article>
            )
          })}
        </div>
      )}
      <div className="stock-financial-tabs" role="tablist" aria-label="Financial statement period">
        <details open>
          <summary>Annual statements</summary>
          {annualError && <p className="stock-inline-warning" role="status">{errorText(annualError)} Annual statement history is unavailable.</p>}
          {visibleAnnualRows.length ? <>
            {settings.annualHistoryLength && <p className="stock-financial-empty">Showing {visibleAnnualRows.length} of up to {settings.annualHistoryLength} validated fiscal years.</p>}
            {settings.annualSummary && renderComparison(visibleAnnualRows, 'annual')}
            {settings.annualMatrix && renderTable(visibleAnnualRows, 'annual')}
            {!settings.annualSummary && !settings.annualMatrix && <p className="stock-financial-empty">Annual tables are hidden in this profile.</p>}
          </> : <p className="stock-financial-empty">No annual reported-period data is available.</p>}
        </details>
        <details>
          <summary>Quarterly statements</summary>
          {quarterlyError && <p className="stock-inline-warning" role="status">{errorText(quarterlyError)} Quarterly statement history is unavailable.</p>}
          {visibleQuarterlyRows.length ? <>
            {settings.quarterlySummary && renderComparison(visibleQuarterlyRows, 'quarterly')}
            {settings.quarterlyMatrix && renderTable(visibleQuarterlyRows, 'quarterly')}
            {!settings.quarterlySummary && !settings.quarterlyMatrix && <p className="stock-financial-empty">Quarterly tables are hidden in this profile.</p>}
          </> : <p className="stock-financial-empty">No quarterly reported-period data is available.</p>}
        </details>
      </div>
    </section>
  )
}

export function StockAnalysisProfileSection({ section, density, children }) {
  return (
    <div id={`stock-profile-section-${section}`} className={`stock-profile-section${density === 'compact' ? ' compact' : ''}`}>
      {children}
    </div>
  )
}

function TechnicalGrid({ readings, indicators, error, stale, currency, profileConfig }) {
  const displayValues = {
    'RSI (14)': formatNumber(indicators?.rsi14),
    'SMA (20)': formatMoney(indicators?.sma20, currency),
    'SMA (50)': formatMoney(indicators?.sma50, currency),
    'SMA (200)': formatMoney(indicators?.sma200, currency),
    'EMA (12 / 26)': Number.isFinite(indicators?.ema12) && Number.isFinite(indicators?.ema26)
      ? `${formatMoney(indicators.ema12, currency)} / ${formatMoney(indicators.ema26, currency)}` : 'N/A',
    MACD: formatMoney(indicators?.macd, currency),
    'MACD signal': formatMoney(indicators?.macdSignal, currency),
    'Volume average (20)': formatVolume(indicators?.averageVolume),
    'Relative volume': Number.isFinite(indicators?.relativeVolume) ? `${indicators.relativeVolume.toFixed(2)}×` : 'N/A',
    'Trend context': readings.find((item) => item.label === 'Trend context')?.value ?? 'N/A',
  }
  const explanations = {
    'RSI (14)': EXPLANATIONS.rsi,
    'SMA (20)': EXPLANATIONS.average,
    'SMA (50)': EXPLANATIONS.average,
    'SMA (200)': EXPLANATIONS.average,
    'EMA (12 / 26)': EXPLANATIONS.ema,
    MACD: EXPLANATIONS.macd,
    'MACD signal': EXPLANATIONS.macd,
    'Volume average (20)': EXPLANATIONS.averageVolume,
    'Relative volume': EXPLANATIONS.relativeVolume,
    'Trend context': EXPLANATIONS.trend,
  }

  return (
    <section className="stock-section">
      <SectionHeading title="Technical analysis" note={error ? 'Historical indicators unavailable; missing values show as N/A.' : stale ? 'Calculated locally from stale cached candles.' : 'Calculated locally from historical candles; explanations are educational.'} />
      <div className="stock-technicals-grid">
        {readings.filter((item) => (profileConfig?.technicalMetrics ?? TECHNICAL_METRICS).includes(item.label)).map((item) => (
          <article className="stock-technical-card" key={item.label}>
            <div className="stock-technical-top"><span>{item.label}</span><span className={`stock-indicator-state ${item.state}`}>{item.state}</span></div>
            <strong>{displayValues[item.label] ?? 'N/A'}</strong>
            {profileConfig?.explanations?.technicals !== 'hidden' && <details open={profileConfig?.explanations?.technicals === 'always'}><summary>What does this mean?</summary><p>{explanations[item.label]}</p></details>}
          </article>
        ))}
      </div>
    </section>
  )
}

function AnalysisPanel({ analysis, assessment, options = {}, showSnapshot = true, showFactors = true }) {
  const sections = [
    { title: 'Bullish factors', key: 'bullishFactors', tone: 'bullish' },
    { title: 'Bearish factors', key: 'bearishFactors', tone: 'bearish' },
    { title: 'Risks', key: 'risks', tone: 'risk' },
    { title: 'Things to watch', key: 'thingsToWatch', tone: 'watch' },
  ]
  return (
    <div className="stock-analysis-panels">
      {showSnapshot && <section className="stock-section">
      <SectionHeading title={t('Long-term investment assessment')} note="Separate dimensions; informational only, not a recommendation." />
      <div className="stock-signal-banner">
        {assessment?.dimensions ? (
          <div className="stock-assessment-dimensions">
            {assessment.dimensions.map((item) => (
              <article className="stock-assessment-dimension" key={item.category}>
                <span>{item.label}</span><strong>{item.state}</strong><small>{item.detail}</small>
              </article>
            ))}
            <p className="stock-assessment-narrative">{assessment.narrative}</p>
          </div>
        ) : options.signal !== false && <>
        <div className="stock-signal-value unavailable">
          <span>Overall signal</span><strong>Insufficient Data</strong>
        </div>
        <p>Available evidence is insufficient for a directional assessment.</p>
        </>}
        {options.why !== false && <details className="stock-why-signal">
          <summary>Why this signal?</summary>
          <p>{analysis.explanation}</p>
          {analysis.influencingFactors?.length > 0
            ? <ul>{analysis.influencingFactors.map((factor) => <li key={factor.title}>{factor.title} ({factor.score > 0 ? '+1' : '−1'})</li>)}</ul>
            : <p>No directional factors were available to score.</p>}
        </details>}
      </div>
      </section>}
      {showFactors && <section className="stock-section">
        <SectionHeading title="MarketPilot factors" note="Explanations are informational, not recommendations." />
      <div className="stock-analysis-grid">
        {sections.filter((section) => {
          if (section.key === 'bullishFactors') return options.bullish !== false
          if (section.key === 'bearishFactors') return options.bearish !== false
          if (section.key === 'risks') return options.risks !== false
          return options.thingsToWatch !== false
        }).map((section) => (
          <article className={`stock-analysis-card ${section.tone}`} key={section.key}>
            <h3>{section.title}</h3>
            {analysis[section.key].length ? (
              <ul>{analysis[section.key].map((factor) => <li key={factor.title || factor}>{factor.title ? <><strong>{factor.title}</strong><span>{factor.detail}</span></> : factor}</li>)}</ul>
            ) : <p className="stock-empty-copy">No factors are available from the current data.</p>}
          </article>
        ))}
      </div>
    </section>}
    </div>
  )
}

function EarningsSection({ earnings, analyst, error, currency }) {
  return (
    <section className="stock-section">
      <SectionHeading title="Earnings" note="Reported values and estimated calendar values remain separate." />
      {error && <p className="stock-inline-warning" role="status">{errorText(error)}</p>}
      {earnings ? (
        <>
        <article className="stock-card stock-earnings-card">
          <div className="stock-earnings-heading">
            <strong>{earnings.latestQuarter || 'Latest reported event: N/A'}</strong>
            <span>{earnings.providerPeriod ? `Provider period: ${earnings.providerPeriod}` : 'Provider period: N/A'}</span>
          </div>
          <dl className="stock-earnings-facts">
            <div><dt>Actual EPS</dt><dd>{formatMoney(earnings.epsActual, currency)}</dd></div>
            <div><dt>Estimated EPS</dt><dd>{formatMoney(earnings.epsEstimate, currency)}</dd></div>
            <div><dt>EPS surprise</dt><dd>{formatMoney(earnings.epsSurprise, currency)}</dd></div>
            <div><dt>Actual revenue</dt><dd>{formatMoney(earnings.revenueActual, currency, true)}</dd></div>
            <div><dt>Estimated revenue</dt><dd>{formatMoney(earnings.revenueEstimate, currency, true)}</dd></div>
            <div><dt>Fiscal quarter end</dt><dd>{earnings.dateFields?.fiscalQuarterEnd || 'N/A — fiscal period mapping is ambiguous'}</dd></div>
            <div><dt>Earnings announcement</dt><dd>{earnings.dateFields?.earningsAnnouncementDate || 'N/A — provider report date is not verified'}</dd></div>
            <div><dt>Upcoming estimated earnings</dt><dd>{earnings.dateFields?.upcomingEstimatedDate ? `Estimated · ${earnings.dateFields.upcomingEstimatedDate}` : 'N/A — no future calendar date'}</dd></div>
          </dl>
        </article>
        <div className="stock-analyst-section">
          <SectionHeading title="Analyst expectations" note="Forward-looking data is never presented as reported financials." />
          <div className="stock-fundamental-tables">
            <div className="stock-fundamental-table-wrap">
              <h3>Recommendation consensus</h3>
              {analyst?.recommendationConsensus?.length ? (
                <table className="stock-fundamental-table">
                  <thead><tr><th scope="col">Period</th><th scope="col">Strong Buy</th><th scope="col">Buy</th><th scope="col">Hold</th><th scope="col">Sell</th><th scope="col">Strong Sell</th></tr></thead>
                  <tbody>{analyst.recommendationConsensus.map((row) => (
                    <tr key={row.period}><th scope="row">{row.period}</th><td>{row.strongBuy ?? 'N/A'}</td><td>{row.buy ?? 'N/A'}</td><td>{row.hold ?? 'N/A'}</td><td>{row.sell ?? 'N/A'}</td><td>{row.strongSell ?? 'N/A'}</td></tr>
                  ))}</tbody>
                </table>
              ) : <p className="stock-financial-empty">N/A — no recommendation consensus returned.</p>}
            </div>
            <div className="stock-fundamental-table-wrap">
              <h3>Forward estimates and coverage</h3>
              <table className="stock-fundamental-table">
                <tbody>
                  <tr><th scope="row">Annual EPS consensus</th><td>{analyst?.epsAnnual?.status === 'PLAN_RESTRICTED' ? 'N/A — plan restricted' : 'N/A'}</td></tr>
                  <tr><th scope="row">Annual revenue consensus</th><td>{analyst?.revenueAnnual?.status === 'PLAN_RESTRICTED' ? 'N/A — plan restricted' : 'N/A'}</td></tr>
                  <tr><th scope="row">Price target</th><td>{analyst?.priceTarget?.status === 'PLAN_RESTRICTED' ? 'N/A — plan restricted' : 'N/A'}</td></tr>
                  <tr><th scope="row">Split history</th><td>{analyst?.splits?.status === 'PLAN_RESTRICTED' ? 'N/A — plan restricted' : 'N/A'}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
        </>
      ) : <p className="stock-financial-empty">Earnings information is unavailable.</p>}
    </section>
  )
}

function NewsSection({ news, metadata, error, options = {} }) {
  const isDemo = metadata?.provider === 'mock'
  const stories = [...(news ?? [])].sort((left, right) => options.sort === 'relevance'
    ? 0
    : String(right.publishedAt ?? '').localeCompare(String(left.publishedAt ?? ''))).slice(0, options.maxStories ?? 10)
  return (
    <section className="stock-section">
      <SectionHeading title="Recent news" note={isDemo ? 'DEMO NEWS' : 'Finnhub company news'} />
      {error && <p className="stock-inline-warning" role="status">{errorText(error)}</p>}
      {metadata?.stale && <p className="stock-inline-warning" role="status">Showing cached news; the latest refresh failed.</p>}
      {stories.length ? (
        <div className="stock-news-grid">
          {stories.map((item) => (
            <article className="stock-card stock-news-card" key={`${item.source}-${item.headline}`}>
              {options.showSource !== false && <span>{item.source || 'Source unavailable'}</span>}
              <h3>{item.headline}</h3>
              {options.showSummary !== false && <p>{item.summary || 'Summary unavailable.'}</p>}
              {options.showPublishedTime !== false && <time>{formatTimestamp(item.publishedAt)}</time>}
              {options.showExternalLink !== false && item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">Read story (opens in a new tab)</a>}
            </article>
          ))}
        </div>
      ) : (
        <div className="stock-news-empty">{isDemo ? 'DEMO NEWS · No live headlines are included in the mock provider.' : 'No news items are available from the configured provider.'}</div>
      )}
    </section>
  )
}

function StockAnalysis({
  initialSymbol = 'NVDA',
  watchlist,
  onToggleWatchlist,
  onSelectSymbol,
  activeViewProfile,
  profiles = [],
  onSelectProfile,
  onManageProfiles,
  onPaperTrade,
}) {
  const symbol = initialSymbol
  const { preferences } = useAuth()
  const baseProfileConfig = activeViewProfile?.config
  const profileConfig = useMemo(() => baseProfileConfig ? {
    ...baseProfileConfig,
    density: preferences?.density || baseProfileConfig.density,
    periods: { ...baseProfileConfig.periods, ...(preferences?.stock_analysis_config?.periods ?? {}) },
    transparency: { ...baseProfileConfig.transparency, ...(preferences?.stock_analysis_config?.transparency ?? {}) },
  } : baseProfileConfig, [baseProfileConfig, preferences])
  const [searchValue, setSearchValue] = useState('')
  const [searchResult, setSearchResult] = useState(null)
  const [searchSubmitting, setSearchSubmitting] = useState(false)
  const [rangeSelection, setRangeSelection] = useState({ profileId: activeViewProfile?.id, value: null })
  const range = rangeSelection.profileId === activeViewProfile?.id
    ? rangeSelection.value ?? profileConfig?.chart?.range ?? '1M'
    : profileConfig?.chart?.range ?? '1M'
  const setRange = (value) => setRangeSelection({ profileId: activeViewProfile?.id, value })
  const [retryCount, setRetryCount] = useState(0)
  const [stockResult, setStockResult] = useState(null)
  const [historyResult, setHistoryResult] = useState(null)
  const [watchlistNotice, setWatchlistNotice] = useState('')
  const [paperTradeOpen, setPaperTradeOpen] = useState(false)
  const [paperRevision, setPaperRevision] = useState(0)
  const [paperTradeNotice, setPaperTradeNotice] = useState('')

  useEffect(() => {
    if (!watchlistNotice) return undefined
    const timer = setTimeout(() => setWatchlistNotice(''), 2400)
    return () => clearTimeout(timer)
  }, [watchlistNotice])

  useEffect(() => paperTradingService.subscribe(() => setPaperRevision((value) => value + 1)), [])

  useEffect(() => {
    let active = true
    const query = searchValue.trim()
    if (!query) return () => { active = false }

    const timer = setTimeout(() => {
      marketDataService.searchSymbols(query)
        .then((result) => {
          if (active) setSearchResult({
            query,
            items: Array.isArray(result?.data) ? result.data.filter((item) => typeof item?.symbol === 'string') : [],
            error: null,
          })
        })
        .catch((error) => {
          if (active) setSearchResult({ query, items: [], error })
        })
    }, 180)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [searchValue])

  useEffect(() => {
    const requestGuard = createStockAnalysisRequestGuard((result) => {
      setStockResult({ key: `${symbol}:${retryCount}`, ...result })
    })
    loadStockAnalysisData(symbol, marketDataService, profileConfig).then(requestGuard.resolve)

    return () => requestGuard.cancel()
  }, [symbol, retryCount, profileConfig])

  useEffect(() => {
    const sections = new Set(profileConfig?.sections ?? ['chart', 'technicals'])
    const wantsChart = sections.has('chart')
    const wantsTechnicals = sections.has('technicals')
    let active = true
    Promise.allSettled([
      wantsChart ? marketDataService.getHistoricalPrices(symbol, range) : Promise.resolve({ data: [], metadata: null }),
      wantsTechnicals ? marketDataService.getHistoricalPrices(symbol, '1Y') : Promise.resolve({ data: [], metadata: null }),
    ]).then(([chartResult, indicatorResult]) => {
      if (!active) return
      setHistoryResult({
        key: `${symbol}:${range}:${retryCount}`,
        chartError: getFailure(chartResult),
        candles: chartResult.status === 'fulfilled' && Array.isArray(chartResult.value?.data) ? chartResult.value.data : [],
        chartStale: chartResult.status === 'fulfilled' && chartResult.value?.metadata?.stale === true,
        chartMetadata: chartResult.status === 'fulfilled' ? chartResult.value?.metadata : null,
        indicatorError: getFailure(indicatorResult),
        indicatorCandles: indicatorResult.status === 'fulfilled' && Array.isArray(indicatorResult.value?.data) ? indicatorResult.value.data : [],
        indicatorStale: indicatorResult.status === 'fulfilled' && indicatorResult.value?.metadata?.stale === true,
      })
    })

    return () => { active = false }
  }, [symbol, range, retryCount, profileConfig?.sections])

  const activeStockResult = stockResult?.key === `${symbol}:${retryCount}` ? stockResult : null
  const stockData = activeStockResult?.data
  const quoteError = activeStockResult?.error
  const loading = !activeStockResult
  useEffect(() => {
    if (loading) return
    const enabled = new Set(profileConfig?.sections ?? [])
    const landingSection = enabled.has(profileConfig?.defaultSection)
      ? profileConfig.defaultSection
      : (profileConfig?.sectionOrder ?? []).find((section) => enabled.has(section))
    if (!landingSection) return
    const target = document.getElementById(`stock-profile-section-${landingSection}`)
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [activeViewProfile?.id, loading, profileConfig?.defaultSection, profileConfig?.sections, profileConfig?.sectionOrder])
  const historyKey = `${symbol}:${range}:${retryCount}`
  const activeHistoryResult = historyResult?.key === historyKey ? historyResult : null
  const candles = activeHistoryResult?.candles ?? EMPTY_ARRAY
  const chartError = activeHistoryResult?.chartError
  const chartLoading = !activeHistoryResult
  const indicatorCandles = activeHistoryResult?.indicatorCandles ?? EMPTY_ARRAY
  const indicatorError = activeHistoryResult?.indicatorError
  const indicatorStale = activeHistoryResult?.indicatorStale === true
  const chartStale = activeHistoryResult?.chartStale === true
  const chartMetadata = activeHistoryResult?.chartMetadata
  const activeSearchResult = searchResult?.query === searchValue.trim() ? searchResult : null
  const suggestions = activeSearchResult?.items ?? []
  const searchError = activeSearchResult?.error
  const searchLoading = Boolean(searchValue.trim() && !activeSearchResult)
  const quote = stockData?.quote?.data ?? null
  void paperRevision
  const paperActiveSimulation = paperTradingService.getActiveSimulation()
  const paperPosition = paperActiveSimulation?.state === 'ACTIVE'
    ? paperTradingService.getPositions(paperActiveSimulation.id, { [symbol]: quote?.price }).find((position) => position.symbol === symbol)
    : null
  const profile = stockData?.profile?.data ?? null
  const fundamentals = stockData?.fundamentals?.data ?? null
  const earnings = stockData?.earnings?.data ?? null
  const analyst = stockData?.analyst?.data ?? null
  const annualFinancials = stockData?.annualFinancials?.data ?? EMPTY_ARRAY
  const quarterlyFinancials = stockData?.quarterlyFinancials?.data ?? EMPTY_ARRAY
  const calculatedPeriods = useMemo(
    () => calculateFinancialMetrics([...annualFinancials, ...quarterlyFinancials]),
    [annualFinancials, quarterlyFinancials],
  )
  const enrichedFundamentals = useMemo(
    () => enrichFundamentals(fundamentals, {
      periods: calculatedPeriods,
      quote,
      forwardEps: earnings?.forwardEps,
    }),
    [fundamentals, calculatedPeriods, quote, earnings],
  )
  const coverageReport = useMemo(() => buildCoverageReport({
    profile,
    quote,
    fundamentals: enrichedFundamentals,
    annualFinancials,
    earnings,
    analyst,
  }), [profile, quote, enrichedFundamentals, annualFinancials, earnings, analyst])
  const news = Array.isArray(stockData?.news?.data)
    ? stockData.news.data.filter((item) => typeof item?.headline === 'string')
    : []
  const quoteMetadata = stockData?.quote?.metadata
  const currency = quoteMetadata?.currency || 'USD'
  const metadata = quoteMetadata
  const marketStatus = stockData?.marketStatus?.data?.status || metadata?.marketStatus || 'unknown'
  const indicators = useMemo(() => calculateTechnicalIndicators(indicatorCandles), [indicatorCandles])
  const technicalReadings = useMemo(() => buildTechnicalReadings(quote, indicators), [quote, indicators])
  const analysis = useMemo(() => analyzeMarket({ quote, fundamentals: enrichedFundamentals, indicators }), [quote, enrichedFundamentals, indicators])
  const assessment = useMemo(() => buildLongTermAssessment({ quote, fundamentals: enrichedFundamentals, indicators }), [quote, enrichedFundamentals, indicators])
  const isInWatchlist = watchlist.some((item) => item.symbol === symbol)

  useEffect(() => {
    if (!quote || !assessment || !coverageReport) return
    const annualRows = compareComparablePeriods(calculatedPeriods, 'annual')
    publishOverviewResearchSnapshot({
      symbol,
      assessment,
      fundamentals: {
        trailingPe: enrichedFundamentals?.trailingPe ?? null,
      },
      latestAnnual: annualRows.find((row) => row.periodType === 'annual') ?? null,
      coverage: coverageReport,
    })
  }, [symbol, quote, assessment, enrichedFundamentals, calculatedPeriods, coverageReport])

  async function submitSearch(event) {
    event.preventDefault()
    const query = searchValue.trim()
    if (!query) return
    setSearchSubmitting(true)
    try {
      const result = await marketDataService.searchSymbols(query)
      const matches = Array.isArray(result?.data)
        ? result.data.filter((item) => typeof item?.symbol === 'string')
        : []
      const normalizedQuery = query.toUpperCase()
      const selected = matches.find((item) => item.symbol.toUpperCase() === normalizedQuery) ?? matches[0]
      if (!selected) {
        throw new MarketDataError(`No matching symbol was found for “${normalizedQuery}”.`, 'INVALID_SYMBOL')
      }
      onSelectSymbol(selected.symbol)
      setSearchValue('')
      setSearchResult(null)
    } catch (error) {
      setSearchResult({ query, items: [], error })
    } finally {
      setSearchSubmitting(false)
    }
  }

  function selectSuggestion(item) {
    onSelectSymbol(item.symbol)
    setSearchValue('')
    setSearchResult(null)
  }

  function toggleCurrentWatchlist() {
    const companyName = profile?.companyName || quote?.companyName || symbol
    onToggleWatchlist({
      symbol,
      companyName,
      exchange: profile?.exchange || quote?.exchange || metadata?.exchange || null,
    })
    setWatchlistNotice(isInWatchlist ? `${companyName} removed from your watchlist.` : `${companyName} added to your watchlist.`)
  }

  function retry() {
    setRetryCount((count) => count + 1)
  }

  if (loading) {
    return <div className="stock-analysis"><div className="stock-page-loading" role="status">Loading {symbol} research workspace…</div></div>
  }

  if (quoteError) {
    return (
      <div className="stock-analysis">
        <div className="stock-analysis-intro"><p className="eyebrow">RESEARCH WORKSPACE</p><h1>Stock Analysis</h1></div>
        <DataState title={quoteError.code === 'RATE_LIMITED' ? 'Provider limit reached' : 'Market data unavailable'} message={errorText(quoteError)} action="Retry" onAction={retry} />
      </div>
    )
  }

  const badge = dataBadge(metadata, marketStatus)
  const marketStatusLabel = marketStatus === 'open' ? 'Market open' : marketStatus === 'closed' ? 'Market closed' : 'Market status unavailable'
  const staleSections = [
    stockData?.quote,
    stockData?.profile,
    stockData?.fundamentals,
    stockData?.earnings,
    stockData?.annualFinancials,
    stockData?.quarterlyFinancials,
    stockData?.news,
    stockData?.marketStatus,
  ].filter((result) => result?.metadata?.stale).length
  const enabledSections = new Set(profileConfig?.sections ?? ['quote', 'chart', 'snapshot', 'factors', 'fundamentals', 'financials', 'technicals', 'company', 'earnings', 'news'])
  const sectionOrder = profileConfig?.sectionOrder ?? ['quote', 'chart', 'snapshot', 'factors', 'fundamentals', 'financials', 'technicals', 'company', 'earnings', 'news']
  const visibleSections = getVisibleStockAnalysisSections(sectionOrder, enabledSections)
  const chartOptions = profileConfig?.chart ?? {}
  const financialOptions = {
    ...(profileConfig?.financials ?? {}),
    annualHistoryLength: preferences?.stock_analysis_config?.annualHistoryLength ?? profileConfig?.annualHistoryLength,
    transparency: profileConfig?.transparency,
  }
  const renderProfileSection = (section) => {
    if (!enabledSections.has(section)) return null
    if (section === 'quote') return (
      <section className="stock-quote-card" key={section}>
        <div className="stock-identity">
          <div className="stock-company-mark">{(profile?.companyName || quote?.companyName || symbol).slice(0, 1)}</div>
          <div>
            <h2>{profile?.companyName || quote?.companyName || symbol}</h2>
            <p>{quote?.symbol || symbol}<span>·</span>{profile?.exchange || quote?.exchange || metadata?.exchange || 'N/A'}<span>·</span>{profile?.sector || 'Sector N/A'}<span>·</span>{currency}</p>
            <button type="button" className={`stock-watchlist-button${isInWatchlist ? ' added' : ''}`} onClick={toggleCurrentWatchlist} aria-label={`${isInWatchlist ? 'Remove' : 'Add'} ${profile?.companyName || quote?.companyName || symbol} ${isInWatchlist ? 'from' : 'to'} watchlist`} aria-pressed={isInWatchlist}>
              <span aria-hidden="true">{isInWatchlist ? '★' : '☆'}</span> {isInWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
            </button>
              <button type="button" className="stock-paper-trade-button" onClick={() => setPaperTradeOpen(true)}>Paper Trade</button>
            {paperPosition && (
              <div className="stock-paper-position" aria-label="Simulated paper trading position">
                <strong>SIMULATED · {paperActiveSimulation.name}</strong>
                <span>{paperPosition.quantity} shares · Avg cost {formatMoney(paperPosition.weightedAverageCost, currency)}</span>
                <span>Current value {formatMoney(paperPosition.marketValue, currency)} · P/L {formatMoney(paperPosition.unrealizedPnL, currency)}</span>
                <button type="button" onClick={() => setPaperTradeOpen(true)}>Paper Buy / Sell</button>
                <button type="button" onClick={() => onPaperTrade?.(symbol)}>Open Paper Portfolio</button>
              </div>
            )}
          </div>
        </div>
        <div className="stock-quote-price">
          <span className="stock-quote-label">{metadata?.provider === 'mock' ? 'Latest price · DEMO' : 'Latest price · Finnhub'}</span>
          <strong>{formatMoney(quote?.price, currency)}</strong>
          <span className={`stock-daily-change ${quote?.change >= 0 ? 'positive' : 'negative'}`}>{Number.isFinite(quote?.change) ? `${quote.change >= 0 ? '+' : '−'}${formatMoney(Math.abs(quote.change), currency)} (${Number.isFinite(quote.changePercent) ? `${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%` : 'percentage N/A'})` : 'Daily change N/A'}</span>
        </div>
        <div className="stock-quote-actions">
          <span className="stock-market-status"><i className={marketStatus === 'open' ? 'open' : ''} />{marketStatusLabel}</span>
          <span className="stock-timestamp">{formatTimestamp(metadata?.timestamp)}</span>
        </div>
      </section>
    )
    if (section === 'chart') return <PriceChart key={`${section}:${activeViewProfile?.id}`} candles={candles} range={range} onRangeChange={setRange} loading={chartLoading} error={chartError} currency={currency} stale={chartStale} metadata={chartMetadata} quote={quote} quoteTimestamp={metadata?.timestamp} options={chartOptions} />
    if (section === 'snapshot' || section === 'factors') return (
      <AnalysisPanel
        key={section}
        analysis={analysis}
        assessment={assessment}
        options={profileConfig?.analysis}
        showSnapshot={section === 'snapshot'}
        showFactors={section === 'factors'}
      />
    )
    if (section === 'fundamentals') return <FundamentalGrid key={section} fundamentals={enrichedFundamentals} currency={currency} error={stockData?.errors?.fundamentals} profileConfig={profileConfig} />
    if (section === 'financials') return <FinancialStatementResults key={section} annualFinancials={annualFinancials} quarterlyFinancials={quarterlyFinancials} annualError={stockData?.errors?.annualFinancials} quarterlyError={stockData?.errors?.quarterlyFinancials} annualMetadata={stockData?.annualFinancials?.metadata} quarterlyMetadata={stockData?.quarterlyFinancials?.metadata} currency={currency} options={financialOptions} financialRows={profileConfig?.financialRows} />
    if (section === 'technicals') return <TechnicalGrid key={section} readings={technicalReadings} indicators={indicators} error={indicatorError} stale={indicatorStale} currency={currency} profileConfig={profileConfig} />
    if (section === 'earnings') return <EarningsSection key={section} earnings={earnings} analyst={analyst} coverage={coverageReport} error={stockData?.errors?.earnings} currency={currency} />
    if (section === 'dataQuality') return <CoverageSummary key={section} coverage={coverageReport} profileConfig={profileConfig} />
    if (section === 'news') return <NewsSection key={section} news={news} metadata={stockData?.news?.metadata || metadata} error={stockData?.errors?.news} options={profileConfig?.news} />
    return null
  }

  return (
    <div className="stock-analysis">
      <div className="stock-demo-banner"><span className={`stock-data-badge ${badge.className}`}>{badge.label}</span><span>{metadata?.provider === 'mock' ? 'Illustrative sample values only — not live prices or current financial information.' : staleSections ? `${staleSections} data request(s) are using cached values because refresh failed.` : 'Market data sources are identified with each section.'}</span></div>
      <header className="stock-analysis-intro">
        <div>
          <p className="eyebrow">RESEARCH WORKSPACE</p>
          <h1>Stock Analysis</h1>
          <label className="stock-profile-selector">View profile
            <select aria-label="Stock Analysis view profile" value={activeViewProfile?.id ?? 'standard'} onChange={(event) => {
              if (event.target.value === 'manage') onManageProfiles?.()
              else onSelectProfile?.(event.target.value)
            }}>
              <optgroup label="Current profile"><option value={activeViewProfile?.id ?? 'standard'}>{activeViewProfile?.name ?? 'Standard'}</option></optgroup>
              <optgroup label="Built-in profiles">{profiles.filter((item) => item.builtIn && item.id !== activeViewProfile?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
              <optgroup label="My profiles">{profiles.filter((item) => !item.builtIn && item.id !== activeViewProfile?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
              <option value="manage">Manage Profiles…</option>
            </select>
          </label>
          <p className="heading-subtitle">A closer look at company fundamentals, price history and market context.</p>
        </div>
        <form className="stock-symbol-search" onSubmit={submitSearch}>
          <label htmlFor="stock-symbol-input">Search symbol</label>
          <div className="stock-search-control">
            <input id="stock-symbol-input" autoComplete="off" placeholder="NVDA, AAPL, MSFT…" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} aria-describedby={searchError ? 'stock-search-error' : undefined} />
            <button type="submit" disabled={searchSubmitting || searchLoading}>{searchSubmitting ? '…' : 'Search'}</button>
          </div>
          {searchError && <p className="stock-search-error" id="stock-search-error" role="status">{searchError}</p>}
          {suggestions.length > 0 && (
            <ul className="stock-search-suggestions" aria-label="Matching symbols">
              {suggestions.slice(0, 6).map((item) => <li key={`${item.exchange}-${item.symbol}`}><button type="button" onClick={() => selectSuggestion(item)}><strong>{item.symbol}</strong><span>{item.name} · {item.exchange}</span></button></li>)}
            </ul>
          )}
        </form>
      </header>

      {watchlistNotice && <div className="stock-watchlist-notice" role="status">{watchlistNotice}</div>}
      {paperTradeNotice && <div className="stock-watchlist-notice" role="status">{paperTradeNotice}</div>}
      {paperTradeOpen && (
        <PaperTradeDialog
          symbol={symbol}
          companyName={profile?.companyName || quote?.companyName || symbol}
          quote={{ ...quote, timestamp: metadata?.timestamp, provider: metadata?.provider }}
          currency={currency}
          onCancel={() => setPaperTradeOpen(false)}
          onComplete={(transaction, simulation) => setPaperTradeNotice(`Paper order executed: ${transaction.side === 'BUY' ? 'Bought' : 'Sold'} ${transaction.quantity} ${transaction.symbol} at ${formatMoney(transaction.executionPrice, currency)} in ${simulation.name}. No real order was submitted.`)}
          onCreateSimulation={() => onPaperTrade?.(symbol)}
          onOpenPaperTrading={() => onPaperTrade?.(symbol)}
          onStartDraft={() => onPaperTrade?.(symbol)}
        />
      )}
      {visibleSections.map((section) => (
        <StockAnalysisProfileSection key={section} section={section} density={profileConfig?.density}>
          {renderProfileSection(section)}
        </StockAnalysisProfileSection>
      ))}
      {stockData?.errors?.marketStatus && <p className="stock-inline-warning" role="status">{errorText(stockData.errors.marketStatus)} Status is inferred only if the quote metadata supplies it.</p>}
      <footer className="stock-page-disclaimer">MarketPilot analysis and indicator readings are informational and educational only, not financial advice. Provider figures may be delayed or incomplete; demo fixtures are synthetic when explicitly enabled.</footer>
    </div>
  )
}

export default StockAnalysis
