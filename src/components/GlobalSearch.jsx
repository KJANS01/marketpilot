import { useEffect, useRef, useState } from 'react'
import { MarketDataError, marketDataService } from '../services/marketData/marketDataService.js'

function GlobalSearch({ onSelect, watchlist = [], onToggleWatchlist, focusRequest = 0 }) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (focusRequest > 0) inputRef.current?.focus()
  }, [focusRequest])

  useEffect(() => {
    let active = true
    const value = query.trim()
    if (!value) return () => { active = false }

    const timer = setTimeout(() => {
      marketDataService.searchSymbols(value).then((response) => {
        if (active) setResult({
          query: value,
          items: Array.isArray(response?.data) ? response.data.slice(0, 7) : [],
          error: null,
        })
      }).catch((error) => {
        if (active) setResult({ query: value, items: [], error })
      })
    }, 220)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  const activeResult = result?.query === query.trim() ? result : null
  const suggestions = activeResult?.items ?? []

  function choose(item) {
    onSelect(item.symbol)
    setQuery('')
    setResult(null)
  }

  async function submit(event) {
    event.preventDefault()
    const value = query.trim()
    if (!value) return
    setSubmitting(true)
    try {
      const response = await marketDataService.searchSymbols(value)
      const items = Array.isArray(response?.data) ? response.data : []
      const selected = items.find((item) => item.symbol.toUpperCase() === value.toUpperCase()) ?? items[0]
      if (!selected) {
        throw new MarketDataError(`No matching company or ticker was found for “${value}”.`, 'INVALID_SYMBOL')
      }
      choose(selected)
    } catch (error) {
      setResult({ query: value, items: [], error })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="global-search" role="search" onSubmit={submit}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></svg>
      <input
        ref={inputRef}
        aria-label="Search company name or ticker"
        aria-expanded={suggestions.length > 0}
        aria-controls="global-search-results"
        autoComplete="off"
        placeholder="Search company or ticker"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {query && <button className="global-search-submit" type="submit" disabled={submitting}>{submitting ? '…' : 'Go'}</button>}
      {suggestions.length > 0 && (
        <ul className="global-search-results" id="global-search-results" role="listbox" aria-label="Matching US companies">
          {suggestions.map((item) => (
            <li key={`${item.exchange}-${item.symbol}`}>
              <button type="button" role="option" aria-selected="false" className="global-search-option" onClick={() => choose(item)}>
                <strong>{item.symbol}</strong>
                <span>{item.name || 'Company name unavailable'}</span>
                <small>{item.exchange || 'US'}</small>
              </button>
              <button
                type="button"
                className={`global-search-star${watchlist.some((saved) => saved.symbol === item.symbol) ? ' saved' : ''}`}
                aria-label={`${watchlist.some((saved) => saved.symbol === item.symbol) ? 'Remove' : 'Add'} ${item.name || item.symbol} ${watchlist.some((saved) => saved.symbol === item.symbol) ? 'from' : 'to'} watchlist`}
                aria-pressed={watchlist.some((saved) => saved.symbol === item.symbol)}
                onClick={() => onToggleWatchlist?.({ symbol: item.symbol, companyName: item.name, exchange: item.exchange })}
              >
                {watchlist.some((saved) => saved.symbol === item.symbol) ? '★' : '☆'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {activeResult?.error && <span className="global-search-error" role="status">{activeResult.error.message}</span>}
      {activeResult && !activeResult.error && suggestions.length === 0 && <span className="global-search-empty" role="status">No matching company or ticker.</span>}
    </form>
  )
}

export default GlobalSearch
