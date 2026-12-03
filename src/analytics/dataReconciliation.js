export const DATA_TOLERANCES = Object.freeze({
  currentPrice: 0.005,
  marketCap: 0.03,
  annualRevenue: 0.0025,
  annualNetIncome: 0.0025,
  annualEPS: 0.01,
  sharesOutstanding: 0.02,
  trailingPE: 0.05,
  dividendYield: 0.05,
})

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function reconcileCandidates(metricId, candidates = [], authoritySource = null) {
  const valid = candidates.filter((candidate) => {
    const value = finite(candidate?.normalizedValue ?? candidate?.value)
    return candidate && value !== null && candidate.status !== 'AMBIGUOUS' && candidate.status !== 'DISPUTED'
  })
  if (valid.length === 0) {
    return { value: null, status: 'UNAVAILABLE', candidates, reason: 'No valid comparable candidate is available.' }
  }
  const tolerance = DATA_TOLERANCES[metricId] ?? null
  if (!tolerance) {
    const authoritative = valid.find((candidate) => candidate.source === authoritySource) ?? valid[0]
    return { value: finite(authoritative.normalizedValue ?? authoritative.value), status: valid.length > 1 ? 'CROSS_CHECKED' : 'SINGLE_SOURCE', candidates }
  }
  const selected = valid.find((candidate) => candidate.source === authoritySource) ?? valid[0]
  const selectedValue = finite(selected.normalizedValue ?? selected.value)
  const outside = valid.filter((candidate) => candidate !== selected).filter((candidate) => {
    const candidateValue = finite(candidate.normalizedValue ?? candidate.value)
    if (candidateValue === null || selectedValue === null) return false
    return Math.abs(candidateValue - selectedValue) / Math.max(Math.abs(selectedValue), 1) > tolerance
  })
  if (outside.length > 0) {
    return { value: selectedValue, status: 'DISPUTED', candidates, reason: 'Comparable sources disagree beyond the configured tolerance.' }
  }
  return {
    value: selectedValue,
    status: valid.length > 1 ? 'CROSS_CHECKED' : 'SINGLE_SOURCE',
    candidates,
  }
}
