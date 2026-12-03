// Candidate tags are ordered by precedence per concept and are never summed across aliases.
const SEC_TAGS = Object.freeze({
  revenue: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'Revenues'],
  costOfRevenue: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold'],
  grossProfit: ['GrossProfit'],
  operatingIncome: ['OperatingIncomeLoss'],
  pretaxIncome: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNonrecurring',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxes', 'PretaxIncome'],
  taxExpense: ['IncomeTaxExpenseBenefit'],
  netIncome: ['NetIncomeLoss', 'ProfitLoss'],
  basicEPS: ['EarningsPerShareBasic'],
  dilutedEPS: ['EarningsPerShareDiluted'],
  cashAndEquivalents: ['CashAndCashEquivalentsAtCarryingValue'],
  shortTermInvestments: ['ShortTermInvestments', 'AvailableForSaleSecuritiesCurrent', 'MarketableSecuritiesCurrent'],
  currentAssets: ['AssetsCurrent'],
  currentLiabilities: ['LiabilitiesCurrent'],
  totalAssets: ['Assets'],
  totalLiabilities: ['Liabilities'],
  shortTermDebt: ['ShortTermBorrowings', 'ShortTermDebt', 'ShortTermDebtCurrent', 'CommercialPaper', 'DebtCurrent'],
  currentPortionLongTermDebt: ['LongTermDebtCurrent', 'CurrentPortionOfLongTermDebt', 'LongTermDebtAndFinanceLeaseObligationsCurrent'],
  longTermDebt: [
    'LongTermDebtNoncurrent',
    'DebtNoncurrent',
    'LongTermDebtAndFinanceLeaseObligationsNoncurrent',
    'LongTermDebtAndCapitalLeaseObligations',
  ],
  totalDebt: [
    'LongTermDebtAndFinanceLeaseObligations',
    'DebtAndFinanceLeaseObligations',
    'Debt',
  ],
  shareholdersEquity: ['StockholdersEquity'],
  sharesOutstanding: ['EntityCommonStockSharesOutstanding'],
  operatingCashFlow: ['NetCashProvidedByUsedInOperatingActivities'],
  capitalExpenditure: [
    'PaymentsToAcquirePropertyPlantAndEquipment',
    'PaymentsForPropertyPlantAndEquipment',
    'PurchaseOfPropertyPlantAndEquipment',
    'PurchasesOfPlantPropertyAndEquipment',
    'PaymentsToPurchasePropertyPlantAndEquipment',
    'PaymentsToAcquireProductiveAssets',
    'PaymentsToAcquirePropertyPlantAndEquipmentAndIntangibleAssets',
    'CapitalExpenditures',
  ],
  dividendsPaid: ['PaymentsOfDividendsCommonStock'],
  shareRepurchases: ['PaymentsForRepurchaseOfCommonStock', 'PaymentsForRepurchaseOfEquity'],
})

const AMOUNT_KEYS = new Set([
  'revenue', 'costOfRevenue', 'grossProfit', 'operatingIncome', 'pretaxIncome', 'taxExpense', 'netIncome',
  'cashAndEquivalents', 'shortTermInvestments', 'currentAssets', 'currentLiabilities',
  'totalAssets', 'totalLiabilities', 'shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'totalDebt', 'shareholdersEquity',
  'operatingCashFlow', 'capitalExpenditure', 'dividendsPaid', 'shareRepurchases',
])
const EPS_KEYS = new Set(['basicEPS', 'dilutedEPS'])
const STATEMENT_KEYS = Object.keys(SEC_TAGS)

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
}
function durationDays(fact) {
  if (!validDate(fact?.start) || !validDate(fact?.end)) return null
  return Math.round((Date.parse(`${fact.end}T00:00:00Z`) - Date.parse(`${fact.start}T00:00:00Z`)) / 86_400_000) + 1
}

function periodQuarter(fact) {
  const fp = String(fact?.fp ?? '').toUpperCase()
  const explicit = fp.match(/^Q([1-4])$/)?.[1]
  if (explicit) return Number(explicit)
  const end = validDate(fact?.end) ? new Date(`${fact.end}T00:00:00Z`) : null
  return end ? Math.ceil((end.getUTCMonth() + 1) / 3) : null
}

function filedRank(fact) {
  return `${fact?.filed ?? ''}:${fact?.accn ?? ''}`
}

function newestFacts(facts) {
  const grouped = new Map()
  for (const fact of facts) {
    const key = `${fact.fy ?? ''}|${fact.fp ?? ''}|${fact.start ?? ''}|${fact.end ?? ''}|${fact.form ?? ''}|${fact.unit ?? ''}|${fact.tag ?? ''}`
    if (!grouped.has(key)) grouped.set(key, new Map())
    const rank = filedRank(fact)
    const filing = grouped.get(key)
    if (!filing.has(rank)) filing.set(rank, [])
    filing.get(rank).push(fact)
  }
  const selectedByTag = []
  for (const filings of grouped.values()) {
    const newestRank = [...filings.keys()].sort().at(-1)
    const duplicates = filings.get(newestRank)
    if (new Set(duplicates.map((fact) => fact.val)).size === 1) selectedByTag.push(duplicates[0])
  }
  const byPeriod = new Map()
  for (const fact of selectedByTag) {
    const key = `${fact.fy ?? ''}|${fact.fp ?? ''}|${fact.start ?? ''}|${fact.end ?? ''}|${fact.form ?? ''}|${fact.unit ?? ''}`
    const existing = byPeriod.get(key)
    if (!existing || fact.tagPriority < existing.tagPriority) byPeriod.set(key, fact)
  }
  const selected = [...byPeriod.values()]
  return selected
}

function getConceptFacts(companyFacts, conceptKey) {
  const tags = SEC_TAGS[conceptKey]
  const taxonomies = [
    ['us-gaap', companyFacts?.facts?.['us-gaap'] ?? {}],
    ['dei', companyFacts?.facts?.dei ?? {}],
  ]
  const normalized = []
  for (const [tagPriority, tag] of tags.entries()) {
    for (const [taxonomyName, taxonomy] of taxonomies) {
      if (conceptKey === 'grossProfit' && taxonomyName !== 'us-gaap') continue
      if (tagPriority > 0 && conceptKey === 'grossProfit') continue
      const concept = taxonomy[tag]
      if (!concept?.units || typeof concept.units !== 'object') continue
      const desiredCurrency = AMOUNT_KEYS.has(conceptKey) ? 'USD'
        : EPS_KEYS.has(conceptKey) ? 'USD/shares'
          : conceptKey === 'sharesOutstanding' ? 'shares'
            : null
      const units = Object.keys(concept.units)
      const unit = units.find((candidate) => candidate.toLowerCase() === desiredCurrency?.toLowerCase())
        ?? (desiredCurrency === 'USD/shares'
          ? units.find((candidate) => candidate.toLowerCase().includes('usd') && candidate.toLowerCase().includes('share'))
          : desiredCurrency === 'shares'
            ? units.find((candidate) => candidate.toLowerCase() === 'shares')
            : null)
      if (!unit) continue
      normalized.push(...concept.units[unit]
        .filter((fact) => Number.isFinite(fact?.val) && validDate(fact?.end))
        .map((fact) => ({
          ...fact,
          value: fact.val,
          taxonomy: taxonomyName,
          currency: AMOUNT_KEYS.has(conceptKey) || EPS_KEYS.has(conceptKey) ? unit.split('/')[0].trim() : null,
          tag,
          tagPriority,
          unit,
        })))
    }
  }
  return newestFacts(normalized)
}

function provenance(fact, directOrCalculated = 'direct', derivedFrom = []) {
  return {
    concept: fact?.tag ?? null,
    taxonomy: fact?.taxonomy ?? null,
    form: fact?.form ?? null,
    filedAt: fact?.filed ?? null,
    periodEnd: fact?.end ?? null,
    periodStart: fact?.start ?? null,
    fiscalYear: fact?.fy ?? null,
    fiscalPeriod: fact?.fp ?? null,
    frame: fact?.frame ?? null,
    accessionNumber: fact?.accn ?? null,
    currency: fact?.currency ?? null,
    unit: fact?.unit ?? null,
    directOrCalculated,
    derivedFrom,
  }
}

function calculatedGrossProfit(revenue, costOfRevenue) {
  if (!revenue || !costOfRevenue || revenue.unit !== costOfRevenue.unit
    || revenue.fy !== costOfRevenue.fy || revenue.fp !== costOfRevenue.fp
    || revenue.start !== costOfRevenue.start || revenue.end !== costOfRevenue.end) return null
  return {
    ...revenue,
    value: revenue.value - costOfRevenue.value,
    directOrCalculated: 'calculated',
    derivedFrom: [revenue, costOfRevenue].map((fact) => ({
      form: fact.form,
      periodEnd: fact.end,
      accessionNumber: fact.accn,
    })),
  }
}

function latestForPeriod(facts, predicate) {
  const eligible = facts.filter(predicate).sort((left, right) => filedRank(right).localeCompare(filedRank(left)))
  return eligible[0] ?? null
}

function annualFact(facts, fiscalYear, periodEnd = null, periodStart = null) {
  const eligible = facts.filter((fact) => {
    const days = durationDays(fact)
    const endYear = validDate(fact.end) ? Number(fact.end.slice(0, 4)) : null
    const fiscalPeriod = String(fact.fp ?? '').trim().toUpperCase()
    return /^10-K\/?A?$/i.test(fact.form ?? '')
      && Number(fact.fy) === fiscalYear
      && (fiscalPeriod === '' || fiscalPeriod === 'FY')
      && (!periodEnd || fact.end === periodEnd)
      && (!periodStart || fact.start === periodStart)
      && days !== null
      && days >= 330
      && days <= 380
      && endYear !== null
      && Math.abs(fiscalYear - endYear) <= 1
  })
  eligible.sort((left, right) => {
    const leftDays = durationDays(left)
    const rightDays = durationDays(right)
    const leftDistance = leftDays === null ? Number.POSITIVE_INFINITY : Math.abs(leftDays - 365)
    const rightDistance = rightDays === null ? Number.POSITIVE_INFINITY : Math.abs(rightDays - 365)
    if (leftDistance !== rightDistance) return leftDistance - rightDistance
    const leftEnd = left.end ?? ''
    const rightEnd = right.end ?? ''
    if (leftEnd !== rightEnd) return rightEnd.localeCompare(leftEnd)
    return filedRank(right).localeCompare(filedRank(left))
  })
  return eligible[0] ?? null
}

function quarterFact(facts, fiscalYear, quarter, { ytd = false, periodEnd = null } = {}) {
  return latestForPeriod(facts, (fact) => {
    const days = durationDays(fact)
    const formMatches = /^10-Q\/?A?$/i.test(fact.form ?? '')
    if (!formMatches || Number(fact.fy) !== fiscalYear || periodQuarter(fact) !== quarter || days === null
      || (periodEnd && fact.end !== periodEnd)) return false
    if (ytd) return quarter === 2 ? days >= 130 && days <= 200 : quarter === 3 && days >= 200 && days <= 300
    return days >= 70 && days <= 105
  })
}

function instantFact(facts, fiscalYear, quarter, periodEnd) {
  return latestForPeriod(facts, (fact) => {
    const form = String(fact.form ?? '').toUpperCase()
    const isEligible = form === '10-K' || form === '10-K/A' || form === '10-Q' || form === '10-Q/A'
    return isEligible
      && fact.end === periodEnd
      && Number(fact.fy) === fiscalYear
      && !validDate(fact.start)
  })
}

function makeRow({ fiscalYear, fiscalQuarter, periodType, periodEnd, factsByKey, calculated = false }) {
  const selectedFacts = { ...factsByKey }
  if (!selectedFacts.grossProfit) {
    const calculatedGross = calculatedGrossProfit(selectedFacts.revenue, selectedFacts.costOfRevenue)
    if (calculatedGross) selectedFacts.grossProfit = calculatedGross
  }
  const gross = selectedFacts.grossProfit
  const revenue = selectedFacts.revenue
  const operating = selectedFacts.operatingIncome
  if (gross) {
    const contradictory = (revenue && gross.value > revenue.value)
      || (operating && Number.isFinite(operating.value) && operating.value > 0
        && gross.value <= operating.value)
    if (contradictory) {
      selectedFacts.grossProfit = null
      selectedFacts.grossProfitRejectedReason = 'Gross profit concept was semantically contradictory to revenue or operating income.'
    }
  }
  const row = {
    fiscalYear,
    fiscalQuarter,
    periodType,
    periodStart: null,
    periodEnd,
    filedAt: null,
    form: null,
    accessionNumber: null,
    issuerFiscalYear: fiscalYear,
    issuerFiscalPeriod: fiscalQuarter ? `Q${fiscalQuarter}` : 'FY',
    fiscalYearStatus: 'reported',
    currency: 'USD',
    values: {},
    sources: {},
  }
  const provenanceFacts = []
  for (const key of STATEMENT_KEYS) {
    const fact = selectedFacts[key] ?? null
    row.values[key] = fact ? fact.value : null
    if (fact) {
      provenanceFacts.push(fact)
      row.sources[key] = provenance(fact, fact.directOrCalculated ?? 'direct', fact.derivedFrom ?? [])
      if (key === 'dilutedEPS') {
        row.sources[key].splitComparable = false
        row.sources[key].comparabilityStatus = 'ambiguous'
        row.sources[key].comparabilityReason = 'Historical EPS values are not confirmed as stock-split comparable.'
      }
      if (key === 'capitalExpenditure') {
        row.sources[key].reportedSign = fact.value < 0 ? 'negative' : fact.value > 0 ? 'positive' : 'zero'
        row.sources[key].normalizedMagnitude = Math.abs(fact.value)
      }
      if (!row.periodStart && fact.start) row.periodStart = fact.start
    }
  }
  const cash = selectedFacts.cashAndEquivalents?.value
  const investments = selectedFacts.shortTermInvestments?.value
  row.values.totalCash = cash !== undefined && investments !== undefined ? cash + investments : null
  const debtComponents = [
    selectedFacts.shortTermDebt,
    selectedFacts.currentPortionLongTermDebt,
    selectedFacts.longTermDebt,
  ]
  const uniqueDebtComponents = debtComponents.filter(Boolean)
  const debtComponentsPresent = Boolean(
    selectedFacts.currentPortionLongTermDebt
    && selectedFacts.longTermDebt,
  )
  row.values.totalDebt = selectedFacts.totalDebt?.value
    ?? (debtComponentsPresent
      ? uniqueDebtComponents.reduce((sum, fact) => sum + fact.value, 0)
      : null)
  if (selectedFacts.totalDebt?.tag && /Net/i.test(selectedFacts.totalDebt.tag)) {
    row.sources.totalDebt = provenance(selectedFacts.totalDebt, 'direct')
    row.sources.totalDebt.debtClassification = 'net'
  } else if (Number.isFinite(row.values.totalDebt)) {
    row.sources.totalDebt = row.sources.totalDebt ?? provenance(selectedFacts.totalDebt, 'direct')
    row.sources.totalDebt.debtClassification = selectedFacts.totalDebt ? 'declared' : 'gross'
  }
  row.values.cash = selectedFacts.cashAndEquivalents?.value ?? null
  if (selectedFacts.cashAndEquivalents) {
    row.sources.cash = provenance(selectedFacts.cashAndEquivalents, 'direct')
  }
  if (row.values.totalCash !== null) {
    row.sources.totalCash = provenance(selectedFacts.cashAndEquivalents, 'calculated', [
      provenance(selectedFacts.cashAndEquivalents),
      provenance(selectedFacts.shortTermInvestments),
    ])
  }
  if (!selectedFacts.totalDebt && debtComponentsPresent) {
    row.sources.totalDebt = provenance(uniqueDebtComponents[0], 'calculated',
      uniqueDebtComponents.map((fact) => provenance(fact)))
  }
  if (provenanceFacts.length) {
    const latest = [...provenanceFacts].sort((a, b) => filedRank(b).localeCompare(filedRank(a)))[0]
    row.filedAt = latest.filed ?? null
    row.form = latest.form ?? null
    row.accessionNumber = latest.accn ?? null
  }
  row.unavailableReasons = Object.fromEntries(STATEMENT_KEYS
    .filter((key) => !Number.isFinite(row.values[key]))
    .map((key) => [key, 'No compatible SEC XBRL concept was reported for this filing period.']))
  if (selectedFacts.grossProfitRejectedReason) {
    row.unavailableReasons.grossProfit = selectedFacts.grossProfitRejectedReason
  } else if (!Number.isFinite(row.values.grossProfit)) {
    row.unavailableReasons.grossProfit = 'No validated consolidated gross-profit concept available.'
  }
  row.directOrCalculated = calculated ? 'calculated' : 'direct'
  return row
}

function deriveValue(current, subtract, periodEnd) {
  if (!current || !subtract || current.unit !== subtract.unit || current.end === subtract.end) return null
  if (current.fy !== subtract.fy || current.start !== subtract.start || current.end <= subtract.end) return null
  const result = {
    ...current,
    value: current.value - subtract.value,
    end: periodEnd ?? current.end,
    start: validDate(subtract.end)
      ? new Date(Date.parse(`${subtract.end}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
      : current.start,
    directOrCalculated: 'calculated',
    derivedFrom: [
      { form: current.form, periodEnd: current.end, accessionNumber: current.accn },
      { form: subtract.form, periodEnd: subtract.end, accessionNumber: subtract.accn },
    ],
  }
  return result
}

function followingDay(value) {
  return validDate(value)
    ? new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
    : null
}

function calcAnnual(concepts) {
  const annualCandidates = concepts.revenue.filter((fact) =>
    /^10-K\/?A?$/i.test(fact.form ?? '')
    && Number.isInteger(Number(fact.fy))
    && durationDays(fact) >= 330
    && durationDays(fact) <= 380
    && ['FY', ''].includes(String(fact.fp ?? '').trim().toUpperCase()),
  )
  const accessionMaxEnd = new Map()
  for (const fact of annualCandidates) {
    if (!fact.accn) continue
    const current = accessionMaxEnd.get(fact.accn)
    if (!current || String(fact.end) > String(current)) accessionMaxEnd.set(fact.accn, fact.end)
  }
  const periodGroups = new Map()
  for (const fact of annualCandidates) {
    const key = `${fact.start ?? ''}|${fact.end ?? ''}`
    if (!periodGroups.has(key)) periodGroups.set(key, [])
    periodGroups.get(key).push(fact)
  }
  const buckets = []
  for (const candidates of periodGroups.values()) {
    const fiscalMappings = candidates
      .filter((fact) => fact.accn && accessionMaxEnd.get(fact.accn) === fact.end)
      .map((fact) => ({ fiscalYear: Number(fact.fy), filed: fact.filed, accession: fact.accn }))
    const mapping = [...fiscalMappings].sort((left, right) =>
      String(right.filed ?? '').localeCompare(String(left.filed ?? ''))
      || String(right.accession ?? '').localeCompare(String(left.accession ?? '')))[0] ?? null
    if (!mapping) continue
    const period = [...candidates].sort((left, right) =>
      filedRank(right).localeCompare(filedRank(left)))[0]
    buckets.push({
      fiscalYear: mapping.fiscalYear,
      periodStart: period.start ?? null,
      periodEnd: period.end,
      candidates,
    })
  }
  return buckets
    .sort((left, right) => right.fiscalYear - left.fiscalYear)
    .map((bucket) => {
      const factsByKey = {}
      for (const key of STATEMENT_KEYS) {
        const exact = concepts[key].filter((fact) =>
          /^10-K\/?A?$/i.test(fact.form ?? '')
          && fact.start === bucket.periodStart
          && fact.end === bucket.periodEnd
          && durationDays(fact) >= 330
          && durationDays(fact) <= 380,
        )
        const selected = [...exact].sort((left, right) =>
          filedRank(right).localeCompare(filedRank(left)))[0] ?? null
        if (selected) factsByKey[key] = selected
      }
      for (const key of ['cashAndEquivalents', 'shortTermInvestments', 'currentAssets', 'currentLiabilities', 'totalAssets', 'totalLiabilities', 'shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'totalDebt', 'shareholdersEquity', 'sharesOutstanding']) {
        const selected = (concepts[key] ?? []).filter((fact) =>
          /^10-K\/?A?$/i.test(fact.form ?? '')
          && fact.end === bucket.periodEnd
          && !validDate(fact.start),
        ).sort((left, right) => filedRank(right).localeCompare(filedRank(left)))[0] ?? null
        if (selected) factsByKey[key] = selected
      }
      const row = makeRow({
        fiscalYear: bucket.fiscalYear,
        fiscalQuarter: null,
        periodType: 'annual',
        periodEnd: bucket.periodEnd,
        factsByKey,
      })
      row.periodStart = bucket.periodStart
      row.sourceIdentity = {
        economicPeriod: `${bucket.periodStart ?? ''}|${bucket.periodEnd}`,
        supportingAccessionNumbers: [...new Set(bucket.candidates.map((fact) => fact.accn).filter(Boolean))],
      }
      return row
    })
}

function calcQuarterly(concepts, annualRows) {
  const quarters = new Set()
  for (const fact of concepts.revenue) {
    if (/^10-Q\/?A?$/i.test(fact.form ?? '') && Number.isInteger(Number(fact.fy))) {
      const quarter = periodQuarter(fact)
      if (quarter && durationDays(fact) >= 60 && durationDays(fact) <= 300) {
        quarters.add(`${Number(fact.fy)}:${quarter}`)
      }
    }
  }
  for (const annual of annualRows) quarters.add(`${annual.fiscalYear}:4`)
  const directByPeriod = new Map()
  const sortedKeys = [...quarters].map((key) => key.split(':').map(Number))
    .sort((left, right) => (left[0] * 10 + left[1]) - (right[0] * 10 + right[1]))
  const allRows = []

  for (const [year, quarter] of sortedKeys) {
    const factsByKey = {}
    let derived = false
    const periodFact = quarter === 4
      ? annualFact(concepts.revenue, year)
      : quarterFact(concepts.revenue, year, quarter)
        ?? (quarter > 1 ? quarterFact(concepts.revenue, year, quarter, { ytd: true }) : null)
    if (!periodFact) continue
    const periodEnd = periodFact.end
    const directRevenue = quarter === 4 ? null : quarterFact(concepts.revenue, year, quarter, { periodEnd })
    const previousRevenue = quarter === 2
      ? quarterFact(concepts.revenue, year, 1)
      : quarter === 3 ? quarterFact(concepts.revenue, year, 2, { ytd: true }) : null
    const standaloneStart = directRevenue?.start ?? followingDay(previousRevenue?.end)
    for (const key of STATEMENT_KEYS) {
      const direct = quarter === 4
        ? null
        : quarterFact(concepts[key], year, quarter, { periodEnd })
      if (direct && direct.start === standaloneStart) {
        factsByKey[key] = direct
        continue
      }
      if (EPS_KEYS.has(key) && quarter > 1) continue
      if (quarter === 2 || quarter === 3) {
        const ytd = quarterFact(concepts[key], year, quarter, { ytd: true, periodEnd })
        const previousYtd = quarter === 2
          ? quarterFact(concepts[key], year, 1)
          : quarterFact(concepts[key], year, 2, { ytd: true })
        const calculated = deriveValue(ytd, previousYtd)
        if (calculated) {
          factsByKey[key] = calculated
          derived = true
        }
      } else if (quarter === 4) {
        const annual = annualFact(concepts[key], year, periodEnd, periodFact.start)
        if (EPS_KEYS.has(key)) continue
        const q1 = directByPeriod.get(`${year}:1`)?.[key]
        const q2 = directByPeriod.get(`${year}:2`)?.[key]
        const q3 = directByPeriod.get(`${year}:3`)?.[key]
        const adjacent = (previous, next) => validDate(previous?.end) && validDate(next?.start)
          && next.start === followingDay(previous.end)
        const q4Days = annual && validDate(q3?.end)
          ? Math.round((Date.parse(`${annual.end}T00:00:00Z`) - Date.parse(`${q3.end}T00:00:00Z`)) / 86_400_000)
          : null
        if (annual && q1 && q2 && q3
          && annual.unit === q1.unit && annual.unit === q2.unit && annual.unit === q3.unit) {
          if (annual.start !== q1.start || !adjacent(q1, q2) || !adjacent(q2, q3)
            || q3.end >= annual.end || q4Days < 60 || q4Days > 105) continue
          factsByKey[key] = {
            ...annual,
            value: annual.value - q1.value - q2.value - q3.value,
            start: validDate(q3.end)
              ? new Date(Date.parse(`${q3.end}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
              : annual.start,
            directOrCalculated: 'calculated',
            derivedFrom: [annual, q1, q2, q3].map((item) => ({
              form: item.form, periodEnd: item.end, accessionNumber: item.accn,
            })),
          }
          derived = true
        }
      }
    }
    for (const key of ['cashAndEquivalents', 'shortTermInvestments', 'currentAssets', 'currentLiabilities', 'totalAssets', 'totalLiabilities', 'shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'totalDebt', 'shareholdersEquity', 'sharesOutstanding']) {
      const selected = instantFact(concepts[key], year, quarter, periodEnd)
      if (selected) factsByKey[key] = selected
    }
    const row = makeRow({ fiscalYear: year, fiscalQuarter: quarter, periodType: 'quarterly', periodEnd, factsByKey, calculated: derived })
    directByPeriod.set(`${year}:${quarter}`, factsByKey)
    allRows.push(row)
  }
  return allRows.filter((row) => row.periodEnd && Object.values(row.values).some(Number.isFinite))
    .sort((left, right) => `${right.fiscalYear}-${right.fiscalQuarter}`.localeCompare(`${left.fiscalYear}-${left.fiscalQuarter}`))
}

export function padCik(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits ? digits.padStart(10, '0') : null
}

export function normalizeSecTickerDirectory(payload) {
  const fields = Array.isArray(payload?.fields) ? payload.fields : []
  const entries = Array.isArray(payload?.data) ? payload.data : []
  const tickerIndex = fields.indexOf('ticker')
  const cikIndex = fields.indexOf('cik')
  const nameIndex = fields.indexOf('name')
  const exchangeIndex = fields.indexOf('exchange')
  if (tickerIndex >= 0 && cikIndex >= 0 && nameIndex >= 0) {
    return entries.map((row) => ({
      ticker: String(row[tickerIndex] ?? '').trim().toUpperCase(),
      cik: padCik(row[cikIndex]),
      companyName: String(row[nameIndex] ?? '').trim(),
      exchange: exchangeIndex >= 0 ? String(row[exchangeIndex] ?? '').trim() || null : null,
    })).filter((item) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(item.ticker) && item.cik && item.companyName)
  }
  return Object.values(payload ?? {}).map((item) => ({
    ticker: String(item?.ticker ?? '').trim().toUpperCase(),
    cik: padCik(item?.cik_str ?? item?.cik),
    companyName: String(item?.title ?? item?.name ?? '').trim(),
    exchange: item?.exchange ?? null,
  })).filter((item) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(item.ticker) && item.cik && item.companyName)
}

export function normalizeSecCompanyFacts(companyFacts) {
  const concepts = Object.fromEntries(STATEMENT_KEYS.map((key) => [key, getConceptFacts(companyFacts, key)]))
  const annual = calcAnnual(concepts)
  const quarterly = calcQuarterly(concepts, annual)
  return {
    annual: annual.map((row) => ({ ...row, ...row.values })),
    quarterly: quarterly.map((row) => ({ ...row, ...row.values })),
    metadata: {
      provider: 'SEC EDGAR',
      sourceType: 'reported filing',
      currency: 'USD',
      tagPrecedence: SEC_TAGS,
    },
  }
}
