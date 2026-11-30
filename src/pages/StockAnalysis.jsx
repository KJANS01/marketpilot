import { useEffect, useMemo, useState } from 'react'
import { analyzeMarket, buildTechnicalReadings } from '../analytics/marketAnalysis.js'
import { calculateTechnicalIndicators } from '../analytics/technicalIndicators.js'
import { MarketDataError, marketDataService } from '../services/marketData/marketDataService.js'
import './StockAnalysis.css'

const RANGES = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y']
const EMPTY_ARRAY = []

const FUNDAMENTAL_FIELDS = [
  { label: 'Market cap', key: 'marketCap', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Trailing P/E', key: 'trailingPe', format: formatRatio },
  { label: 'Forward P/E', key: 'forwardPe', format: formatRatio },
  { label: 'EPS', key: 'eps', format: (value, currency) => formatMoney(value, currency) },
  { label: 'Revenue', key: 'revenue', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Revenue growth', key: 'revenueGrowth', format: formatPercent },
  { label: 'Net income', key: 'netIncome', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Earnings growth', key: 'earningsGrowth', format: formatPercent },
  { label: 'Free cash flow', key: 'freeCashFlow', format: (value, currency) => formatMoney(value, currency, true) },
  { label: 'Dividend yield', key: 'dividendYield', format: formatPercent },
  { label: '52-week high', key: 'week52High', format: (value, currency) => formatMoney(value, currency) },
  { label: '52-week low', key: 'week52Low', format: (value, currency) => formatMoney(value, currency) },
]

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

function getSettlement(result) {
  return result.status === 'fulfilled' ? result.value : null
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

function PriceChart({ candles, range, onRangeChange, loading, error, currency, stale }) {
  const chart = useMemo(() => {
    if (!Array.isArray(candles) || candles.length === 0) return null
    const closes = candles    .map((candle) => candle?.close).filter(Number.isFinite)
    if (closes.length === 0) return null
    const low = Math.min(...closes)
    const high = Math.max(...closes)
    const spread = high - low || Math.max(high * 0.02, 1)
    const segments = []
    let segment = []
    candles.forEach((candle, index) => {
      if (!Number.isFinite(candle?.close)) {
        if (segment.length) segments.push(segment)
        segment = []
        return
      }
      const x = (index / Math.max(1, candles.length - 1)) * 1000
      const y = 235 - ((candle.close - low) / spread) * 210
      segment.push(`${x.toFixed(2)},${y.toFixed(2)}`)
    })
    if (segment.length) segments.push(segment)
    return {
      lines: segments.map((points) => `M${points[0]}${points.length > 1 ? ` L${points.slice(1).join(' L')}` : ''}`),
      areas: segments.filter((points) => points.length > 1).map((points) => `M${points[0]} L${points.slice(1).join(' L')} L${points.at(-1).split(',')[0]},250 L${points[0].split(',')[0]},250 Z`),
      last: closes.at(-1),
      first: closes[0],
      high,
      low,
    }
  }, [candles])

  return (
    <section className="stock-card stock-chart-card">
      <div className="stock-card-title">
        <div><h2>Historical price</h2><p className="stock-muted">OHLCV close prices · {range} range</p></div>
        <span className="stock-chart-latest">{chart ? formatMoney(chart.last, currency) : 'N/A'}</span>
      </div>
      {loading ? (
        <div className="stock-chart-state" role="status">Loading historical candles…</div>
      ) : error ? (
        <div className="stock-chart-state stock-chart-error" role="status">{errorText(error)}</div>
      ) : !chart ? (
        <div className="stock-chart-state" role="status">No historical data is available for this range.</div>
      ) : (
        <>
          {stale && <p className="stock-inline-warning" role="status">Showing cached historical data; the latest refresh failed.</p>}
          <div className="stock-price-chart">
            <div className="stock-chart-y-axis"><span>{formatMoney(chart.high, currency)}</span><span>{formatMoney((chart.high + chart.low) / 2, currency)}</span><span>{formatMoney(chart.low, currency)}</span></div>
            <svg viewBox="0 0 1000 260" preserveAspectRatio="none" role="img" aria-label={`Price plot with ${candles.length} points`}>
              <defs><linearGradient id="historicalPriceFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#2676e5" stopOpacity=".17" /><stop offset="100%" stopColor="#2676e5" stopOpacity="0" /></linearGradient></defs>
              {chart.areas.map((area, index) => <path className="stock-chart-area" d={area} key={`area-${index}`} />)}
              <path className="stock-chart-grid" d="M0 20H1000 M0 127H1000 M0 235H1000" />
              {chart.lines.map((line, index) => <path className="stock-chart-line" d={line} key={`line-${index}`} />)}
            </svg>
          </div>
          <div className="stock-chart-x-axis"><span>{formatChartDate(candles[0]?.timestamp, range)}</span><span>{formatChartDate(candles.at(-1)?.timestamp, range)}</span></div>
        </>
      )}
      <div className="stock-chart-ranges" aria-label="Historical price range">
        {RANGES.map((item) => <button type="button" key={item} className={range === item ? 'selected' : ''} aria-pressed={range === item} onClick={() => onRangeChange(item)}>{item}</button>)}
      </div>
    </section>
  )
}

function FundamentalGrid({ fundamentals, profile, currency, error }) {
  return (
    <section className="stock-section">
      <SectionHeading title="Key fundamentals" note="Provider values are optional; missing figures display as N/A." />
      {error && <p className="stock-inline-warning" role="status">{errorText(error)} Fundamental metrics may be incomplete.</p>}
      {!fundamentals && !error && <p className="stock-inline-warning" role="status">Fundamental data is unavailable.</p>}
      <div className="stock-fundamentals-grid">
        {FUNDAMENTAL_FIELDS.map((field) => {
          const value = field.key === 'marketCap' && fundamentals?.marketCap == null
            ? profile?.marketCap
            : fundamentals?.[field.key]
          return (
            <article className="stock-metric-card" key={field.key}>
              <span>{field.label}</span>
              <strong>{field.format(value, currency)}</strong>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function TechnicalGrid({ readings, indicators, error, currency }) {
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
      <SectionHeading title="Technical analysis" note="Calculated locally from available historical candles; explanations are educational." />
      {error && <p className="stock-inline-warning" role="status">{errorText(error)} Indicator values that need candles show as N/A.</p>}
      <div className="stock-technicals-grid">
        {readings.map((item) => (
          <article className="stock-technical-card" key={item.label}>
            <div className="stock-technical-top"><span>{item.label}</span><span className={`stock-indicator-state ${item.state}`}>{item.state}</span></div>
            <strong>{displayValues[item.label] ?? 'N/A'}</strong>
            <details><summary>What does this mean?</summary><p>{explanations[item.label]}</p></details>
          </article>
        ))}
      </div>
      <p className="stock-volume-caption">Latest candle volume: {formatVolume(indicators?.currentVolume)} shares.</p>
    </section>
  )
}

function AnalysisPanel({ analysis }) {
  const sections = [
    { title: 'Bullish factors', key: 'bullishFactors', tone: 'bullish' },
    { title: 'Bearish factors', key: 'bearishFactors', tone: 'bearish' },
    { title: 'Risks', key: 'risks', tone: 'risk' },
    { title: 'Things to watch', key: 'thingsToWatch', tone: 'watch' },
  ]
  return (
    <section className="stock-section">
      <SectionHeading title="MarketPilot analysis" note="Transparent rules applied to available data; no prediction." />
      <div className="stock-signal-banner">
        <div className={`stock-signal-value ${(analysis.signal || 'unavailable').toLowerCase().replaceAll(' ', '-')}`}>
          <span>Overall signal</span><strong>{analysis.signal || 'Unavailable'}</strong>
        </div>
        <p>This signal summarizes available rules; it is not a forecast or recommendation.</p>
        <details className="stock-why-signal">
          <summary>Why this signal?</summary>
          <p>{analysis.explanation}</p>
          {analysis.influencingFactors?.length > 0
            ? <ul>{analysis.influencingFactors.map((factor) => <li key={factor.title}>{factor.title} ({factor.score > 0 ? '+1' : '−1'})</li>)}</ul>
            : <p>No directional factors were available to score.</p>}
        </details>
      </div>
      <div className="stock-analysis-grid">
        {sections.map((section) => (
          <article className={`stock-analysis-card ${section.tone}`} key={section.key}>
            <h3>{section.title}</h3>
            {analysis[section.key].length ? (
              <ul>{analysis[section.key].map((factor) => <li key={factor.title || factor}>{factor.title ? <><strong>{factor.title}</strong><span>{factor.detail}</span></> : factor}</li>)}</ul>
            ) : <p className="stock-empty-copy">No factors are available from the current data.</p>}
          </article>
        ))}
      </div>
    </section>
  )
}

function CompanyAndEarnings({ profile, earnings, profileError, earningsError, currency }) {
  return (
    <section className="stock-company-grid">
      <article className="stock-card stock-company-card">
        <SectionHeading title="Company profile" />
        {profile ? (
          <>
            <p className="stock-profile-description">{profile.description || 'Company description is not available.'}</p>
            <dl className="stock-company-facts">
              <div><dt>Industry</dt><dd>{profile.industry || 'N/A'}</dd></div>
              <div><dt>Sector</dt><dd>{profile.sector || 'N/A'}</dd></div>
              <div><dt>Market capitalization</dt><dd>{formatMoney(profile.marketCap, currency, true)}</dd></div>
              <div><dt>Exchange</dt><dd>{profile.exchange || 'N/A'}</dd></div>
            </dl>
          </>
        ) : <p className="stock-inline-warning">{profileError ? errorText(profileError) : 'Company profile is unavailable.'}</p>}
      </article>
      <article className="stock-card stock-earnings-card">
        <SectionHeading title="Recent earnings" note="Missing provider fields display as N/A." />
        {earnings ? (
          <>
            <div className="stock-earnings-heading"><strong>{earnings.latestQuarter || 'Latest quarter: N/A'}</strong><span>{earnings.reportDate || 'Report date: N/A'}</span></div>
            <dl className="stock-earnings-facts">
              <div><dt>Reported EPS · actual / estimate</dt><dd>{formatMoney(earnings.epsActual, currency)} / {formatMoney(earnings.epsEstimate, currency)}</dd></div>
              <div><dt>EPS surprise</dt><dd>{formatMoney(earnings.epsSurprise, currency)}</dd></div>
              <div><dt>Revenue actual</dt><dd>{formatMoney(earnings.revenueActual, currency, true)}</dd></div>
              <div><dt>Revenue estimate</dt><dd>{formatMoney(earnings.revenueEstimate, currency, true)}</dd></div>
              <div><dt>Next earnings date</dt><dd>{earnings.nextEarningsDate || 'N/A'}</dd></div>
            </dl>
          </>
        ) : <p className="stock-inline-warning">{earningsError ? errorText(earningsError) : 'Earnings information is unavailable.'}</p>}
      </article>
    </section>
  )
}

function NewsSection({ news, metadata, error }) {
  const isDemo = metadata?.provider === 'mock'
  return (
    <section className="stock-section">
      <SectionHeading title="Recent news" note={isDemo ? 'DEMO NEWS' : 'Finnhub company news'} />
      {error && <p className="stock-inline-warning" role="status">{errorText(error)}</p>}
      {metadata?.stale && <p className="stock-inline-warning" role="status">Showing cached news; the latest refresh failed.</p>}
      {news?.length ? (
        <div className="stock-news-grid">
          {news.map((item) => (
            <article className="stock-card stock-news-card" key={`${item.source}-${item.headline}`}>
              <span>{item.source || 'Source unavailable'}</span>
              <h3>{item.headline}</h3>
              <p>{item.summary || 'Summary unavailable.'}</p>
              <time>{formatTimestamp(item.publishedAt)}</time>
            </article>
          ))}
        </div>
      ) : (
        <div className="stock-news-empty">{isDemo ? 'DEMO NEWS · No live headlines are included in the mock provider.' : 'No news items are available from the configured provider.'}</div>
      )}
    </section>
  )
}

function StockAnalysis({ watchlist, onToggleWatchlist }) {
  const [symbol, setSymbol] = useState('NVDA')
  const [searchValue, setSearchValue] = useState('')
  const [searchResult, setSearchResult] = useState(null)
  const [searchSubmitting, setSearchSubmitting] = useState(false)
  const [range, setRange] = useState('1M')
  const [retryCount, setRetryCount] = useState(0)
  const [stockResult, setStockResult] = useState(null)
  const [historyResult, setHistoryResult] = useState(null)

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
    let active = true
    const requests = [
      marketDataService.getQuote(symbol),
      marketDataService.getCompanyProfile(symbol),
      marketDataService.getFundamentals(symbol),
      marketDataService.getEarnings(symbol),
      marketDataService.getNews(symbol),
      marketDataService.getMarketStatus(),
    ]

    Promise.allSettled(requests).then((results) => {
      if (!active) return
      const [quoteResult, profileResult, fundamentalsResult, earningsResult, newsResult, marketResult] = results
      const quoteErrorResult = getFailure(quoteResult)
      if (quoteErrorResult) {
        setStockResult({ key: `${symbol}:${retryCount}`, error: quoteErrorResult })
        return
      }

      setStockResult({ key: `${symbol}:${retryCount}`, data: {
        quote: getSettlement(quoteResult),
        profile: getSettlement(profileResult),
        fundamentals: getSettlement(fundamentalsResult),
        earnings: getSettlement(earningsResult),
        news: getSettlement(newsResult),
        marketStatus: getSettlement(marketResult),
        errors: {
          profile: getFailure(profileResult),
          fundamentals: getFailure(fundamentalsResult),
          earnings: getFailure(earningsResult),
          news: getFailure(newsResult),
          marketStatus: getFailure(marketResult),
        },
      } })
    })

    return () => { active = false }
  }, [symbol, retryCount])

  useEffect(() => {
    let active = true
    Promise.allSettled([
      marketDataService.getHistoricalPrices(symbol, range),
      marketDataService.getHistoricalPrices(symbol, '1Y'),
    ]).then(([chartResult, indicatorResult]) => {
      if (!active) return
      setHistoryResult({
        key: `${symbol}:${range}:${retryCount}`,
        chartError: getFailure(chartResult),
        candles: chartResult.status === 'fulfilled' && Array.isArray(chartResult.value?.data) ? chartResult.value.data : [],
        chartStale: chartResult.status === 'fulfilled' && chartResult.value?.metadata?.stale === true,
        indicatorError: getFailure(indicatorResult),
        indicatorCandles: indicatorResult.status === 'fulfilled' && Array.isArray(indicatorResult.value?.data) ? indicatorResult.value.data : [],
      })
    })

    return () => { active = false }
  }, [symbol, range, retryCount])

  const activeStockResult = stockResult?.key === `${symbol}:${retryCount}` ? stockResult : null
  const stockData = activeStockResult?.data
  const quoteError = activeStockResult?.error
  const loading = !activeStockResult
  const historyKey = `${symbol}:${range}:${retryCount}`
  const activeHistoryResult = historyResult?.key === historyKey ? historyResult : null
  const candles = activeHistoryResult?.candles ?? EMPTY_ARRAY
  const chartError = activeHistoryResult?.chartError
  const chartLoading = !activeHistoryResult
  const indicatorCandles = activeHistoryResult?.indicatorCandles ?? EMPTY_ARRAY
  const indicatorError = activeHistoryResult?.indicatorError
  const chartStale = activeHistoryResult?.chartStale === true
  const activeSearchResult = searchResult?.query === searchValue.trim() ? searchResult : null
  const suggestions = activeSearchResult?.items ?? []
  const searchError = activeSearchResult?.error
  const searchLoading = Boolean(searchValue.trim() && !activeSearchResult)
  const quote = stockData?.quote?.data ?? null
  const profile = stockData?.profile?.data ?? null
  const fundamentals = stockData?.fundamentals?.data ?? null
  const earnings = stockData?.earnings?.data ?? null
  const news = Array.isArray(stockData?.news?.data)
    ? stockData.news.data.filter((item) => typeof item?.headline === 'string')
    : []
  const quoteMetadata = stockData?.quote?.metadata
  const currency = quoteMetadata?.currency || 'USD'
  const metadata = quoteMetadata
  const marketStatus = stockData?.marketStatus?.data?.status || metadata?.marketStatus || 'unknown'
  const indicators = useMemo(() => calculateTechnicalIndicators(indicatorCandles), [indicatorCandles])
  const technicalReadings = useMemo(() => buildTechnicalReadings(quote, indicators), [quote, indicators])
  const analysis = useMemo(() => analyzeMarket({ quote, fundamentals, indicators }), [quote, fundamentals, indicators])
  const isInWatchlist = watchlist.includes(symbol)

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
      setSymbol(selected.symbol)
      setSearchValue('')
      setSearchResult(null)
    } catch (error) {
      setSearchResult({ query, items: [], error })
    } finally {
      setSearchSubmitting(false)
    }
  }

  function selectSuggestion(item) {
    setSymbol(item.symbol)
    setSearchValue('')
    setSearchResult(null)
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
    stockData?.news,
    stockData?.marketStatus,
  ].filter((result) => result?.metadata?.stale).length

  return (
    <div className="stock-analysis">
      <div className="stock-demo-banner"><span className={`stock-data-badge ${badge.className}`}>{badge.label}</span><span>{metadata?.provider === 'mock' ? 'Illustrative sample values only — not live prices or current financial information.' : staleSections ? `${staleSections} data request(s) are using cached values because refresh failed.` : 'Finnhub data is shown with provider timestamps; quote timing is not established by this feed.'}</span></div>
      <header className="stock-analysis-intro">
        <div><p className="eyebrow">RESEARCH WORKSPACE</p><h1>Stock Analysis</h1><p className="heading-subtitle">A closer look at company fundamentals, price history and market context.</p></div>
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

      <section className="stock-quote-card">
        <div className="stock-identity">
          <div className="stock-company-mark">{(profile?.companyName || quote?.companyName || symbol).slice(0, 1)}</div>
          <div><h2>{profile?.companyName || quote?.companyName || symbol}</h2><p>{quote?.symbol || symbol}<span>·</span>{profile?.exchange || quote?.exchange || metadata?.exchange || 'N/A'}<span>·</span>{profile?.sector || 'Sector N/A'}<span>·</span>{currency}</p></div>
        </div>
        <div className="stock-quote-price">
          <span className="stock-quote-label">Last price</span>
          <strong>{formatMoney(quote?.price, currency)}</strong>
          <span className={`stock-daily-change ${quote?.change >= 0 ? 'positive' : 'negative'}`}>{Number.isFinite(quote?.change) ? `${quote.change >= 0 ? '+' : '−'}${formatMoney(Math.abs(quote.change), currency)} (${Number.isFinite(quote.changePercent) ? `${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%` : 'percentage N/A'})` : 'Daily change N/A'}</span>
        </div>
        <div className="stock-quote-actions">
          <span className="stock-market-status"><i className={marketStatus === 'open' ? 'open' : ''} />{marketStatusLabel}</span>
          <span className="stock-timestamp">{formatTimestamp(metadata?.timestamp)}</span>
          <button type="button" className={`stock-watchlist-button${isInWatchlist ? ' added' : ''}`} onClick={() => onToggleWatchlist(symbol)}>{isInWatchlist ? '✓ In Watchlist' : '+ Add to Watchlist'}</button>
        </div>
      </section>

      <PriceChart candles={candles} range={range} onRangeChange={setRange} loading={chartLoading} error={chartError} currency={currency} stale={chartStale} />

      <FundamentalGrid fundamentals={fundamentals} profile={profile} currency={currency} error={stockData?.errors?.fundamentals} />
      <TechnicalGrid readings={technicalReadings} indicators={indicators} error={indicatorError} currency={currency} />
      <AnalysisPanel analysis={analysis} />
      <CompanyAndEarnings profile={profile} earnings={earnings} profileError={stockData?.errors?.profile} earningsError={stockData?.errors?.earnings} currency={currency} />
      <NewsSection news={news} metadata={stockData?.news?.metadata || metadata} error={stockData?.errors?.news} />
      {stockData?.errors?.marketStatus && <p className="stock-inline-warning" role="status">{errorText(stockData.errors.marketStatus)} Status is inferred only if the quote metadata supplies it.</p>}
      <footer className="stock-page-disclaimer">MarketPilot analysis and indicator readings are informational and educational only, not financial advice. Provider figures may be delayed or incomplete; demo fixtures are synthetic when explicitly enabled.</footer>
    </div>
  )
}

export default StockAnalysis
