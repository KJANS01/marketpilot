const INVALID_STATUSES = new Set(['AMBIGUOUS', 'DISPUTED', 'UNAVAILABLE', 'PLAN_RESTRICTED', 'PROVIDER_ERROR'])
const ACCEPTED_COVERAGE = new Set(['VERIFIED', 'CROSS_CHECKED', 'SINGLE_SOURCE', 'CALCULATED'])
const SEC_FORMS = new Set(['10-K', '10-K/A', '10-Q', '10-Q/A'])

export function uniqueTrackedSymbols(watchlist = [], positions = []) {
  return [...new Set([
    ...positions.map((position) => position.symbol),
    ...watchlist.map((stock) => stock.symbol),
  ].map((symbol) => String(symbol ?? '').trim().toUpperCase()).filter(Boolean))]
}

export async function loadOverviewData({ quoteSymbols = [], eventSymbols = [], service }) {
  const jobs = [
    ...new Set(quoteSymbols).values(),
  ].map((symbol) => ['quote', symbol, service.getQuote])
  for (const symbol of new Set(eventSymbols)) {
    jobs.push(['earnings', symbol, service.getEarnings], ['news', symbol, service.getNews])
  }
  return Promise.all(jobs.map(([kind, symbol, operation]) => Promise.resolve()
    .then(() => operation.call(service, symbol))
    .then(
      (value) => ({ kind, symbol, result: { status: 'fulfilled', value } }),
      (reason) => ({ kind, symbol, result: { status: 'rejected', reason } }),
    )))
}

export function sortWatchlistMovers(watchlist = [], quotes = {}, sort = 'watchlist') {
  const items = watchlist.map((stock) => ({
    ...stock,
    quote: quotes[stock.symbol] ?? null,
  }))
  if (sort === 'watchlist') return items
  const available = items.filter(({ quote }) => Number.isFinite(quote?.data?.changePercent))
  const unavailable = items.filter(({ quote }) => !Number.isFinite(quote?.data?.changePercent))
  const sign = sort === 'losers' ? 1 : -1
  if (sort === 'gainers' || sort === 'losers') {
    available.sort((left, right) => (left.quote.data.changePercent - right.quote.data.changePercent) * sign)
  } else if (sort === 'largestMove') {
    available.sort((left, right) => Math.abs(right.quote.data.changePercent) - Math.abs(left.quote.data.changePercent))
  }
  return [...available, ...unavailable]
}

function hasUsableSource(source, periodEnd) {
  if (!source || typeof source !== 'object') return false
  const status = String(source.status ?? source.qualityStatus ?? '').toUpperCase()
  const form = String(source.form ?? '').toUpperCase()
  const sourcePeriodEnd = String(source.periodEnd ?? '')
  if (INVALID_STATUSES.has(status)
    || !SEC_FORMS.has(form)
    || !/^\d{4}-\d{2}-\d{2}$/.test(sourcePeriodEnd)
    || (periodEnd && sourcePeriodEnd !== periodEnd)
    || typeof source.accessionNumber !== 'string'
    || !source.accessionNumber.trim()) return false
  return !Array.isArray(source.derivedFrom)
    || (source.derivedFrom.length > 0 && source.derivedFrom.every((item) => hasUsableSource(item, sourcePeriodEnd)))
}

function usableMetric(row, key) {
  return Number.isFinite(row?.[key])
    && typeof row?.periodEnd === 'string'
    && hasUsableSource(row?.sources?.[key], row.periodEnd)
}

function metricCoverageIsAcceptable(snapshot, key) {
  const status = snapshot?.coverage?.metrics?.[key]?.status
  return ACCEPTED_COVERAGE.has(status)
}

function latestComparableLossDeteriorated(row, key) {
  const prior = row?.priorComparable
  return Number.isFinite(row?.[key])
    && Number.isFinite(prior?.[key])
    && row[key] < 0
    && row[key] < prior[key]
    && hasUsableSource(row?.sources?.[key], row?.periodEnd)
    && hasUsableSource(prior?.sources?.[key], prior?.periodEnd)
}

function hasSourcedComponents(row, metricKey) {
  const components = row?.[metricKey]?.components
  return Array.isArray(components) && components.length > 0 && components.every(({ concept }) => (
    typeof concept === 'string'
      && hasUsableSource(row.sources?.[concept], row.periodEnd)
  ))
}

export function buildThingsToWatch(snapshots = [], {
  prioritySymbols = [],
  categories = [],
  limit = 5,
} = {}) {
  const categorySet = new Set(categories)
  const priority = new Map(prioritySymbols.map((symbol, index) => [symbol, index]))
  const ordered = [...snapshots].sort((left, right) => (
    (priority.get(left.symbol) ?? Number.MAX_SAFE_INTEGER)
      - (priority.get(right.symbol) ?? Number.MAX_SAFE_INTEGER)
      || String(right.updatedAt).localeCompare(String(left.updatedAt))
  ))
  const observations = []
  const seen = new Set()
  const add = (snapshot, category, messageKey, metric) => {
    if (!categorySet.has(category)) return
    const key = `${snapshot.symbol}:${category}`
    if (seen.has(key)) return
    seen.add(key)
    observations.push({ symbol: snapshot.symbol, category, messageKey, metric })
  }

  for (const snapshot of ordered) {
    const fundamentals = snapshot.fundamentals ?? {}
    const latest = snapshot.latestAnnual
    const valuation = snapshot.assessment?.dimensions?.find((item) => item.category === 'valuation')
    if (valuation && ['Elevated', 'Very Elevated'].includes(valuation.state)
      && Number.isFinite(fundamentals.trailingPe)
      && metricCoverageIsAcceptable(snapshot, 'trailingPE')) {
      add(snapshot, 'valuation', 'overview.observation.elevatedValuation', 'trailingPe')
    }

    if (usableMetric(latest, 'freeCashFlow') && latest.freeCashFlow < 0) {
      add(snapshot, 'cashFlow', 'overview.observation.negativeFcf', 'freeCashFlow')
    }

    if (Number.isFinite(latest?.netDebt)
      && typeof latest?.periodEnd === 'string'
      && latest.netDebtStatus === 'CALCULATED'
      && latest.canonicalDebt?.status === 'VERIFIED'
      && latest.cashAndShortTermInvestments?.status === 'VERIFIED'
      && hasSourcedComponents(latest, 'canonicalDebt')
      && hasSourcedComponents(latest, 'cashAndShortTermInvestments')
      && latest.netDebt < 0) {
      add(snapshot, 'financialHealth', 'overview.observation.netCash', 'netDebt')
    }

    if (Number.isFinite(latest?.revenueYoy) && latest.revenueYoy >= 0.15
      && hasUsableSource(latest?.sources?.revenue, latest?.periodEnd)
      && hasUsableSource(latest?.priorComparable?.sources?.revenue, latest?.priorComparable?.periodEnd)
      && latestComparableLossDeteriorated(latest, 'operatingIncome')
      && latestComparableLossDeteriorated(latest, 'netIncome')) {
      add(snapshot, 'growth', 'overview.observation.growthLosses', 'revenueYoy')
    }

    const technical = snapshot.assessment?.dimensions?.find((item) => item.category === 'technical')
    if (technical?.state === 'Weak') {
      add(snapshot, 'technical', 'overview.observation.weakTechnical', 'technicalTrend')
    }
  }

  return observations.slice(0, Math.max(0, limit))
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null
}

export function getUpcomingEarnings(entries = [], now = Date.now()) {
  const today = new Date(now)
  today.setUTCHours(0, 0, 0, 0)
  return entries.flatMap(({ symbol, companyName, result }) => {
    const data = result?.data
    const confirmedDate = String(data?.earningsStatus ?? '').toLowerCase() === 'confirmed'
      ? data?.dateFields?.earningsAnnouncementDate
      : null
    const estimatedDate = data?.dateFields?.upcomingEstimatedDate
    const date = confirmedDate ?? estimatedDate
    const timestamp = validDate(date)
    if (timestamp === null || timestamp < today.getTime()) return []
    return [{
      symbol,
      companyName: companyName || symbol,
      date,
      status: confirmedDate ? 'confirmed' : 'estimated',
    }]
  }).sort((left, right) => left.date.localeCompare(right.date))
}

export function getRelevantNews(entries = [], { count = 5, maxPerTicker = 2, now = Date.now() } = {}) {
  if (count <= 0 || maxPerTicker <= 0) return []
  const stories = entries.flatMap(({ symbol, companyName, result }) => (
    Array.isArray(result?.data)
      ? result.data.map((story) => ({ ...story, symbol, companyName: companyName || symbol }))
      : []
  )).filter((story) => typeof story.headline === 'string' && story.headline.trim())
    .sort((left, right) => (Date.parse(right.publishedAt ?? '') || 0) - (Date.parse(left.publishedAt ?? '') || 0))
  const perTicker = new Map()
  const selected = []
  for (const story of stories) {
    const published = Date.parse(story.publishedAt ?? '')
    if (!Number.isFinite(published) || published > now) continue
    const currentCount = perTicker.get(story.symbol) ?? 0
    if (currentCount >= maxPerTicker) continue
    perTicker.set(story.symbol, currentCount + 1)
    selected.push(story)
    if (selected.length >= count) break
  }
  return selected
}

export function calculateCoverageSummary(snapshots = []) {
  if (!snapshots.length) return null
  const reports = snapshots.map(({ coverage }) => coverage)
  if (reports.some((coverage) => !Number.isInteger(coverage?.requiredMetricCount)
    || coverage.requiredMetricCount <= 0)) return null
  const denominator = reports[0].requiredMetricCount
  if (reports.some((report) => report.requiredMetricCount !== denominator)) return null
  const coveredStatuses = ['VERIFIED', 'CROSS_CHECKED', 'SINGLE_SOURCE', 'CALCULATED']
  if (reports.some((report) => {
    const total = coveredStatuses.reduce((count, status) => {
      const key = `${status[0]}${status.slice(1).toLowerCase()}Count`
      const value = report[key] ?? 0
      return count + (Number.isInteger(value) && value >= 0 ? value : Number.POSITIVE_INFINITY)
    }, 0)
    return total > denominator
  })) return null
  const available = reports.reduce((sum, report) => sum + coveredStatuses.reduce(
    (count, status) => count + (report[`${status[0]}${status.slice(1).toLowerCase()}Count`] ?? 0),
    0,
  ), 0)
  const possible = reports.length * denominator
  const unresolvedMetrics = reports.flatMap((report) => report.unresolvedMetrics ?? [])
  return {
    companyCount: reports.length,
    availableMetricCount: available,
    possibleMetricCount: possible,
    availablePercent: possible > 0 ? (available / possible) * 100 : null,
    unresolvedMetricCount: unresolvedMetrics.length,
    unresolvedExamples: [...new Set(unresolvedMetrics.map(({ metric }) => metric))].slice(0, 4),
  }
}
