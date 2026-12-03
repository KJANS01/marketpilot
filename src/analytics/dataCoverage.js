export function buildCoverageReport({
  profile = null,
  quote = null,
  fundamentals = null,
  annualFinancials = [],
  earnings = null,
  analyst = null,
  corpActions = null,
} = {}) {
  const statusFor = (value, unavailableReason = null) => {
    if (value === null || value === undefined) return { status: 'UNAVAILABLE', reason: unavailableReason ?? 'No defensible value is available.' }
    return { status: 'VERIFIED', reason: null }
  }
  const metrics = {
    companyName: statusFor(profile?.companyName),
    exchange: statusFor(profile?.exchange),
    country: statusFor(profile?.country),
    currency: statusFor(profile?.currency),
    industry: statusFor(profile?.industry),
    sector: statusFor(profile?.sector),
    description: statusFor(profile?.description),
    ipoDate: statusFor(profile?.ipo),
    currentPrice: statusFor(quote?.price),
    marketCap: statusFor(fundamentals?.canonicalMarketCap?.value ?? fundamentals?.marketCap),
    week52High: statusFor(fundamentals?.week52High),
    week52Low: statusFor(fundamentals?.week52Low),
    trailingPE: statusFor(fundamentals?.trailingPe),
    forwardPE: { status: fundamentals?.forwardPe == null ? 'UNAVAILABLE' : 'ESTIMATED', reason: fundamentals?.forwardPe == null ? 'The forecast EPS horizon is not verifiable.' : null },
    peg: { status: fundamentals?.peg == null ? 'UNAVAILABLE' : 'ESTIMATED', reason: fundamentals?.peg == null ? 'Comparable annual EPS estimates are unavailable.' : null },
    epsGrowth: fundamentals?.epsGrowth == null
      ? { status: fundamentals?.dataUnavailableReasons?.epsGrowth ? 'AMBIGUOUS' : 'UNAVAILABLE', reason: fundamentals?.dataUnavailableReasons?.epsGrowth ?? 'Historical EPS growth is unavailable.' }
      : { status: 'CALCULATED', reason: null },
    epsCagr: fundamentals?.epsGrowth3Y == null
      ? { status: fundamentals?.dataUnavailableReasons?.epsGrowth3Y ? 'AMBIGUOUS' : 'UNAVAILABLE', reason: fundamentals?.dataUnavailableReasons?.epsGrowth3Y ?? 'Historical EPS CAGR is unavailable.' }
      : { status: 'CALCULATED', reason: null },
    revenueAnnual: statusFor(Array.isArray(annualFinancials) && annualFinancials.some((row) => row?.revenue != null) ? 1 : null),
    annualEPS: statusFor(Array.isArray(annualFinancials) && annualFinancials.some((row) => row?.dilutedEPS != null) ? 1 : null),
    earningsActual: statusFor(earnings?.epsActual),
    earningsEstimate: statusFor(earnings?.epsEstimate),
    recommendationTrend: statusFor(analyst?.recommendationConsensus?.length ? 1 : null),
    priceTarget: statusFor(analyst?.priceTarget?.data),
    annualEPSEstimates: { status: analyst?.epsAnnual?.status ?? 'UNAVAILABLE', reason: analyst?.epsAnnual?.reason ?? null },
    annualRevenueEstimates: { status: analyst?.revenueAnnual?.status ?? 'UNAVAILABLE', reason: analyst?.revenueAnnual?.reason ?? null },
    splitHistory: { status: corpActions?.splits?.status ?? analyst?.splits?.status ?? 'UNAVAILABLE', reason: analyst?.splits?.reason ?? null },
  }
  const counts = Object.fromEntries(['VERIFIED','CROSS_CHECKED','SINGLE_SOURCE','CALCULATED','ESTIMATED','AMBIGUOUS','DISPUTED','UNAVAILABLE','PLAN_RESTRICTED','PROVIDER_ERROR'].map((status) => [
    `${status.charAt(0)}${status.slice(1).toLowerCase()}Count`,
    Object.values(metrics).filter((item) => item.status === status).length,
  ]))
  const requiredMetricCount = Object.keys(metrics).length
  const unresolvedMetrics = Object.entries(metrics).filter(([, item]) => item.status !== 'VERIFIED'
    && item.status !== 'CROSS_CHECKED'
    && item.status !== 'SINGLE_SOURCE'
    && item.status !== 'CALCULATED').map(([metric, item]) => ({
      metric,
      status: item.status,
      reason: item.reason,
    }))
  return { requiredMetricCount, ...counts, unresolvedMetrics, metrics }
}
