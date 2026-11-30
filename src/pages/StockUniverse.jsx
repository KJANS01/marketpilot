import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_UNIVERSE_COLUMNS,
  PRESETS,
  SCREENER_METRICS,
} from '../analytics/screenerMetrics.js'
import { marketDataService } from '../services/marketData/marketDataService.js'
import './StockUniverse.css'

const STATUS_OPTIONS = ['above', 'below', 'equal', 'positive', 'negative', 'neutral', 'Bullish', 'Bearish', 'Neutral', 'Insufficient data', 'Moderate', 'Elevated', 'Mixed', 'Positive', 'Weak', 'Strong', 'Healthy', 'Caution', 'No high-risk rule triggered']
const SERVER_METRIC = {
  trailingPe: 'trailingPE',
  forwardPe: 'forwardPE',
  revenueGrowth: 'revenueGrowthYoY',
  revenueGrowth3Y: 'revenueCagr3Y',
  revenueGrowth5Y: 'revenueCagr5Y',
  epsGrowth: 'epsGrowthYoY',
  epsGrowth3Y: 'epsCagr3Y',
  epsGrowth5Y: 'epsCagr5Y',
  freeCashFlowGrowth: 'fcfGrowth',
  dividendGrowth5Y: 'dividendGrowth',
  sharesOutstandingGrowth: 'shareCountChange',
  rsi14: 'rsi',
  return1m: 'return1M',
  return3m: 'return3M',
  return6m: 'return6M',
  return1y: 'return1Y',
  epsSurprisePercent: 'epsSurprise',
  revenueSurprisePercent: 'revenueSurprise',
  epsConsecutiveBeats: 'consecutiveEpsBeats',
  macdDirection: 'macdState',
  signal: 'marketPilotSignal',
}
const METRIC_EXPLANATIONS = {
  revenueGrowth: 'Latest reported trailing-twelve-month revenue growth versus the prior-year period.',
  revenueGrowth3Y: 'Finnhub-reported three-year revenue growth rate; may be unavailable.',
  revenueGrowth5Y: 'Finnhub-reported five-year revenue growth rate; may be unavailable.',
  epsGrowth: 'Latest reported trailing-twelve-month EPS growth versus the prior-year period.',
  freeCashFlow: 'Trailing free cash flow when supplied by Finnhub. Missing statement fields remain unavailable.',
  fcfYield: 'Trailing free cash flow divided by market capitalization.',
  earningsYield: 'The reciprocal of trailing P/E when trailing P/E is positive.',
  debtEquity: 'Reported total debt divided by reported total equity. Not reconstructed when missing.',
  priceVsSma200: 'Latest Finnhub quote compared with the locally calculated 200-observation Alpaca moving average.',
  signal: 'Transparent MarketPilot rules require at least two directional technical checks, a directional fundamental measure, and usable volume.',
  valuationStatus: 'Rule: Moderate if forward P/E ≤ 25 or FCF yield ≥ 4%; Elevated if forward P/E > 40 and FCF yield is negative or unavailable; otherwise Mixed.',
  growthStatus: 'Rule: Positive when revenue and EPS growth are both positive; Weak when either is negative; otherwise Mixed.',
  profitabilityStatus: 'Rule: Strong when ROE and operating margin are both ≥ 15%; Weak when either is negative; otherwise Positive.',
  financialHealthStatus: 'Rule: Healthy when debt/equity ≤ 1 and current ratio ≥ 1; Caution when debt/equity > 2 or current ratio < 1; otherwise Mixed.',
  momentumStatus: 'Rule: Positive when MACD is above zero and its signal; Negative when both are below; otherwise Mixed.',
  trendStatus: 'Rule: Bullish when price is above SMA200 and SMA50 is above SMA200; Bearish when both comparisons are below; otherwise Neutral.',
  riskStatus: 'Rule flags debt/equity > 2, trailing P/E > 50, or negative FCF. No flag is not a complete risk assessment.',
}

const numericMetrics = SCREENER_METRICS.filter((item) => item.sortType === 'number')
const metricByKey = new Map(SCREENER_METRICS.map((item) => [item.key, item]))

function formatValue(value, format) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(value) && typeof value === 'number') return 'N/A'
  if (typeof value !== 'number') return value || 'N/A'
  if (format === 'money' || format === 'moneyCompact') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: format === 'moneyCompact' ? 'compact' : 'standard',
      maximumFractionDigits: 2,
    }).format(value)
  }
  if (format === 'percent') return `${(value * 100).toFixed(2)}%`
  if (format === 'ratio') return `${value.toFixed(2)}×`
  if (format === 'multiple') return `${value.toFixed(2)}×`
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
}

function filterLabel(key, condition) {
  const metric = metricByKey.get(key)
  if (!metric) return key
  if (condition.equals !== undefined) return `${metric.label}: ${condition.equals}`
  const unitFactor = metric.format === 'percent' ? 100 : 1
  const suffix = metric.format === 'percent' ? '%' : ''
  const minimum = condition.min !== undefined ? `≥ ${formatValue(condition.min * unitFactor, metric.format === 'percent' ? 'number' : metric.format)}${suffix}` : ''
  const maximum = condition.max !== undefined ? `≤ ${formatValue(condition.max * unitFactor, metric.format === 'percent' ? 'number' : metric.format)}${suffix}` : ''
  return `${metric.label} ${[minimum, maximum].filter(Boolean).join(' · ')}`
}

function buildDraftValue(previous, key, edge, inputValue, format) {
  const next = { ...previous }
  const condition = { ...(next[key] ?? {}) }
  if (inputValue === '') {
    delete condition[edge]
  } else {
    const parsed = Number(inputValue)
    if (!Number.isFinite(parsed)) return previous
    condition[edge] = format === 'percent' ? parsed / 100 : parsed
  }
  if (Object.keys(condition).length === 0) delete next[key]
  else next[key] = condition
  return next
}

function FilterControl({ metric, value, onChange }) {
  if (metric.key === 'exchange' || metric.key === 'securityType') {
    return (
      <label className="universe-filter-control">
        <span>{metric.label}</span>
        <select value={value?.equals ?? ''} onChange={(event) => onChange(metric.key, 'equals', event.target.value)}>
          <option value="">{metric.key === 'exchange' ? 'Any exchange' : 'Any security type'}</option>
          {metric.key === 'exchange' ? <>
            <option value="NASDAQ">NASDAQ</option>
            <option value="NYSE">NYSE</option>
            <option value="NYSE American">NYSE American</option>
            <option value="NYSE ARCA">NYSE Arca</option>
          </> : <>
            <option value="Common Stock">Common Stock</option>
            <option value="ETF">ETF</option>
            <option value="N/A">Not provided</option>
          </>}
        </select>
      </label>
    )
  }
  if (metric.format === 'status') {
    return (
      <label className="universe-filter-control">
        <span title={METRIC_EXPLANATIONS[metric.key] || metric.label}>{metric.label}</span>
        <select value={value?.equals ?? ''} onChange={(event) => onChange(metric.key, 'equals', event.target.value)}>
          <option value="">Any status</option>
          {STATUS_OPTIONS.map((status) => <option value={status} key={status}>{status}</option>)}
        </select>
      </label>
    )
  }
  const inputValue = (edge) => {
    const raw = value?.[edge]
    return raw === undefined ? '' : metric.format === 'percent' ? String(Number((raw * 100).toFixed(4))) : String(raw)
  }
  const inputStep = metric.format === 'percent' ? '0.1' : metric.format?.startsWith('money') ? '1000000' : '0.1'
  return (
    <div className="universe-filter-control">
      <span title={METRIC_EXPLANATIONS[metric.key] || metric.label}>{metric.label}</span>
      <div className="universe-range-inputs">
        <label><span className="sr-only">{metric.label} minimum</span><input type="number" step={inputStep} placeholder="Min" value={inputValue('min')} onChange={(event) => onChange(metric.key, 'min', event.target.value, metric.format)} /></label>
        <label><span className="sr-only">{metric.label} maximum</span><input type="number" step={inputStep} placeholder="Max" value={inputValue('max')} onChange={(event) => onChange(metric.key, 'max', event.target.value, metric.format)} /></label>
      </div>
    </div>
  )
}

function MetricHelp({ metric }) {
  const explanation = METRIC_EXPLANATIONS[metric.key]
  if (!explanation) return null
  return <span className="universe-help" title={explanation} aria-label={`Definition: ${explanation}`}>i</span>
}

function StockUniverse({ onSelectStock, visible = true, watchlist = [], onToggleWatchlist }) {
  const [directory, setDirectory] = useState([])
  const [directoryStatus, setDirectoryStatus] = useState('loading')
  const [directoryError, setDirectoryError] = useState(null)
  const [enriching, setEnriching] = useState(false)
  const [screening, setScreening] = useState(null)
  const [screeningError, setScreeningError] = useState(null)
  const [universeQuery, setUniverseQuery] = useState('')
  const [exchangeFilter, setExchangeFilter] = useState('')
  const [securityTypeFilter, setSecurityTypeFilter] = useState('')
  const [watchlistOnly, setWatchlistOnly] = useState(false)
  const [activeFilters, setActiveFilters] = useState({})
  const [draftFilters, setDraftFilters] = useState({})
  const [preset, setPreset] = useState('')
  const [columns, setColumns] = useState(DEFAULT_UNIVERSE_COLUMNS)
  const [sortKey, setSortKey] = useState('marketCap')
  const [sortDirection, setSortDirection] = useState('desc')
  const [showColumns, setShowColumns] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(10)
  const requestSequence = useRef(0)
  const savedSymbols = useMemo(() => new Set(watchlist.map((item) => item.symbol)), [watchlist])

  useEffect(() => {
    if (!visible || directoryStatus !== 'loading') return undefined
    let active = true
    marketDataService.getStockUniverse().then((result) => {
      if (!active) return
      const entries = Array.isArray(result?.data) ? result.data : []
      setDirectory(entries)
      setDirectoryStatus('ready')
      if (entries.length === 0) return
    }).catch((error) => {
      if (active) {
        setDirectoryError(error)
        setDirectoryStatus('error')
      }
    })
    return () => { active = false }
  }, [visible, directoryStatus])

  const rows = useMemo(() => {
    if (!screening) return []
    const source = screening.exhausted ? screening.results : screening.confirmedMatches
    return (source ?? []).map((record) => ({
      ...record,
      matchStatus: 'MATCH',
      enrichmentStatus: 'Confirmed match',
      stale: false,
      technicalAvailable: true,
      earningsAvailable: true,
    }))
  }, [screening])
  const matches = rows
  const resultCount = screening?.totals.confirmedMatches ?? matches.length
  const pageCount = Math.max(1, Math.ceil(resultCount / pageSize))
  const safePage = Math.min(page, pageCount)
  const displayedRows = screening ? matches : matches.slice((safePage - 1) * pageSize, safePage * pageSize)
  const filterGroups = [...new Set(SCREENER_METRICS.map((metric) => metric.group))]
  const activeFilterTokens = Object.entries(activeFilters)

  function updateDraft(key, edge, inputValue, format) {
    if (edge === 'equals') {
      setDraftFilters((current) => {
        const next = { ...current }
        if (!inputValue) delete next[key]
        else next[key] = { equals: inputValue }
        return next
      })
    } else {
      setDraftFilters((current) => buildDraftValue(current, key, edge, inputValue, format))
    }
  }

  function toServerFilters(filters) {
    return Object.entries(filters).flatMap(([key, condition]) => {
      const metric = SERVER_METRIC[key] ?? key
      if (condition.equals !== undefined) return [{ metric, operator: 'eq', value: condition.equals }]
      const result = []
      if (condition.min !== undefined) result.push({ metric, operator: 'gte', value: condition.min })
      if (condition.max !== undefined) result.push({ metric, operator: 'lte', value: condition.max })
      return result
    })
  }

  function screeningConstraints() {
    return {
      query: universeQuery.trim(),
      exchange: exchangeFilter || undefined,
      securityType: securityTypeFilter || undefined,
      watchlistSymbols: watchlistOnly ? [...savedSymbols] : undefined,
    }
  }

  function convertResponse(response) {
    return {
      ...response,
      results: (response.results ?? []).map((record) => ({
        ...record,
        metrics: record.metrics ?? {},
        status: 'evaluated',
      })),
      confirmedMatches: (response.confirmedMatches ?? []).map((record) => ({
        ...record,
        metrics: record.metrics ?? {},
        status: 'evaluated',
      })),
    }
  }

  async function applyFilters() {
    setPage(1)
    setActiveFilters(draftFilters)
    setPreset('')
    setScreeningError(null)
    setScreening(null)
    setEnriching(true)
    const requestId = ++requestSequence.current
    try {
      const response = await marketDataService.runScreener({
        filters: toServerFilters(draftFilters),
        pageSize,
        mode: 'PROGRESSIVE',
        constraints: screeningConstraints(),
        sort: { metric: SERVER_METRIC[sortKey] ?? sortKey, direction: sortDirection },
      })
      if (requestId === requestSequence.current) {
        setScreening(convertResponse(response))
        setScreeningError(response.error?.message ?? null)
      }
    } catch (error) {
      if (requestId === requestSequence.current) setScreeningError(error.message || 'Screening could not be completed.')
    } finally {
      if (requestId === requestSequence.current) setEnriching(false)
    }
  }

  function applyPreset(name) {
    const next = PRESETS[name] ?? {}
    setDraftFilters(next)
    setPreset(name)
  }

  async function continueScreening() {
    if (!screening?.sessionId || screening.exhausted || enriching) return
    setEnriching(true)
    setScreeningError(null)
    const requestId = ++requestSequence.current
    try {
      const response = screening.error
        ? await marketDataService.resumeScreener(screening.sessionId)
        : await marketDataService.advanceScreener(screening.sessionId)
      if (requestId === requestSequence.current) {
        setScreening(convertResponse(response))
        setScreeningError(response.error?.message ?? null)
      }
    } catch (error) {
      if (requestId === requestSequence.current) setScreeningError(error.message || 'Screening could not be continued.')
    } finally {
      if (requestId === requestSequence.current) setEnriching(false)
    }
  }

  async function cancelScreening() {
    if (!screening?.sessionId || screening.exhausted || screening.cancelled) return
    setEnriching(true)
    const requestId = ++requestSequence.current
    try {
      const response = await marketDataService.cancelScreener(screening.sessionId)
      if (requestId === requestSequence.current) setScreening(convertResponse(response))
    } catch (error) {
      if (requestId === requestSequence.current) setScreeningError(error.message || 'Screening could not be cancelled.')
    } finally {
      if (requestId === requestSequence.current) setEnriching(false)
    }
  }

  async function changePage(nextPage) {
    if (!screening?.sessionId || !screening.exhausted || nextPage < 1 || nextPage > pageCount) return
    const requestId = ++requestSequence.current
    try {
      const response = await marketDataService.getScreenerPage(screening.sessionId, nextPage)
      if (requestId === requestSequence.current && screening?.sessionId === response.sessionId) {
        setPage(nextPage)
        setScreening(convertResponse(response))
      }
    } catch (error) {
      setScreeningError(error.message || 'The requested result page could not be loaded.')
    }
  }

  function removeFilter(key) {
    setPage(1)
    setScreening(null)
    setScreeningError(null)
    setActiveFilters((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    setDraftFilters((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    setPreset('')
  }

  function clearAll() {
    setPage(1)
    setActiveFilters({})
    setDraftFilters({})
    setPreset('')
    setScreening(null)
    setScreeningError(null)
  }

  function changeSort(nextKey) {
    setPage(1)
    if (sortKey === nextKey) setSortDirection((current) => current === 'asc' ? 'desc' : 'asc')
    else {
      setSortKey(nextKey)
      setSortDirection('desc')
    }
  }

  const activeFilterColumnKeys = Object.keys(activeFilters)
  const effectiveColumns = [...new Set([...columns, ...activeFilterColumnKeys])]
  const visibleColumns = effectiveColumns.map((key) => ({
    key,
    ...(metricByKey.get(key) ?? {
      key,
      label: key === 'companyName' ? 'Company' : 'Ticker',
      format: key === 'symbol' || key === 'companyName' ? 'text' : 'number',
    }),
  }))

  return (
    <section className="stock-universe" hidden={!visible} aria-labelledby="universe-title">
      <header className="universe-page-header">
        <div>
          <nav className="universe-breadcrumb" aria-label="Breadcrumb"><span>MarketPilot</span><span aria-hidden="true">/</span><strong>Stock Universe</strong></nav>
          <p className="universe-eyebrow">US EQUITIES RESEARCH</p>
          <h1 id="universe-title">Stock Universe</h1>
          <p className="universe-subtitle">Search the US common-stock directory, apply transparent fundamental and technical screens, and open a company for deeper research.</p>
        </div>
        <span className="universe-status-pill"><i /> {directoryStatus === 'ready' ? `${directory.length.toLocaleString()} symbols in directory` : directoryStatus === 'error' ? 'Directory unavailable' : 'Loading symbol directory'}</span>
      </header>

      <section className="universe-discovery-card" aria-label="Universe search and screen presets">
        <div className="universe-search-row">
          <label className="universe-search-field">
            <span>Search company or ticker</span>
            <input value={universeQuery} onChange={(event) => setUniverseQuery(event.target.value)} placeholder="Company name or symbol" />
          </label>
          <label className="universe-search-field universe-exchange-select">
            <span>Exchange</span>
            <select value={exchangeFilter} onChange={(event) => setExchangeFilter(event.target.value)}>
              <option value="">All US exchanges</option>
              <option value="NASDAQ">NASDAQ</option>
              <option value="NYSE">NYSE</option>
              <option value="NYSE American">NYSE American</option>
              <option value="NYSE ARCA">NYSE Arca</option>
            </select>
          </label>
          <label className="universe-search-field">
            <span>Security type</span>
            <select value={securityTypeFilter} onChange={(event) => setSecurityTypeFilter(event.target.value)}>
              <option value="">All types</option>
              <option value="Common Stock">Common Stock</option>
              <option value="ETF">ETF</option>
              <option value="N/A">Not provided</option>
            </select>
          </label>
          <label className="universe-watchlist-only"><input type="checkbox" checked={watchlistOnly} onChange={(event) => setWatchlistOnly(event.target.checked)} />Watchlist only</label>
          <label className="universe-search-field">
            <span>Screening preset</span>
            <select value={preset} onChange={(event) => event.target.value && applyPreset(event.target.value)}>
              <option value="">Choose a starting screen</option>
              {Object.keys(PRESETS).map((name) => <option value={name} key={name}>{name}</option>)}
            </select>
          </label>
        </div>
        {preset && <p className="universe-preset-note">{preset} is a research starting point, not a recommendation. All preset conditions can be edited below.</p>}
      </section>

      <details className="universe-filter-bar" open>
        <summary><span>Filters</span><span>{Object.keys(draftFilters).length ? `${Object.keys(draftFilters).length} draft conditions` : 'Add numeric ranges and category conditions'}</span></summary>
        <div className="universe-filter-groups">
          {filterGroups.map((group) => {
            const metrics = SCREENER_METRICS.filter((metric) => metric.group === group && (metric.sortType === 'number' || metric.format === 'status' || metric.key === 'exchange' || metric.key === 'securityType'))
            if (!metrics.length) return null
            return (
              <details className="universe-filter-group" key={group}>
                <summary>{group}<span>{metrics.length} filters</span></summary>
                <div className="universe-filter-grid">
                  {metrics.map((metric) => <FilterControl key={metric.key} metric={metric} value={draftFilters[metric.key]} onChange={updateDraft} />)}
                </div>
              </details>
            )
          })}
        </div>
        <div className="universe-filter-actions">
          <button type="button" className="universe-button primary" onClick={applyFilters} disabled={enriching || directoryStatus !== 'ready'}>Apply Filters</button>
          <button type="button" className="universe-button" onClick={clearAll}>Clear all</button>
          <button type="button" className="universe-button" onClick={() => window.alert('Saved screens will be available in a future release.')}>Save screen</button>
        </div>
      </details>

      <div className="universe-active-filters" aria-live="polite">
        <strong>Active filters</strong>
        {activeFilterTokens.length
          ? activeFilterTokens.map(([key, condition]) => <button type="button" className="universe-filter-token" key={key} onClick={() => removeFilter(key)} aria-label={`Remove ${metricByKey.get(key)?.label ?? key} filter`}>{filterLabel(key, condition)} <span aria-hidden="true">×</span></button>)
          : <span className="universe-no-filters">No active conditions</span>}
      </div>

      {directoryError && <p className="universe-error" role="status">{directoryError.message || 'Market data could not be loaded.'}</p>}
      {screeningError && <p className="universe-error" role="alert">{screeningError}</p>}
      <section className="universe-results-card">
        <header className="universe-results-header">
          <div>
            <h2>Screen results</h2>
            <p>{screening
              ? `${screening.totals.confirmedMatches.toLocaleString()} confirmed match${screening.totals.confirmedMatches === 1 ? '' : 'es'} · Evaluated ${screening.progress.candidatesEvaluated.toLocaleString()} / ${screening.progress.candidateTotal.toLocaleString()} · Data unavailable ${screening.totals.dataUnavailable.toLocaleString()} · Errors ${screening.totals.errors.toLocaleString()} · Remaining ${screening.progress.remaining.toLocaleString()}${screening.exhausted ? ` · Page ${safePage} of ${pageCount}` : ''}`
              : `${directory.length.toLocaleString()} symbols available · Apply Filters to run a screen`}</p>
          </div>
          <div className="universe-results-tools">
            <label className="universe-sort-control"><span>Sort by</span><select value={sortKey} onChange={(event) => { setSortKey(event.target.value); setSortDirection('desc') }}>
              <option value="companyName">Company</option>
              <option value="symbol">Ticker</option>
              {numericMetrics.map((metric) => <option value={metric.key} key={metric.key}>{metric.label}</option>)}
            </select></label>
            <button type="button" className="universe-button" onClick={() => setShowColumns((current) => !current)} aria-expanded={showColumns}>Columns</button>
          </div>
        </header>
        {screening && <p className="universe-coverage-note">Sort changes are applied when you run the screen again with Apply Filters.</p>}
        {showColumns && (
          <fieldset className="universe-column-picker">
            <legend>Choose visible columns</legend>
            {['companyName', 'symbol', ...SCREENER_METRICS.map((metric) => metric.key)].map((key) => {
              const label = metricByKey.get(key)?.label ?? (key === 'companyName' ? 'Company' : 'Ticker')
              return <label key={key}><input type="checkbox" checked={columns.includes(key)} onChange={(event) => setColumns((current) => event.target.checked ? [...current, key] : current.filter((entry) => entry !== key))} />{label}</label>
            })}
          </fieldset>
        )}
        {enriching && <div className="universe-progress" role="status"><span>Screening candidates with shared provider data…</span></div>}
        <div className="universe-table-wrap">
          <table className="universe-table">
            <thead><tr>
              <th scope="col">Evaluation</th>
              <th scope="col">Watchlist</th>
              {visibleColumns.map((column) => <th scope="col" key={column.key}>
                <button type="button" onClick={() => changeSort(column.key)}>{column.label}{sortKey === column.key && <span aria-label={sortDirection === 'asc' ? 'ascending' : 'descending'}>{sortDirection === 'asc' ? ' ↑' : ' ↓'}</span>}<MetricHelp metric={column} /></button>
              </th>)}
              <th scope="col">Research</th>
            </tr></thead>
            <tbody>
              {directoryStatus === 'loading' && <tr><td colSpan={visibleColumns.length + 3} className="universe-table-message">Loading the cached US symbol directory…</td></tr>}
              {directoryStatus === 'error' && <tr><td colSpan={visibleColumns.length + 3} className="universe-table-message">The symbol directory could not be loaded.</td></tr>}
              {displayedRows.map((row) => (
                <tr key={row.symbol}>
                  <td><span className={`universe-evaluation ${row.matchStatus.toLowerCase().replaceAll(' ', '-')}`}>{row.matchStatus}</span><small className="universe-stale-label">{row.enrichmentStatus}</small>{row.stale && <small className="universe-stale-label">Stale data</small>}</td>
                  <td><button type="button" className={`universe-star${savedSymbols.has(row.symbol) ? ' saved' : ''}`} aria-label={`${savedSymbols.has(row.symbol) ? 'Remove' : 'Add'} ${row.companyName} ${savedSymbols.has(row.symbol) ? 'from' : 'to'} watchlist`} aria-pressed={savedSymbols.has(row.symbol)} onClick={() => onToggleWatchlist?.({ symbol: row.symbol, companyName: row.companyName, exchange: row.exchange })}>{savedSymbols.has(row.symbol) ? '★' : '☆'}</button></td>
                  {visibleColumns.map((column) => {
                    if (column.key === 'companyName') return <td key={column.key}><strong>{row.companyName}</strong></td>
                    if (column.key === 'symbol') return <td key={column.key}><span className="universe-symbol">{row.symbol}</span></td>
                    const value = row.metrics[column.key]
                    return <td key={column.key}>
                      {['signal', 'valuationStatus', 'growthStatus', 'profitabilityStatus', 'financialHealthStatus', 'momentumStatus', 'trendStatus', 'riskStatus'].includes(column.key)
                        ? <span className={`universe-object-status ${String(value ?? '').toLowerCase().replaceAll(' ', '-')}`}>{value || 'N/A'}</span>
                        : formatValue(value, column.format)}
                    </td>
                  })}
                  <td><button type="button" className="universe-row-action" onClick={() => onSelectStock(row.symbol)}>Open analysis</button></td>
                </tr>
              ))}
              {displayedRows.length === 0 && directoryStatus === 'ready' && <tr><td colSpan={visibleColumns.length + 3} className="universe-table-message">{screening?.exhausted ? 'No candidates match all active conditions.' : screening ? 'No confirmed matches in this pass yet.' : 'Press Apply Filters to evaluate candidates. Directory entries are not shown as screening results.'}</td></tr>}
            </tbody>
          </table>
        </div>
        {screening && !screening.exhausted && !screening.cancelled && <div className="universe-load-footer">
          <span>Only confirmed matches appear here. Missing active-filter metrics are excluded from Matches.</span>
          <button type="button" className="universe-button primary" disabled={enriching} onClick={continueScreening}>{enriching ? 'Screening…' : screening.error ? 'Resume screening' : 'Continue screening'}</button>
          <button type="button" className="universe-button" onClick={cancelScreening}>Cancel screening</button>
        </div>}
        {screening?.exhausted && resultCount > pageSize && (
          <nav className="universe-pagination" aria-label="Screen result pages">
            <button type="button" className="universe-button" disabled={safePage <= 1} onClick={() => changePage(safePage - 1)}>Previous</button>
            <span>Page {safePage} of {pageCount}</span>
            <button type="button" className="universe-button" disabled={safePage >= pageCount} onClick={() => changePage(safePage + 1)}>Next</button>
          </nav>
        )}
        {!screening && <footer className="universe-load-footer"><span>Directory browsing does not request provider enrichment. Apply filters to start a screening session.</span></footer>}
      </section>
      <footer className="universe-disclaimer">Screens are research tools, not investment recommendations. Metric definitions and provider coverage vary; N/A means unavailable and is never treated as zero.</footer>
    </section>
  )
}

export default StockUniverse
