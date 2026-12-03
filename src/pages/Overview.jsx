import { useEffect, useMemo, useState } from 'react'
import { calculateCoverageSummary, buildThingsToWatch, getRelevantNews, getUpcomingEarnings, loadOverviewData, sortWatchlistMovers, uniqueTrackedSymbols } from './overviewData.js'
import { getOverviewConfig, getOverviewWidgets } from './overviewRegistry.js'
import { getOverviewResearchSnapshots, subscribeOverviewResearch } from './overviewResearchStore.js'
import { marketDataService } from '../services/marketData/marketDataService.js'
import { paperTradingService } from '../services/paperTradingService.js'
import { t } from '../i18n.js'
import './Overview.css'

const DATA_SYMBOL_LIMIT = 10
const PAPER_QUOTE_LIMIT = 10
const DIMENSION_LABELS = {
  valuation: 'Valuation',
  growth: 'Growth',
  profitability: 'Profitability',
  financialHealth: 'Financial Health',
  cashFlow: 'Cash Flow',
  technical: 'Technical Trend',
}
const COVERAGE_LABELS = {
  companyName: 'Company name',
  exchange: 'Exchange',
  country: 'Country',
  currency: 'Currency',
  industry: 'Industry',
  sector: 'Sector',
  description: 'Company description',
  ipoDate: 'IPO date',
  currentPrice: 'Current price',
  marketCap: 'Market cap',
  week52High: '52-week high',
  week52Low: '52-week low',
  trailingPE: 'Trailing P/E',
  forwardPE: 'Forward P/E',
  peg: 'PEG',
  epsGrowth: 'EPS growth YoY',
  epsCagr: 'EPS 3-year CAGR',
  revenueAnnual: 'Annual revenue',
  annualEPS: 'Annual EPS',
  earningsActual: 'Reported earnings',
  earningsEstimate: 'Earnings estimate',
  recommendationTrend: 'Recommendation trend',
  priceTarget: 'Price target',
  annualEPSEstimates: 'Annual EPS estimates',
  annualRevenueEstimates: 'Annual revenue estimates',
  splitHistory: 'Stock split history',
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function formatCurrency(value, currency = 'USD', locale = 'en') {
  if (!isFiniteNumber(value) || !/^[A-Z]{3}$/.test(String(currency))) return null
  try {
    return new Intl.NumberFormat(locale === 'nl' ? 'nl-NL' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(value)
  } catch {
    return null
  }
}

function formatPercent(value, locale = 'en') {
  if (!isFiniteNumber(value)) return null
  return new Intl.NumberFormat(locale === 'nl' ? 'nl-NL' : 'en-US', {
    style: 'percent',
    signDisplay: 'always',
    maximumFractionDigits: 2,
  }).format(value)
}

function greetingKey(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'overview.greeting.morning'
  if (hour < 18) return 'overview.greeting.afternoon'
  return 'overview.greeting.evening'
}

function translate(key, values = {}) {
  return Object.entries(values).reduce(
    (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
    t(key),
  )
}

function resultMaps(results) {
  const grouped = { quote: {}, earnings: {}, news: {} }
  for (const { kind, symbol, result } of results) {
    grouped[kind][symbol] = result.status === 'fulfilled'
      ? { data: result.value?.data ?? null, metadata: result.value?.metadata ?? null }
      : { error: result.reason }
  }
  return grouped
}

function makePriceMap(positions, quotes, baseCurrency) {
  const priceMap = {}
  for (const position of positions) {
    const quote = quotes[position.symbol]
    if (isFiniteNumber(quote?.data?.price)
      && String(quote.data.currency || quote.metadata?.currency || '').toUpperCase() === baseCurrency) {
      priceMap[position.symbol] = quote.data.price
    }
  }
  return priceMap
}

function availableMarketValue(position, quote, baseCurrency) {
  const currency = String(quote?.data?.currency || quote?.metadata?.currency || '').toUpperCase()
  if (!isFiniteNumber(quote?.data?.price) || currency !== baseCurrency) return null
  return quote.data.price * position.quantity
}

function Widget({ id, title, description, action, children, density }) {
  return (
    <section className={`overview-widget overview-widget--${id}`} aria-labelledby={`overview-${id}-title`}>
      <header className="overview-widget__header">
        <div>
          <h2 id={`overview-${id}-title`}>{t(title)}</h2>
          {description && <p>{t(description)}</p>}
        </div>
        {action && <button className="overview-widget__action" type="button" onClick={action.onClick}>{t(action.label)} <span aria-hidden="true">→</span></button>}
      </header>
      <div className={`overview-widget__body overview-widget__body--${density}`}>{children}</div>
    </section>
  )
}

function EmptyState({ title, detail, action, onAction }) {
  return (
    <div className="overview-empty">
      <strong>{t(title)}</strong>
      {detail && <p>{t(detail)}</p>}
      {action && <button className="overview-inline-action" type="button" onClick={onAction}>{t(action)} <span aria-hidden="true">→</span></button>}
    </div>
  )
}

function MetricTile({ title, value, detail, action, onAction, state }) {
  return (
    <article className={`overview-summary-tile${state ? ` overview-summary-tile--${state}` : ''}`}>
      <p>{t(title)}</p>
      {value ? <strong>{value}</strong> : <strong className="overview-summary-tile__empty">{t('overview.notAvailable')}</strong>}
      {detail && <span>{detail}</span>}
      {action && <button type="button" className="overview-inline-action" onClick={onAction}>{t(action)} <span aria-hidden="true">→</span></button>}
    </article>
  )
}

function renderState(value) {
  return value ? t(value) : t('overview.notAvailable')
}

export default function Overview({
  profile,
  authUser,
  preferences,
  watchlist = [],
  onOpenStock,
  onOpenPaperTrading,
  onOpenWatchlist,
  onOpenNews,
  onOpenSettings,
  onSearchStocks,
}) {
  const config = useMemo(() => getOverviewConfig(preferences), [preferences])
  const [paperState, setPaperState] = useState(() => paperTradingService.getState())
  const [researchSnapshots, setResearchSnapshots] = useState(() => getOverviewResearchSnapshots())
  const [dataState, setDataState] = useState({ key: '', loading: false, results: null })
  const activeSimulation = paperState.simulations.find((item) => item.id === paperState.activeSimulationId && item.state === 'ACTIVE') ?? null
  const positions = activeSimulation
    ? paperTradingService.getPositions(activeSimulation.id).sort((left, right) => right.costBasis - left.costBasis)
    : []
  const watchlistSymbols = watchlist.slice(0, DATA_SYMBOL_LIMIT).map(({ symbol }) => symbol)
  const watchlistSymbolsKey = watchlistSymbols.join(',')
  const positionSymbolsKey = positions.map(({ symbol }) => symbol).join(',')
  const trackedSymbols = [...new Set([
    ...positionSymbolsKey.split(',').slice(0, PAPER_QUOTE_LIMIT),
    ...watchlistSymbolsKey.split(','),
  ].filter(Boolean))].slice(0, DATA_SYMBOL_LIMIT)
  const quoteSymbols = [...new Set([
    ...positionSymbolsKey.split(',').slice(0, PAPER_QUOTE_LIMIT),
    ...watchlistSymbolsKey.split(','),
  ].filter(Boolean))]
  const dataKey = JSON.stringify({ quoteSymbols, trackedSymbols })
  const researchSymbolSet = new Set([...watchlist.map(({ symbol }) => symbol), ...positions.map(({ symbol }) => symbol)])
  const relevantSnapshots = researchSnapshots.filter((snapshot) => researchSymbolSet.has(snapshot.symbol))
  const quotes = dataState.key === dataKey ? dataState.results?.quotes ?? {} : {}
  const quoteErrors = dataState.key === dataKey ? dataState.results?.quoteErrors ?? {} : {}
  const earnings = dataState.key === dataKey ? dataState.results?.earnings ?? {} : {}
  const news = dataState.key === dataKey ? dataState.results?.news ?? {} : {}
  const earningsErrors = dataState.key === dataKey ? dataState.results?.earningsErrors ?? {} : {}
  const newsErrors = dataState.key === dataKey ? dataState.results?.newsErrors ?? {} : {}
  const hasDataRequests = quoteSymbols.length > 0 || trackedSymbols.length > 0
  const loading = hasDataRequests && dataState.key !== dataKey
  const locale = preferences?.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en'
  const displayName = profile?.display_name || profile?.displayName
    || [profile?.first_name || profile?.firstName, profile?.last_name || profile?.lastName].filter(Boolean).join(' ')
    || authUser?.user_metadata?.display_name
    || authUser?.user_metadata?.first_name
    || t('overview.investor')
  const greeting = `${t(greetingKey())}, ${displayName}`

  useEffect(() => paperTradingService.subscribe(setPaperState), [])
  useEffect(() => subscribeOverviewResearch(setResearchSnapshots), [])

  useEffect(() => {
    const request = JSON.parse(dataKey)
    if (!request.trackedSymbols.length && !request.quoteSymbols.length) return undefined
    let active = true
    loadOverviewData({
      quoteSymbols: request.quoteSymbols,
      eventSymbols: request.trackedSymbols,
      service: marketDataService,
    }).then((settled) => {
      if (!active) return
      const grouped = resultMaps(settled)
      setDataState({
        key: dataKey,
        loading: false,
        results: {
          quotes: Object.fromEntries(Object.entries(grouped.quote).filter(([, result]) => result?.data)),
          quoteErrors: Object.fromEntries(Object.entries(grouped.quote)
            .filter(([, result]) => result?.error || !isFiniteNumber(result?.data?.price))
            .map(([symbol, result]) => [symbol, result.error ?? new Error('No current quote is available.')])),
          earnings: Object.fromEntries(Object.entries(grouped.earnings).filter(([, result]) => result?.data).map(([symbol, result]) => [symbol, { data: result.data }])),
          news: Object.fromEntries(Object.entries(grouped.news).filter(([, result]) => result?.data).map(([symbol, result]) => [symbol, { data: result.data }])),
          earningsErrors: Object.fromEntries(Object.entries(grouped.earnings).filter(([, result]) => result?.error).map(([symbol, result]) => [symbol, result.error])),
          newsErrors: Object.fromEntries(Object.entries(grouped.news).filter(([, result]) => result?.error).map(([symbol, result]) => [symbol, result.error])),
        },
      })
    })
    return () => { active = false }
  }, [dataKey])

  const quoteBySymbol = quotes
  const movers = useMemo(
    () => sortWatchlistMovers(watchlist, quoteBySymbol, config.watchlistSort),
    [watchlist, quoteBySymbol, config.watchlistSort],
  )
  const displayedMovers = movers.slice(0, config.watchlistCount)
  const earningEntries = trackedSymbols.map((symbol) => ({
    symbol,
    companyName: watchlist.find((item) => item.symbol === symbol)?.companyName
      || positions.find((item) => item.symbol === symbol)?.companyName
      || symbol,
    result: earnings[symbol],
  }))
  const upcomingEarnings = getUpcomingEarnings(earningEntries).slice(0, 5)
  const earningsUnavailable = trackedSymbols.length > 0
    && trackedSymbols.every((symbol) => earningsErrors[symbol])
    && upcomingEarnings.length === 0
  const newsEntries = trackedSymbols.map((symbol) => ({
    symbol,
    companyName: watchlist.find((item) => item.symbol === symbol)?.companyName
      || positions.find((item) => item.symbol === symbol)?.companyName
      || symbol,
    result: news[symbol],
  }))
  const relevantNews = getRelevantNews(newsEntries, {
    count: config.newsCount,
    maxPerTicker: config.newsPerTicker,
  })
  const newsUnavailable = trackedSymbols.length > 0
    && trackedSymbols.every((symbol) => newsErrors[symbol])
    && relevantNews.length === 0
  const prioritySymbols = uniqueTrackedSymbols(watchlist, positions)
  const observations = buildThingsToWatch(relevantSnapshots, {
    prioritySymbols,
    categories: config.observationCategories,
    limit: 5,
  })
  const researchRows = [...relevantSnapshots]
    .sort((left, right) => prioritySymbols.indexOf(left.symbol) - prioritySymbols.indexOf(right.symbol))
    .slice(0, config.researchCount)
  const coverage = calculateCoverageSummary(relevantSnapshots)

  const baseCurrency = String(activeSimulation?.baseCurrency || 'USD').toUpperCase()
  const positionPrices = makePriceMap(positions, quoteBySymbol, baseCurrency)
  const completePortfolioPrices = positions.length <= PAPER_QUOTE_LIMIT
    && positions.every((position) => isFiniteNumber(positionPrices[position.symbol]))
  const portfolioValue = activeSimulation
    ? completePortfolioPrices
      ? activeSimulation.cash + positions.reduce((sum, position) => sum + positionPrices[position.symbol] * position.quantity, 0)
      : positions.length === 0 ? activeSimulation.cash : null
    : null
  const portfolioPnl = activeSimulation
    ? completePortfolioPrices
      ? positions.reduce((sum, position) => (
      sum + (position.realizedPnL ?? 0)
        + positionPrices[position.symbol] * position.quantity
        - position.costBasis
      ), 0)
      : positions.length === 0 ? 0 : null
    : null
  const currencyFormat = (value, currency = baseCurrency) => formatCurrency(value, currency, locale)
  const topMover = movers.slice(0, DATA_SYMBOL_LIMIT)
    .filter((item) => isFiniteNumber(item.quote?.data?.changePercent))
    .sort((left, right) => Math.abs(right.quote.data.changePercent) - Math.abs(left.quote.data.changePercent))[0]
  const topMoverText = topMover
    ? `${topMover.symbol} ${formatPercent(topMover.quote.data.changePercent / 100, locale)}`
    : null
  const unavailableWatchlistSymbols = movers.slice(0, DATA_SYMBOL_LIMIT)
    .filter((stock) => !isFiniteNumber(stock.quote?.data?.changePercent))
    .map(({ symbol }) => symbol)
  const snapshotCount = relevantSnapshots.length
  const coverageLabel = coverage?.availablePercent !== null && coverage?.availablePercent !== undefined
    ? `${coverage.availablePercent.toFixed(0)}% ${t('overview.availableCoverage')}`
    : coverage ? `${coverage.companyCount} ${t('overview.coveredCompanies')}` : null
  const capabilities = {
    paperTrading: typeof paperTradingService.getActiveSimulation === 'function',
    watchlist: Array.isArray(watchlist),
    quotes: typeof marketDataService.getQuote === 'function',
    trackedSymbols: typeof marketDataService.getEarnings === 'function'
      && typeof marketDataService.getNews === 'function',
    earnings: typeof marketDataService.getEarnings === 'function',
    news: typeof marketDataService.getNews === 'function',
    researchSnapshots: true,
    coverage: true,
  }
  const widgets = getOverviewWidgets(config)
    .filter((widget) => widget.requiredCapabilities.every((capability) => capabilities[capability]))
  const sections = {
    paperPortfolio: (
      <Widget id="paperPortfolio" title="overview.widget.paperPortfolio" description="overview.widget.paperPortfolio.description" density={config.density} action={{ label: 'overview.action.openPaperTrading', onClick: onOpenPaperTrading }}>
        {!activeSimulation ? (
          <EmptyState title="overview.empty.paperPortfolio" detail="overview.empty.paperPortfolio.detail" action="overview.action.startPaperTrading" onAction={onOpenPaperTrading} />
        ) : (
          <>
            <div className="overview-portfolio-summary">
              <div><span>{t('overview.portfolioValue')}</span><strong>{currencyFormat(portfolioValue) || t('overview.portfolioValueUnavailable')}</strong></div>
              <div><span>{t('overview.paperCash')}</span><strong>{currencyFormat(activeSimulation.cash, baseCurrency)}</strong></div>
              <div><span>{t('overview.paperProfitLoss')}</span><strong className={portfolioPnl === null ? '' : portfolioPnl < 0 ? 'is-negative' : 'is-positive'}>{currencyFormat(portfolioPnl) || t('overview.portfolioValueUnavailable')}</strong></div>
              <div><span>{t('overview.openPositions')}</span><strong>{positions.length}</strong></div>
            </div>
            {positions.length === 0 ? (
              <p className="overview-inline-note">{t('overview.noOpenPositions')}</p>
            ) : (
              <div className="overview-table-wrap">
                <table className="overview-table">
                  <thead><tr><th>{t('overview.companyTicker')}</th><th>{t('overview.currentPrice')}</th><th>{t('overview.positionValue')}</th><th>{t('overview.return')}</th></tr></thead>
                  <tbody>{positions.slice(0, 5).map((position) => {
                    const quote = quoteBySymbol[position.symbol]
                    const marketValue = availableMarketValue(position, quote, baseCurrency)
                    const returnPercent = marketValue !== null && position.costBasis > 0
                      ? (marketValue - position.costBasis) / position.costBasis
                      : null
                    return (
                      <tr key={position.symbol}>
                        <th scope="row"><button type="button" className="overview-symbol-link" onClick={() => onOpenStock(position.symbol)}>{position.symbol}<small>{position.companyName}</small></button></th>
                        <td>{currencyFormat(quote?.data?.price, quote?.data?.currency || baseCurrency) || t('overview.priceUnavailable')}</td>
                        <td>{currencyFormat(marketValue, baseCurrency) || t('overview.priceUnavailable')}</td>
                        <td className={returnPercent === null ? '' : returnPercent < 0 ? 'is-negative' : 'is-positive'}>{returnPercent === null ? t('overview.priceUnavailable') : formatPercent(returnPercent, locale)}</td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              </div>
            )}
            {positions.length > PAPER_QUOTE_LIMIT && <p className="overview-inline-note">{t('overview.portfolioQuoteLimit')}</p>}
            {!completePortfolioPrices && positions.length > 0 && <p className="overview-inline-note">{t('overview.portfolioValueUnavailableDetail')}</p>}
          </>
        )}
      </Widget>
    ),
    thingsToWatch: (
      <Widget id="thingsToWatch" title="overview.widget.thingsToWatch" description="overview.widget.thingsToWatch.description" density={config.density}>
        {observations.length === 0 ? (
          <EmptyState title="overview.empty.thingsToWatch" detail="overview.empty.thingsToWatch.detail" action="overview.action.analyzeStock" onAction={onSearchStocks} />
        ) : (
          <ul className="overview-observation-list">{observations.map((observation) => (
            <li key={`${observation.symbol}:${observation.category}`}>
              <span className="overview-observation-category">{t(DIMENSION_LABELS[observation.category])}</span>
              <button type="button" className="overview-symbol-link" onClick={() => onOpenStock(observation.symbol)}>{observation.symbol}</button>
              <span>{t(observation.messageKey)}</span>
            </li>
          ))}</ul>
        )}
      </Widget>
    ),
    watchlistMovers: (
      <Widget id="watchlistMovers" title="overview.widget.watchlistMovers" description="overview.widget.watchlistMovers.description" density={config.density} action={{ label: 'overview.action.viewWatchlist', onClick: onOpenWatchlist }}>
        {watchlist.length === 0 ? (
          <EmptyState title="overview.empty.watchlist" detail="overview.empty.watchlist.detail" action="overview.action.addStocks" onAction={onSearchStocks} />
        ) : loading ? (
          <p className="overview-inline-note" role="status">{t('overview.loading')}</p>
        ) : (
          <>
            <div className="overview-table-wrap">
              <table className="overview-table">
                <thead><tr><th>{t('overview.companyTicker')}</th><th>{t('overview.currentPrice')}</th><th>{t('overview.dailyChange')}</th></tr></thead>
                <tbody>{displayedMovers.map((stock) => {
                  const quote = stock.quote
                  const change = quote?.data?.changePercent
                  const error = quoteErrors[stock.symbol]
                  return (
                    <tr key={stock.symbol}>
                      <th scope="row"><button type="button" className="overview-symbol-link" onClick={() => onOpenStock(stock.symbol)}>{stock.symbol}<small>{stock.companyName || stock.symbol}</small></button></th>
                      <td>{currencyFormat(quote?.data?.price, quote?.data?.currency || 'USD') || (error ? t('overview.quoteUnavailable') : t('overview.quotePending'))}</td>
                      <td className={isFiniteNumber(change) ? change < 0 ? 'is-negative' : 'is-positive' : ''}>{formatPercent(change / 100, locale) || (error ? t('overview.quoteUnavailable') : t('overview.quotePending'))}</td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
            {unavailableWatchlistSymbols.length > 0 && <p className="overview-inline-note">{translate('overview.unavailableWatchlistQuotes', { symbols: unavailableWatchlistSymbols.join(', ') })}</p>}
            {watchlist.length > DATA_SYMBOL_LIMIT && <p className="overview-inline-note">{translate('overview.symbolLimit', { count: DATA_SYMBOL_LIMIT, total: watchlist.length })}</p>}
            {topMoverText && <p className="overview-inline-note">{translate('overview.largestDisplayedMover', { mover: topMoverText })}</p>}
          </>
        )}
      </Widget>
    ),
    upcomingEarnings: (
      <Widget id="upcomingEarnings" title="overview.widget.upcomingEarnings" description="overview.widget.upcomingEarnings.description" density={config.density}>
        {trackedSymbols.length === 0 ? (
          <EmptyState title="overview.empty.earnings" detail="overview.empty.earnings.detail" action="overview.action.addStocks" onAction={onSearchStocks} />
        ) : loading ? (
          <p className="overview-inline-note" role="status">{t('overview.loading')}</p>
        ) : earningsUnavailable ? (
          <EmptyState title="overview.earningsUnavailable" detail="overview.empty.earnings.detail" />
        ) : upcomingEarnings.length === 0 ? (
          <EmptyState title="overview.empty.earnings" detail="overview.empty.earnings.detail" />
        ) : (
          <ul className="overview-event-list">{upcomingEarnings.map((event) => (
            <li key={`${event.symbol}:${event.date}`}>
              <button type="button" className="overview-symbol-link" onClick={() => onOpenStock(event.symbol)}>{event.symbol}<small>{event.companyName}</small></button>
              <time dateTime={event.date}>{new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${event.date}T00:00:00Z`))}</time>
              <span className={`overview-status overview-status--${event.status}`}>{t(`overview.earnings.${event.status}`)}</span>
            </li>
          ))}</ul>
        )}
      </Widget>
    ),
    researchWatch: (
      <Widget id="researchWatch" title="overview.widget.researchWatch" description="overview.widget.researchWatch.description" density={config.density}>
        {researchRows.length === 0 ? (
          <EmptyState title="overview.empty.research" detail="overview.empty.research.detail" action="overview.action.analyzeStock" onAction={onSearchStocks} />
        ) : (
          <ul className="overview-research-list">{researchRows.map((snapshot) => (
            <li key={snapshot.symbol}>
              <button type="button" className="overview-symbol-link" onClick={() => onOpenStock(snapshot.symbol)}>{snapshot.symbol}</button>
              <div>{config.researchDimensions.map((dimension) => {
                const item = snapshot.assessment.dimensions.find((entry) => entry.category === dimension)
                return item ? <span className="overview-dimension" key={dimension}><small>{t(DIMENSION_LABELS[dimension])}</small>{renderState(item.state)}</span> : null
              })}</div>
            </li>
          ))}</ul>
        )}
      </Widget>
    ),
    stockNews: (
      <Widget id="stockNews" title="overview.widget.stockNews" description="overview.widget.stockNews.description" density={config.density} action={{ label: 'overview.action.viewNews', onClick: onOpenNews }}>
        {trackedSymbols.length === 0 ? (
          <EmptyState title="overview.empty.news" detail="overview.empty.news.detail" action="overview.action.addStocks" onAction={onSearchStocks} />
        ) : loading ? (
          <p className="overview-inline-note" role="status">{t('overview.loading')}</p>
        ) : newsUnavailable ? (
          <EmptyState title="overview.newsUnavailable" detail="overview.empty.news.detail" />
        ) : relevantNews.length === 0 ? (
          <EmptyState title="overview.empty.news" detail="overview.empty.news.detail" />
        ) : (
          <ul className="overview-news-list">{relevantNews.map((story, index) => (
            <li key={`${story.symbol}:${story.publishedAt}:${index}`}>
              <div className="overview-news-meta"><button type="button" className="overview-symbol-link" onClick={() => onOpenStock(story.symbol)}>{story.symbol}</button><span>{story.source || t('overview.unknownSource')}</span><time dateTime={story.publishedAt}>{story.publishedAt ? new Date(story.publishedAt).toLocaleString(locale === 'nl' ? 'nl-NL' : 'en-US') : ''}</time></div>
              {story.url ? <a href={story.url} target="_blank" rel="noopener noreferrer">{story.headline}</a> : <strong>{story.headline}</strong>}
            </li>
          ))}</ul>
        )}
      </Widget>
    ),
    researchData: (
      <Widget id="researchData" title="overview.widget.researchData" description="overview.widget.researchData.description" density={config.density} action={{ label: 'overview.action.openSettings', onClick: onOpenSettings }}>
        {!coverage ? (
          <EmptyState title="overview.empty.coverage" detail="overview.empty.coverage.detail" action="overview.action.analyzeStock" onAction={onSearchStocks} />
        ) : (
          <>
            <div className="overview-coverage-summary"><strong>{coverageLabel}</strong><span>{coverage.companyCount} {t('overview.coverageStocksTracked')}</span><span>{coverage.unresolvedMetricCount} {t('overview.unresolvedMetrics')}</span></div>
            {coverage.unresolvedExamples.length > 0 && <p className="overview-inline-note">{translate('overview.unresolvedExamples', {
              metrics: coverage.unresolvedExamples.map((metric) => t(COVERAGE_LABELS[metric] || metric)).join(', '),
            })}</p>}
          </>
        )}
      </Widget>
    ),
  }

  const countPositions = positions.length
  const paperValueText = activeSimulation
    ? currencyFormat(portfolioValue) || t('overview.valueUnavailable')
    : null
  const paperDetail = activeSimulation
    ? `${countPositions} ${t('overview.openPositions').toLowerCase()}`
    : null
  const researchTileValue = snapshotCount ? String(snapshotCount) : null
  const watchlistTileDetail = topMoverText || (watchlist.length ? `${watchlist.length} ${t('overview.companies')}` : null)
  const contentOrder = config.widgetOrder.filter((id) => widgets.some((widget) => widget.id === id))

  return (
    <main className={`overview-page overview-page--${config.density}`}>
      <section className="overview-heading">
        <div>
          <p className="overview-eyebrow">{t('overview.eyebrow')}</p>
          <h1>{greeting}</h1>
          <p>{t('overview.subtitle')}</p>
        </div>
        <div className="overview-heading-actions">
          <button type="button" className="overview-button overview-button--secondary" onClick={onSearchStocks}>{t('overview.action.searchStocks')}</button>
          <button type="button" className="overview-button" onClick={onOpenPaperTrading}>{t('overview.action.newPaperTrade')}</button>
        </div>
      </section>

      <section className="overview-summary-grid" aria-label={t('overview.summary')}>
        <MetricTile title="overview.summary.paperPortfolio" value={paperValueText} detail={paperDetail} action={!activeSimulation ? 'overview.action.startPaperTrading' : null} onAction={onOpenPaperTrading} />
        <MetricTile title="overview.summary.watchlist" value={String(watchlist.length)} detail={watchlistTileDetail} action={watchlist.length === 0 ? 'overview.action.addStocks' : null} onAction={onSearchStocks} />
        <MetricTile title="overview.summary.research" value={researchTileValue} detail={researchTileValue ? t('overview.assessmentsAvailable') : null} action={!researchTileValue ? 'overview.action.analyzeStock' : null} onAction={onSearchStocks} />
        <MetricTile title="overview.summary.dataCoverage" value={coverage ? `${coverage.companyCount}` : null} detail={coverage ? t('overview.coveredCompanies') : null} action={!coverage ? 'overview.action.analyzeStock' : null} onAction={onSearchStocks} />
      </section>

      <section className="overview-widget-grid" aria-label={t('overview.widgets')}>
        {contentOrder.map((id) => sections[id] ? <div className={`overview-grid-item overview-grid-item--${id}`} key={id}>{sections[id]}</div> : null)}
      </section>
      {watchlist.length > DATA_SYMBOL_LIMIT && (
        <p className="overview-data-limit" role="note">{translate('overview.trackedSymbolLimit', { count: DATA_SYMBOL_LIMIT })}</p>
      )}
      <footer className="overview-footer">{t('overview.disclaimer')}</footer>
    </main>
  )
}
