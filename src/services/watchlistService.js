const STORAGE_KEY = 'marketpilot.watchlist.v1'
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/
const CHANGE_EVENT = 'marketpilot:watchlist-change'

function normalizeRecord(stock) {
  const symbol = String(stock?.symbol ?? '').trim().toUpperCase()
  if (!SYMBOL_PATTERN.test(symbol)) return null
  const companyName = typeof stock.companyName === 'string'
    ? stock.companyName.trim()
    : typeof stock.name === 'string' ? stock.name.trim() : ''
  return {
    symbol,
    companyName: companyName || symbol,
    exchange: typeof stock.exchange === 'string' && stock.exchange.trim() ? stock.exchange.trim() : null,
    addedAt: typeof stock.addedAt === 'string' && Number.isFinite(Date.parse(stock.addedAt))
      ? stock.addedAt
      : new Date().toISOString(),
  }
}

export function createWatchlistService(storage, eventTarget) {
  function isWatchlisted(symbol) {
    const normalized = String(symbol ?? '').trim().toUpperCase()
    return getWatchlist().some((item) => item.symbol === normalized)
  }

  function removeFromWatchlist(symbol) {
    const normalized = String(symbol ?? '').trim().toUpperCase()
    return notify(getWatchlist().filter((item) => item.symbol !== normalized))
  }

  function addToWatchlist(stock) {
    const record = normalizeRecord(stock)
    if (!record) return getWatchlist()
    const current = getWatchlist()
    if (current.some((item) => item.symbol === record.symbol)) return current
    return notify([...current, record])
  }

  function getWatchlist() {
    if (!storage) return []
    try {
      const saved = storage.getItem(STORAGE_KEY)
      if (!saved) return []
      const records = JSON.parse(saved)
      if (!Array.isArray(records)) throw new TypeError('Invalid saved watchlist.')
      const unique = new Map()
      records.forEach((item) => {
        const record = normalizeRecord(item)
        if (record && !unique.has(record.symbol)) unique.set(record.symbol, record)
      })
      return [...unique.values()]
    } catch {
      try {
        storage.removeItem(STORAGE_KEY)
      } catch {
        return []
      }
      return []
    }
  }

  function notify(records) {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(records))
    } catch {
      return records
    }
    if (eventTarget && typeof Event !== 'undefined') eventTarget.dispatchEvent(new Event(CHANGE_EVENT))
    return records
  }

  return {
    getWatchlist,
    isWatchlisted,
    addToWatchlist,
    removeFromWatchlist,
    toggleWatchlist(stock) {
      const normalized = String(stock?.symbol ?? '').trim().toUpperCase()
      return isWatchlisted(normalized)
        ? removeFromWatchlist(normalized)
        : addToWatchlist(stock)
    },
    subscribe(callback) {
      if (!eventTarget) return () => {}
      const listener = () => callback(getWatchlist())
      const storageListener = (event) => {
        if (event.key === STORAGE_KEY || event.key === null) callback(getWatchlist())
      }
      eventTarget.addEventListener(CHANGE_EVENT, listener)
      eventTarget.addEventListener('storage', storageListener)
      return () => {
        eventTarget.removeEventListener(CHANGE_EVENT, listener)
        eventTarget.removeEventListener('storage', storageListener)
      }
    },
  }
}

let browserStorage = null
if (typeof window !== 'undefined') {
  try {
    browserStorage = window.localStorage
  } catch {
    browserStorage = null
  }
}
const browserEvents = typeof window !== 'undefined' ? window : null

export const watchlistService = createWatchlistService(browserStorage, browserEvents)
