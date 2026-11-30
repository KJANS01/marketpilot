import { useEffect, useRef, useState } from 'react'
import { analyzeMarket } from '../analytics/marketAnalysis.js'
import { calculateTechnicalIndicators } from '../analytics/technicalIndicators.js'
import { marketDataService } from '../services/marketData/marketDataService.js'
import './StockWatchlist.css'

function formatNumber(value, options = {}) {
  if (!Number.isFinite(value)) return 'N/A'
  return new Intl.NumberFormat('en-US', options).format(value)
}

function formatMoney(value, compact = false) {
  if (!Number.isFinite(value)) return 'N/A'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 2 : 2,
  }).format(value)
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${value > 0 ? '+' : ''}${(value * 100).toFixed(2)}%` : 'N/A'
}

function StockWatchlist({ watchlist, onSelectStock, onRemoveStock, onBrowseUniverse, onSearchStocks }) {
  const [enriched, setEnriched] = useState({})
  const requestedSymbols = useRef(new Set())
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const pending = watchlist.filter((stock) => !requestedSymbols.current.has(stock.symbol))
    if (!pending.length) return undefined
    pending.forEach((stock) => requestedSymbols.current.add(stock.symbol))

    async function loadPending() {
      for (let offset = 0; offset < pending.length; offset += 4) {
        const batch = pending.slice(offset, offset + 4)
        const results = await Promise.all(batch.map(async (stock) => {
          const [quoteResult, fundamentalsResult, historyResult] = await Promise.allSettled([
            marketDataService.getQuote(stock.symbol),
            marketDataService.getFundamentals(stock.symbol),
            marketDataService.getHistoricalPrices(stock.symbol, '1Y'),
          ])
          const quote = quoteResult.status === 'fulfilled' ? quoteResult.value.data : null
          const fundamentals = fundamentalsResult.status === 'fulfilled' ? fundamentalsResult.value.data : null
          const candles = historyResult.status === 'fulfilled' ? historyResult.value.data : []
          const indicators = calculateTechnicalIndicators(candles)
          const analysis = analyzeMarket({ quote, fundamentals, indicators })
          return {
            symbol: stock.symbol,
            quote,
            fundamentals,
            indicators,
            signal: analysis.signal,
            timestamp: quoteResult.status === 'fulfilled' ? quoteResult.value.metadata?.timestamp
              : fundamentalsResult.status === 'fulfilled' ? fundamentalsResult.value.metadata?.timestamp
                : historyResult.status === 'fulfilled' ? historyResult.value.metadata?.timestamp : null,
            stale: quoteResult.status === 'fulfilled' && quoteResult.value.metadata?.stale === true,
            available: Boolean(quote || fundamentals || candles.length),
          }
        }))
        if (mounted.current) {
          setEnriched((current) => ({
            ...current,
            ...Object.fromEntries(results.map((result) => [result.symbol, result])),
          }))
        }
      }
    }

    loadPending()
  }, [watchlist])

  return (
    <section className="stock-watchlist-page" aria-labelledby="watchlist-title">
      <header className="watchlist-page-header">
        <div>
          <nav className="watchlist-breadcrumb" aria-label="Breadcrumb"><span>MarketPilot</span><span aria-hidden="true">/</span><strong>Watchlist</strong></nav>
          <p className="universe-eyebrow">PERSONAL RESEARCH</p>
          <h1 id="watchlist-title">Watchlist <span className="watchlist-count">{watchlist.length}</span></h1>
          <p className="universe-subtitle">Monitor saved companies and open any symbol in Stock Analysis.</p>
        </div>
      </header>

      {watchlist.length === 0 ? (
        <section className="watchlist-empty-state">
          <div className="watchlist-empty-star" aria-hidden="true">☆</div>
          <h2>No stocks in your watchlist yet.</h2>
          <p>Save companies from Stock Analysis or Stock Universe to monitor them here.</p>
          <div>
            <button type="button" className="universe-button primary" onClick={onBrowseUniverse}>Browse Stock Universe</button>
            <button type="button" className="universe-button" onClick={onSearchStocks}>Search stocks</button>
          </div>
        </section>
      ) : (
        <section className="watchlist-table-card">
          <div className="watchlist-table-scroller">
            <table className="watchlist-table">
              <thead><tr>
                <th scope="col">Company</th><th scope="col">Ticker</th><th scope="col">Exchange</th>
                <th scope="col">Latest price</th><th scope="col">Daily change</th><th scope="col">Market cap</th>
                <th scope="col">Forward P/E</th><th scope="col">Revenue growth YoY</th><th scope="col">EPS growth YoY</th>
                <th scope="col">RSI (14)</th><th scope="col">Trend</th><th scope="col">MarketPilot signal</th><th scope="col">Last updated</th><th scope="col">Action</th>
              </tr></thead>
              <tbody>
                {watchlist.map((stock) => {
                  const data = enriched[stock.symbol]
                  const quote = data?.quote
                  const fundamentals = data?.fundamentals
                  const trend = data?.indicators?.trendContext
                  return (
                    <tr key={stock.symbol}>
                      <td><button type="button" className="watchlist-company-link" onClick={() => onSelectStock(stock.symbol)}>{stock.companyName}</button></td>
                      <td><button type="button" className="watchlist-ticker-link" onClick={() => onSelectStock(stock.symbol)}>{stock.symbol}</button></td>
                      <td>{stock.exchange || 'N/A'}</td>
                      <td>{formatMoney(quote?.price)}</td>
                      <td className={quote?.changePercent > 0 ? 'watchlist-positive' : quote?.changePercent < 0 ? 'watchlist-negative' : ''}>{formatPercent(Number.isFinite(quote?.changePercent) ? quote.changePercent / 100 : null)}</td>
                      <td>{formatMoney(fundamentals?.marketCap, true)}</td>
                      <td>{formatNumber(fundamentals?.forwardPe, { maximumFractionDigits: 2 })}</td>
                      <td>{formatPercent(fundamentals?.revenueGrowth)}</td>
                      <td>{formatPercent(fundamentals?.earningsGrowth)}</td>
                      <td>{formatNumber(data?.indicators?.rsi14, { maximumFractionDigits: 1 })}</td>
                      <td>{trend || 'N/A'}</td>
                      <td><span className="watchlist-signal">{data?.signal || 'Loading'}</span></td>
                      <td>{data?.timestamp ? `${new Date(data.timestamp).toLocaleString()}${data.stale ? ' · Stale' : ''}` : data ? 'Data unavailable' : 'Loading'}</td>
                      <td><button type="button" className="watchlist-remove" onClick={() => onRemoveStock(stock.symbol)} aria-label={`Remove ${stock.companyName} from watchlist`}>Remove</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="watchlist-cache-note">Market fields load from shared MarketPilot provider caches. Saved companies remain listed when provider data is unavailable.</p>
        </section>
      )}
      <footer className="watchlist-disclaimer">Watchlist membership is stored in this browser. Market data and analysis are informational, not financial advice.</footer>
    </section>
  )
}

export default StockWatchlist
