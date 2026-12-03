const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/
const MAX_SNAPSHOTS = 100

let ownerId = null
const snapshots = new Map()
const listeners = new Set()

function notify() {
  listeners.forEach((listener) => listener(getOverviewResearchSnapshots()))
}

export function setOverviewResearchOwner(nextOwnerId) {
  const normalized = typeof nextOwnerId === 'string' && nextOwnerId ? nextOwnerId : null
  if (ownerId === normalized) return
  ownerId = normalized
  snapshots.clear()
  notify()
}

export function publishOverviewResearchSnapshot(snapshot) {
  const symbol = String(snapshot?.symbol ?? '').trim().toUpperCase()
  if (!ownerId || !SYMBOL_PATTERN.test(symbol) || !snapshot?.assessment) return false
  const safeSnapshot = structuredClone({
    symbol,
    updatedAt: snapshot.updatedAt || new Date().toISOString(),
    assessment: snapshot.assessment,
    fundamentals: snapshot.fundamentals ?? {},
    latestAnnual: snapshot.latestAnnual ?? null,
    coverage: snapshot.coverage ?? null,
  })
  snapshots.delete(symbol)
  snapshots.set(symbol, safeSnapshot)
  while (snapshots.size > MAX_SNAPSHOTS) snapshots.delete(snapshots.keys().next().value)
  notify()
  return true
}

export function getOverviewResearchSnapshots(symbols = null) {
  const allowed = Array.isArray(symbols)
    ? new Set(symbols.map((symbol) => String(symbol).trim().toUpperCase()))
    : null
  return [...snapshots.values()]
    .filter((snapshot) => !allowed || allowed.has(snapshot.symbol))
    .map((snapshot) => structuredClone(snapshot))
}

export function subscribeOverviewResearch(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function clearOverviewResearch() {
  snapshots.clear()
  notify()
}
