export function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function canonicalCash(row = {}) {
  const cash = finiteOrNull(row.cashAndEquivalents)
  const investments = finiteOrNull(row.shortTermInvestments)
  if (cash !== null) {
    return {
      value: cash,
      metricId: 'cashAndCashEquivalents',
      label: 'Cash and cash equivalents',
      periodEnd: row.periodEnd ?? null,
      components: [{ concept: 'cashAndEquivalents', value: cash }],
      calculationMethod: 'Reported cash and cash equivalents',
      status: 'VERIFIED',
    }
  }
  if (investments !== null) return {
    value: null,
    label: 'Cash and cash equivalents',
    status: 'UNAVAILABLE',
    reason: 'Cash and cash equivalents unavailable',
  }
  return { value: null, label: 'Cash', status: 'UNAVAILABLE', reason: 'Cash inputs unavailable' }
}

export function canonicalLiquidity(row = {}) {
  const cash = finiteOrNull(row.cashAndEquivalents)
  const investments = finiteOrNull(row.shortTermInvestments)
  if (cash === null || investments === null) return {
    value: null,
    status: 'UNAVAILABLE',
    reason: `${cash === null ? 'Cash and cash equivalents unavailable' : ''}${cash === null && investments === null ? '; ' : ''}${investments === null ? 'Short-term investments unavailable' : ''}`,
    periodEnd: row.periodEnd ?? null,
  }
  const components = [
    { concept: 'cashAndEquivalents', value: cash },
    { concept: 'shortTermInvestments', value: investments },
  ]
  return {
    value: cash + investments,
    metricId: 'cashAndShortTermInvestments',
    label: 'Cash & short-term investments',
    periodEnd: row.periodEnd ?? null,
    components,
    calculationMethod: 'Cash and cash equivalents + short-term investments',
    status: 'CALCULATED',
  }
}

export function canonicalTotalDebt(row = {}) {
  const providerDebt = finiteOrNull(row.totalDebt)
  if (providerDebt !== null) return {
    value: providerDebt,
    label: 'Total Debt',
    status: 'VERIFIED',
    includesFinanceLeases: finiteOrNull(row.financeLeaseLiabilities) !== null,
    components: [{ concept: 'totalDebt', value: providerDebt }],
    calculationMethod: 'Provider/reconciled total interest-bearing debt',
  }
  const components = [
    ['shortTermDebt', 'short-term debt'],
    ['currentPortionLongTermDebt', 'current portion of long-term debt'],
    ['longTermDebt', 'long-term debt'],
  ].map(([key, label]) => ({ concept: key, label, value: finiteOrNull(row[key]) }))
  if (!components.every((item) => item.value !== null)) return {
    value: null,
    status: 'UNAVAILABLE',
    reason: 'Canonical total debt components are incomplete',
  }
  return {
    value: components.reduce((sum, item) => sum + item.value, 0),
    label: 'Total Debt',
    status: 'CALCULATED',
    includesFinanceLeases: false,
    components,
    calculationMethod: 'Short-term debt + current portion of long-term debt + long-term debt',
  }
}

export function calculateCanonicalDebtEquity(row = {}) {
  const debt = canonicalTotalDebt(row)
  const equity = finiteOrNull(row.shareholdersEquity)
  if (debt.status === 'UNAVAILABLE' || debt.value === null) return { value: null, status: 'UNAVAILABLE', reason: 'Canonical Total Debt unavailable' }
  if (equity === null) return { value: null, status: 'UNAVAILABLE', reason: 'Shareholders equity unavailable' }
  if (equity === 0) return { value: null, status: 'UNAVAILABLE', reason: 'Invalid denominator: shareholders equity is zero' }
  return { value: debt.value / equity, status: 'CALCULATED', calculationMethod: 'Canonical Total Debt / same-period Shareholders Equity', debt, equity }
}

export function calculateCanonicalNetDebt(row = {}) {
  const debt = canonicalTotalDebt(row)
  const cash = canonicalLiquidity(row)
  if (debt.value === null) return { value: null, status: 'UNAVAILABLE', reason: debt.reason ?? 'Canonical total debt unavailable' }
  if (cash.value === null) return { value: null, status: 'UNAVAILABLE', reason: cash.reason ?? 'Selected cash metric unavailable' }
  if (row.periodEnd && cash.periodEnd && row.periodEnd !== cash.periodEnd) return { value: null, status: 'UNAVAILABLE', reason: 'Period mismatch: debt and cash dates are incompatible' }
  return { value: debt.value - cash.value, status: 'CALCULATED', calculationMethod: 'Canonical Total Debt - Cash & short-term investments', debt, cash }
}

export function calculateQuickRatio(row = {}) {
  const cash = finiteOrNull(row.cashAndEquivalents)
  const investments = finiteOrNull(row.shortTermInvestments)
  const receivables = finiteOrNull(row.accountsReceivable)
  const liabilities = finiteOrNull(row.currentLiabilities)
  const missing = []
  if (cash === null) missing.push('Cash and cash equivalents unavailable')
  if (investments === null) missing.push('Short-term investments unavailable')
  if (receivables === null) missing.push('Accounts receivable unavailable')
  if (liabilities === null) missing.push('Current liabilities unavailable')
  if (missing.length) return { value: null, status: 'UNAVAILABLE', reason: missing.join('; '), components: { cash, investments, receivables, liabilities } }
  if (liabilities === 0) return { value: null, status: 'UNAVAILABLE', reason: 'Invalid denominator: current liabilities are zero', components: { cash, investments, receivables, liabilities } }
  return {
    value: (cash + investments + receivables) / liabilities,
    status: 'CALCULATED',
    calculationMethod: '(Cash and cash equivalents + short-term investments + accounts receivable) / current liabilities',
    components: { cash, investments, receivables, liabilities },
  }
}

export function calculateRoeReason(row = {}) {
  const opening = finiteOrNull(row.openingShareholdersEquity)
  const closing = finiteOrNull(row.shareholdersEquity)
  const netIncome = finiteOrNull(row.netIncome)
  if (netIncome === null) return { value: null, reason: 'Net-income period unavailable' }
  if (opening === null) return { value: null, reason: 'Opening equity unavailable' }
  if (closing === null) return { value: null, reason: 'Closing equity unavailable' }
  const denominator = (opening + closing) / 2
  if (denominator === 0) return { value: null, reason: 'Invalid denominator' }
  if (row.periodMismatch) return { value: null, reason: 'Period mismatch' }
  return { value: netIncome / denominator, reason: null }
}

export function calculateRoicReason(row = {}) {
  const operatingIncome = finiteOrNull(row.operatingIncome)
  const taxRate = finiteOrNull(row.taxRate)
  const opening = finiteOrNull(row.openingInvestedCapital)
  const closing = finiteOrNull(row.closingInvestedCapital)
  if (operatingIncome === null) return { value: null, reason: 'Operating income unavailable' }
  if (taxRate === null) return { value: null, reason: 'Defensible tax rate unavailable' }
  if (opening === null) return { value: null, reason: 'Opening invested capital unavailable' }
  if (closing === null) return { value: null, reason: 'Closing invested capital unavailable' }
  const average = (opening + closing) / 2
  if (average === 0) return { value: null, reason: 'Invalid denominator: average invested capital is zero' }
  return { value: (operatingIncome * (1 - taxRate)) / average, reason: null }
}
export function calculateYoy(current, prior) {
  if (!Number.isFinite(current) || !Number.isFinite(prior) || prior === 0) return null
  return (current - prior) / Math.abs(prior)
}

export function calculateCagr(current, prior, periods) {
  if (!Number.isFinite(current) || !Number.isFinite(prior) || prior <= 0 || current <= 0
    || !Number.isInteger(periods) || periods <= 0) return null
  return Math.pow(current / prior, 1 / periods) - 1
}

function compatibleSource(left, right, key) {
  const leftSource = left?.sources?.[key]
  const rightSource = right?.sources?.[key]
  if (leftSource?.currency && rightSource?.currency && leftSource.currency !== rightSource.currency) return false
  if (leftSource?.unit && rightSource?.unit && leftSource.unit !== rightSource.unit) return false
  if (['operatingCashFlow', 'capitalExpenditure'].includes(key)
    && leftSource?.concept && rightSource?.concept && leftSource.concept !== rightSource.concept) return false
  if (key === 'dilutedEPS' && (
    leftSource?.splitComparable !== true
    || rightSource?.splitComparable !== true
  )) return false
  return !left?.currency || !right?.currency || left.currency === right.currency
}

function compatibleInputs(row, leftKey, rightKey) {
  const left = row?.sources?.[leftKey]
  const right = row?.sources?.[rightKey]
  if (left?.currency && right?.currency && left.currency !== right.currency) return false
  if (left?.unit && right?.unit && left.unit !== right.unit) return false
  return true
}

export function calculateFinancialMetrics(periods = []) {
  const rows = periods
    .filter((row) => row && typeof row === 'object')
    .map((row) => {
      const operatingCashFlow = finiteOrNull(row.operatingCashFlow)
      const capitalExpenditure = finiteOrNull(row.capitalExpenditure)
      const inputsCompatible = compatibleInputs(row, 'operatingCashFlow', 'capitalExpenditure')
      const freeCashFlow = operatingCashFlow !== null && capitalExpenditure !== null && inputsCompatible
        ? operatingCashFlow - Math.abs(capitalExpenditure)
        : (operatingCashFlow === null && capitalExpenditure === null)
          || (!row.sources?.operatingCashFlow && !row.sources?.capitalExpenditure)
          || (row.sources?.freeCashFlow && (operatingCashFlow === null || capitalExpenditure === null))
          ? finiteOrNull(row.freeCashFlow)
          : null
      const operatingCashFlowSource = row.sources?.operatingCashFlow
      const capitalExpenditureSource = row.sources?.capitalExpenditure
      const freeCashFlowSource = freeCashFlow !== null && operatingCashFlowSource && capitalExpenditureSource
        ? {
            ...operatingCashFlowSource,
            directOrCalculated: 'calculated',
            derivedFrom: [operatingCashFlowSource, capitalExpenditureSource],
          }
        : row.sources?.freeCashFlow ?? null
      const revenue = finiteOrNull(row.revenue)
      const grossProfit = finiteOrNull(row.grossProfit)
      const operatingIncome = finiteOrNull(row.operatingIncome)
      const pretaxIncome = finiteOrNull(row.pretaxIncome)
      const taxExpense = finiteOrNull(row.taxExpense)
      const netIncome = finiteOrNull(row.netIncome)
      const totalDebt = finiteOrNull(row.totalDebt)
      const shareholdersEquity = finiteOrNull(row.shareholdersEquity)
      const currentAssets = finiteOrNull(row.currentAssets)
      const currentLiabilities = finiteOrNull(row.currentLiabilities)
      const canonicalDebt = canonicalTotalDebt(row)
      const canonicalLiquidityResult = canonicalLiquidity(row)
      const effectiveCash = canonicalLiquidityResult.value
      const debtEquityResult = calculateCanonicalDebtEquity({ ...row, totalDebt: canonicalDebt.value })
      const netDebtResult = calculateCanonicalNetDebt({ ...row, totalDebt: canonicalDebt.value })
      const quickRatioResult = calculateQuickRatio(row)
      return {
        ...row,
        sources: freeCashFlowSource ? { ...row.sources, freeCashFlow: freeCashFlowSource } : row.sources,
        freeCashFlow,
        grossMargin: revenue !== null && revenue !== 0 && grossProfit !== null
          && compatibleInputs(row, 'revenue', 'grossProfit') ? grossProfit / revenue : null,
        operatingMargin: revenue !== null && revenue !== 0 && operatingIncome !== null
          && compatibleInputs(row, 'revenue', 'operatingIncome') ? operatingIncome / revenue : null,
        netMargin: revenue !== null && revenue !== 0 && netIncome !== null
          && compatibleInputs(row, 'revenue', 'netIncome') ? netIncome / revenue : null,
        netDebt: netDebtResult.status === 'CALCULATED' ? netDebtResult.value : null,
        netDebtStatus: netDebtResult.status,
        netDebtReason: netDebtResult.reason ?? null,
        canonicalDebt,
        cashAndShortTermInvestments: canonicalLiquidityResult,
        currentRatio: currentAssets !== null && currentLiabilities !== null && currentLiabilities !== 0
          && compatibleInputs(row, 'currentAssets', 'currentLiabilities')
          ? currentAssets / currentLiabilities : null,
        quickRatio: quickRatioResult.status === 'CALCULATED' ? quickRatioResult.value : null,
        quickRatioCalculation: quickRatioResult,
        debtEquity: debtEquityResult.status === 'CALCULATED' ? debtEquityResult.value : null,
        debtEquityReason: debtEquityResult.reason ?? null,
        fcfMargin: freeCashFlow !== null && revenue !== null && revenue !== 0
          && compatibleInputs(row, 'operatingCashFlow', 'revenue')
          ? freeCashFlow / revenue : null,
        effectiveTaxRate: taxExpense !== null && pretaxIncome !== null
          && pretaxIncome !== 0 && taxExpense >= 0
          ? taxExpense / pretaxIncome : null,
        investedCapital: totalDebt !== null && shareholdersEquity !== null && effectiveCash !== null
          && compatibleInputs(row, 'totalDebt', 'shareholdersEquity')
          ? totalDebt + shareholdersEquity - effectiveCash : null,
        cashConversion: operatingCashFlow !== null && netIncome !== null && netIncome > 0
          && compatibleInputs(row, 'operatingCashFlow', 'netIncome')
          ? operatingCashFlow / netIncome : null,
      }
    })

  return rows.sort((left, right) => {
    if (Number.isInteger(left.fiscalYear) && Number.isInteger(right.fiscalYear)) {
      if (left.periodType !== right.periodType) return String(left.periodType).localeCompare(String(right.periodType))
      if (Number.isInteger(left.fiscalQuarter) && Number.isInteger(right.fiscalQuarter)) {
        return (right.fiscalYear * 10 + right.fiscalQuarter) - (left.fiscalYear * 10 + left.fiscalQuarter)
      }
      return right.fiscalYear - left.fiscalYear
    }
    return String(right.periodEnd || '').localeCompare(String(left.periodEnd || ''))
  })
}

export function compareComparablePeriods(periods = [], periodType = 'annual') {
  const matching = calculateFinancialMetrics(periods).filter((row) => row.periodType === periodType)
  return matching.map((row, index) => {
    const prior = periodType === 'quarterly'
      ? matching.find((candidate) => candidate.fiscalYear === row.fiscalYear - 1
        && candidate.fiscalQuarter === row.fiscalQuarter) ?? null
      : matching.find((candidate) => candidate.fiscalYear === row.fiscalYear - 1) ?? null
    let previousQuarter = null
    if (periodType === 'quarterly') {
      if (row.fiscalQuarter > 1) {
        previousQuarter = matching.find((candidate) => candidate.fiscalYear === row.fiscalYear
          && candidate.fiscalQuarter === row.fiscalQuarter - 1) ?? null
      } else {
        previousQuarter = matching.find((candidate) => candidate.fiscalYear === row.fiscalYear - 1
          && candidate.fiscalQuarter === 4) ?? null
      }
    } else if (index + 1 < matching.length) {
      previousQuarter = matching[index + 1]
    }
    const keys = [
      ['revenue', 'revenue'],
      ['grossProfit', 'grossProfit'],
      ['operatingIncome', 'operatingIncome'],
      ['netIncome', 'netIncome'],
      ['dilutedEPS', 'dilutedEPS'],
      ['operatingCashFlow', 'operatingCashFlow'],
      ['freeCashFlow', 'freeCashFlow'],
    ]
    const yoy = Object.fromEntries(keys.map(([key]) => [
      `${key}Yoy`,
      prior && compatibleSource(row, prior, key)
        ? calculateYoy(finiteOrNull(row[key]), finiteOrNull(prior[key]))
        : null,
    ]))
    const cagr = {}
    if (periodType === 'annual') {
      for (const [key] of keys) {
        for (const years of [3, 5]) {
          const base = matching.find((candidate) => candidate.fiscalYear === row.fiscalYear - years)
          cagr[`${key}Cagr${years}Y`] = base && compatibleSource(row, base, key)
            ? calculateCagr(finiteOrNull(row[key]), finiteOrNull(base[key]), years)
            : null
        }
      }
    }
    return { ...row, priorComparable: prior, previousQuarter, ...yoy, ...cagr }
  })
}

export function calculateTtmMetrics(periods = []) {
  const quarterly = calculateFinancialMetrics(periods)
    .filter((row) => row.periodType === 'quarterly' && Number.isInteger(row.fiscalYear) && Number.isInteger(row.fiscalQuarter))
  const hasPeriodEnds = quarterly.length > 0 && quarterly.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(String(row.periodEnd ?? '')))
  quarterly.sort((left, right) => hasPeriodEnds
    ? String(left.periodEnd).localeCompare(String(right.periodEnd))
    : (left.fiscalYear * 10 + left.fiscalQuarter) - (right.fiscalYear * 10 + right.fiscalQuarter))
  const latest = quarterly.slice(-4)
  if (latest.length !== 4) return null
  if (latest.some((row) => !/^\d{4}-\d{2}-\d{2}$/.test(String(row.periodEnd ?? '')))) return null
  const latestEnds = latest.map((row) => Date.parse(`${row.periodEnd}T00:00:00Z`))
  if (latestEnds.some((value, index) => index > 0
    && (Math.round((value - latestEnds[index - 1]) / 86_400_000) < 70
      || Math.round((value - latestEnds[index - 1]) / 86_400_000) > 105))) return null
  const quarterNumbers = latest.map((row) => row.fiscalYear * 4 + row.fiscalQuarter)
  if (quarterNumbers.some((value, index) => index > 0 && value !== quarterNumbers[index - 1] + 1)) return null

  const metricKeys = [
    ['revenue', 'revenueTtm'],
    ['grossProfit', 'grossProfitTtm'],
    ['operatingIncome', 'operatingIncomeTtm'],
    ['pretaxIncome', 'pretaxIncomeTtm'],
    ['taxExpense', 'taxExpenseTtm'],
    ['netIncome', 'netIncomeTtm'],
    ['dilutedEPS', 'dilutedEpsTtm'],
  ]
  const values = {}
  for (const [sourceKey, targetKey] of metricKeys) {
    const observations = latest.map((row) => finiteOrNull(row[sourceKey]))
    const compatible = latest.every((row, index) => index === 0 || compatibleSource(row, latest[0], sourceKey))
    values[targetKey] = compatible && observations.every((value) => value !== null)
      ? observations.reduce((sum, value) => sum + value, 0)
      : null
  }
  const cashFlowCompatible = (key) => latest.every((row, index) => (
    (index === 0 || compatibleSource(row, latest[0], key))
      && (key !== 'capitalExpenditure' || compatibleInputs(row, 'operatingCashFlow', 'capitalExpenditure'))
  ))
  const operatingCashFlows = latest.map((row) => finiteOrNull(row.operatingCashFlow))
  const capitalExpenditures = latest.map((row) => finiteOrNull(row.capitalExpenditure))
  values.operatingCashFlowTtm = cashFlowCompatible('operatingCashFlow')
    && operatingCashFlows.every((value) => value !== null)
    ? operatingCashFlows.reduce((sum, value) => sum + value, 0)
    : null
  values.capitalExpenditureTtm = cashFlowCompatible('capitalExpenditure')
    && capitalExpenditures.every((value) => value !== null)
    ? capitalExpenditures.reduce((sum, value) => sum + Math.abs(value), 0)
    : null
  values.freeCashFlowTtm = values.operatingCashFlowTtm !== null && values.capitalExpenditureTtm !== null
    ? values.operatingCashFlowTtm - values.capitalExpenditureTtm
    : null
  const firstQuarterStart = latest[0]
  const openingEquity = quarterly.find((row) => (
    row.fiscalYear * 4 + row.fiscalQuarter === firstQuarterStart.fiscalYear * 4 + firstQuarterStart.fiscalQuarter - 1
  ))
  const closingEquity = latest.at(-1)
  values.roeTtm = values.netIncomeTtm !== null
    && Number.isFinite(openingEquity?.shareholdersEquity)
    && Number.isFinite(closingEquity.shareholdersEquity)
    && openingEquity.shareholdersEquity + closingEquity.shareholdersEquity !== 0
    ? values.netIncomeTtm / ((openingEquity.shareholdersEquity + closingEquity.shareholdersEquity) / 2)
    : null
  values.fcfMarginTtm = values.freeCashFlowTtm !== null && values.revenueTtm !== null && values.revenueTtm !== 0
    ? values.freeCashFlowTtm / values.revenueTtm
    : null
  values.effectiveTaxRateTtm = values.taxExpenseTtm !== null && values.pretaxIncomeTtm !== null
    && values.pretaxIncomeTtm !== 0 && values.taxExpenseTtm >= 0
    ? values.taxExpenseTtm / values.pretaxIncomeTtm
    : null
  const openingCash = openingEquity ? canonicalLiquidity(openingEquity).value : null
  const closingCash = closingEquity ? canonicalLiquidity(closingEquity).value : null
  const openingDebt = openingEquity ? canonicalTotalDebt(openingEquity).value : null
  const closingDebt = closingEquity ? canonicalTotalDebt(closingEquity).value : null
  const openingInvested = Number.isFinite(openingDebt)
    && Number.isFinite(openingEquity?.shareholdersEquity)
    && Number.isFinite(openingCash)
    ? openingDebt + openingEquity.shareholdersEquity - openingCash
    : null
  const closingInvested = Number.isFinite(closingDebt)
    && Number.isFinite(closingEquity?.shareholdersEquity)
    && Number.isFinite(closingCash)
    ? closingDebt + closingEquity.shareholdersEquity - closingCash
    : null
  const nopat = values.operatingIncomeTtm !== null && values.effectiveTaxRateTtm !== null
    ? values.operatingIncomeTtm * (1 - values.effectiveTaxRateTtm)
    : null
  const averageInvested = openingInvested !== null && closingInvested !== null
    ? (openingInvested + closingInvested) / 2
    : null
  values.nopatTtm = nopat
  values.investedCapitalAverageTtm = averageInvested
  values.roicTtm = nopat !== null && averageInvested !== null && averageInvested !== 0
    ? nopat / averageInvested
    : null
  const priorFour = quarterly.slice(-8, -4)
  if (priorFour.length === 4) {
    const priorNumbers = priorFour.map((row) => row.fiscalYear * 4 + row.fiscalQuarter)
    if (priorNumbers.every((value, index) => index === 0 || value === priorNumbers[index - 1] + 1)
      && priorFour[3].fiscalYear * 4 + priorFour[3].fiscalQuarter === latest[0].fiscalYear * 4 + latest[0].fiscalQuarter - 1) {
      for (const [sourceKey, targetKey] of [
        ['revenue', 'revenue'],
        ['operatingIncome', 'operatingIncome'],
        ['netIncome', 'netIncome'],
        ['freeCashFlow', 'freeCashFlow'],
      ]) {
        const priorValues = priorFour.map((row) => finiteOrNull(row[sourceKey]))
        const compatible = priorFour.every((row, index) => index === 0 || compatibleSource(row, priorFour[0], sourceKey))
        const priorValue = compatible && priorValues.every((value) => value !== null)
          ? priorValues.reduce((sum, value) => sum + value, 0)
          : null
        const currentValue = values[`${targetKey}Ttm`]
        values[`${targetKey}TtmYoy`] = currentValue !== null && priorValue !== null && priorValue !== 0
          ? (currentValue - priorValue) / Math.abs(priorValue)
          : null
      }
    }
  }
  return {
    ...values,
    periodEnd: latest.at(-1).periodEnd,
    periodEnds: latest.map((row) => row.periodEnd),
    currency: latest.every((row) => row.currency === latest[0].currency) ? latest[0].currency : null,
    sourceType: 'TTM calculated from reported SEC periods',
  }
}

export function calculateTtmDiagnostic(periods = []) {
  const quarterly = calculateFinancialMetrics(periods)
    .filter((row) => row.periodType === 'quarterly' && Number.isInteger(row.fiscalYear) && Number.isInteger(row.fiscalQuarter))
  const hasPeriodEnds = quarterly.length > 0 && quarterly.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(String(row.periodEnd ?? '')))
  quarterly.sort((left, right) => hasPeriodEnds
    ? String(left.periodEnd).localeCompare(String(right.periodEnd))
    : (left.fiscalYear * 10 + left.fiscalQuarter) - (right.fiscalYear * 10 + right.fiscalQuarter))
  const latest = quarterly.slice(-4)
  if (latest.length < 4) return {
    status: 'UNAVAILABLE',
    code: 'INSUFFICIENT_QUARTERS',
    requiredQuarterCount: 4,
    validQuarterCount: latest.length,
    candidatePeriods: quarterly.map((row) => row.periodEnd).filter(Boolean),
    selectedPeriods: [],
    rejectedPeriods: quarterly.map((row) => row.periodEnd).filter(Boolean),
    reason: `Only ${latest.length} of 4 comparable standalone quarters available.`,
  }
  if (latest.some((row) => !/^\d{4}-\d{2}-\d{2}$/.test(String(row.periodEnd ?? '')))) return {
    status: 'UNAVAILABLE',
    code: 'MISSING_PERIOD_END',
    requiredQuarterCount: 4,
    validQuarterCount: latest.length,
    candidatePeriods: quarterly.map((row) => row.periodEnd).filter(Boolean),
    selectedPeriods: [],
    rejectedPeriods: latest.map((row) => row.periodEnd).filter(Boolean),
    reason: 'One or more candidate quarters has no validated period end date.',
  }
  const sequenceNumbers = latest.map((row) => row.fiscalYear * 4 + row.fiscalQuarter)
  const endDates = latest.map((row) => Date.parse(`${row.periodEnd}T00:00:00Z`))
  const periodGaps = endDates.some((value, index) => {
    if (index === 0) return false
    const gapDays = Math.round((value - endDates[index - 1]) / 86_400_000)
    return gapDays < 70 || gapDays > 105
  })
  const fiscalSequence = sequenceNumbers.every((value, index) =>
    index === 0 || value === sequenceNumbers[index - 1] + 1)
  if (periodGaps || !fiscalSequence) {
    const dateGapIndex = endDates.findIndex((value, index) => index > 0
      && (Math.round((value - endDates[index - 1]) / 86_400_000) < 70
        || Math.round((value - endDates[index - 1]) / 86_400_000) > 105))
    const fiscalGapIndex = sequenceNumbers.findIndex((value, index) =>
      index > 0 && value !== sequenceNumbers[index - 1] + 1)
    const reasons = []
    if (dateGapIndex > 0) {
      const days = Math.round((endDates[dateGapIndex] - endDates[dateGapIndex - 1]) / 86_400_000)
      reasons.push(`Period gap/overlap: ${latest[dateGapIndex - 1].periodEnd} to ${latest[dateGapIndex].periodEnd} spans ${days} days; expected 70-105 days.`)
    }
    if (fiscalGapIndex > 0) {
      const previous = latest[fiscalGapIndex - 1]
      const current = latest[fiscalGapIndex]
      reasons.push(`Fiscal quarter gap/overlap: FY${previous.fiscalYear} Q${previous.fiscalQuarter} ending ${previous.periodEnd} is followed by FY${current.fiscalYear} Q${current.fiscalQuarter} ending ${current.periodEnd}; quarters must advance by one.`)
    }
    return {
      status: 'UNAVAILABLE',
      code: 'PERIOD_GAP',
      requiredQuarterCount: 4,
      validQuarterCount: latest.length,
      candidatePeriods: latest.map((row) => row.periodEnd).filter(Boolean),
      selectedPeriods: latest.map((row) => row.periodEnd).filter(Boolean),
      rejectedPeriods: [],
      reason: reasons.join(' '),
    }
  }
  const metricReasons = Object.fromEntries([
    ['operatingCashFlow', 'operating cash flow'],
    ['capitalExpenditure', 'capital expenditure'],
  ].map(([key, label]) => {
    const missing = latest.filter((row) => finiteOrNull(row[key]) === null)
    if (missing.length) {
      const missingDates = missing.map((row) => row.periodEnd).filter(Boolean).join(', ')
      const latestMissing = missing.includes(latest.at(-1))
      const reportedReason = missing
        .map((row) => row.unavailableReasons?.[key])
        .find((reason) => typeof reason === 'string' && reason.length > 0)
      const reason = latestMissing
        ? `Missing latest quarter ${latest.at(-1).periodEnd}: no compatible SEC ${label} concept was reported.`
        : `Missing ${label} in quarter(s) ${missingDates}.`
      return [key, reportedReason ? `${reason} ${reportedReason}` : reason]
    }
    const incompatibleConcept = latest.some((row, index) => index > 0
      && !compatibleSource(row, latest[0], key))
    if (incompatibleConcept) return [key, `Incompatible SEC concept, unit, or currency for ${label} across the latest four quarters.`]
    if (key === 'capitalExpenditure'
      && latest.some((row) => !compatibleInputs(row, 'operatingCashFlow', 'capitalExpenditure'))) {
      return [key, 'Incompatible SEC cash-flow concept units for capital expenditure and operating cash flow.']
    }
    return [key, null]
  }))
  return {
    status: 'AVAILABLE',
    code: null,
    requiredQuarterCount: 4,
    validQuarterCount: 4,
    candidatePeriods: quarterly.map((row) => row.periodEnd).filter(Boolean),
    selectedPeriods: latest.map((row) => row.periodEnd).filter(Boolean),
    rejectedPeriods: quarterly.slice(0, -4).map((row) => row.periodEnd).filter(Boolean),
    reason: null,
    metricReasons,
  }
}

export function enrichFundamentals(directFundamentals = {}, { periods = [] } = {}) {
  const enriched = { ...(directFundamentals ?? {}) }
  enriched.calculatedFields = []
  enriched.dataSources = { ...(directFundamentals?.dataSources ?? {}) }
  enriched.dataUnavailableReasons = { ...(directFundamentals?.dataUnavailableReasons ?? {}) }
  const secPeriods = periods.filter((row) => row?.sources && Object.values(row.sources).some((source) => source?.form?.startsWith('10-')))
  const latestBalanceSheet = secPeriods
    .filter((row) => row?.periodEnd && [
      'cashAndEquivalents', 'shortTermInvestments', 'totalDebt', 'shortTermDebt',
      'currentPortionLongTermDebt', 'longTermDebt', 'shareholdersEquity',
      'currentAssets', 'currentLiabilities',
    ].some((key) => finiteOrNull(row[key]) !== null))
    .sort((left, right) => String(right.periodEnd).localeCompare(String(left.periodEnd))
      || (right.periodType === 'quarterly') - (left.periodType === 'quarterly'))[0] ?? null
  const balanceSheetMetrics = latestBalanceSheet
    ? calculateFinancialMetrics([latestBalanceSheet])[0]
    : null
  const ttm = calculateTtmMetrics(secPeriods)
  const ttmDiagnostic = calculateTtmDiagnostic(secPeriods)
  const secAnnual = compareComparablePeriods(secPeriods, 'annual')
  const secQuarterly = compareComparablePeriods(secPeriods, 'quarterly')
  const latestSecAnnual = secAnnual[0] ?? null
  const latestSecQuarter = secQuarterly[0] ?? null
  if (ttm) {
    enriched.ttm = ttm
    for (const key of ['revenueTtm', 'grossProfitTtm', 'operatingIncomeTtm', 'pretaxIncomeTtm', 'taxExpenseTtm', 'netIncomeTtm', 'dilutedEpsTtm', 'operatingCashFlowTtm', 'capitalExpenditureTtm', 'freeCashFlowTtm', 'fcfMarginTtm', 'effectiveTaxRateTtm', 'roicTtm']) {
      if (Number.isFinite(ttm[key])) enriched.calculatedFields.push(key)
    }
  }
  enriched.ttmDiagnostic = ttmDiagnostic
  if (secPeriods.length) {
    const chainReason = ttmDiagnostic.reason ?? 'Four compatible SEC-reported quarters are unavailable.'
    const operatingCashFlowReason = ttmDiagnostic.metricReasons?.operatingCashFlow ?? chainReason
    const capitalExpenditureReason = ttmDiagnostic.metricReasons?.capitalExpenditure ?? chainReason
    enriched.operatingCashFlow = finiteOrNull(ttm?.operatingCashFlowTtm)
    enriched.capitalExpenditure = finiteOrNull(ttm?.capitalExpenditureTtm)
    enriched.freeCashFlow = finiteOrNull(ttm?.freeCashFlowTtm)
    enriched.fcfYield = null
    if (enriched.operatingCashFlow === null) {
      enriched.dataUnavailableReasons.operatingCashFlow = `OCF TTM unavailable: ${operatingCashFlowReason}`
    } else delete enriched.dataUnavailableReasons.operatingCashFlow
    if (enriched.capitalExpenditure === null) {
      enriched.dataUnavailableReasons.capitalExpenditure = `CapEx TTM unavailable: ${capitalExpenditureReason}`
    } else delete enriched.dataUnavailableReasons.capitalExpenditure
    if (enriched.freeCashFlow === null) {
      enriched.dataUnavailableReasons.freeCashFlow = `FCF TTM unavailable because OCF TTM is ${enriched.operatingCashFlow === null ? `unavailable (${operatingCashFlowReason})` : 'available'} and CapEx TTM is ${enriched.capitalExpenditure === null ? `unavailable (${capitalExpenditureReason})` : 'available'}.`
    } else delete enriched.dataUnavailableReasons.freeCashFlow
    if (enriched.freeCashFlow !== null && finiteOrNull(enriched.marketCap) > 0) {
      enriched.fcfYield = enriched.freeCashFlow / enriched.marketCap
      enriched.dataSources.fcfYield = 'Calculated from SEC TTM free cash flow and Finnhub market capitalization'
      enriched.calculatedFields.push('fcfYield')
      delete enriched.dataUnavailableReasons.fcfYield
    } else {
      enriched.dataUnavailableReasons.fcfYield = enriched.freeCashFlow === null
        ? `FCF Yield unavailable because FCF TTM is unavailable: ${enriched.dataUnavailableReasons.freeCashFlow}`
        : 'FCF Yield unavailable: canonical Finnhub market capitalization is unavailable.'
    }
  }
  if (enriched.forwardPe === null || enriched.forwardPe === undefined) {
    enriched.forwardPe = null
    enriched.forwardPeStatus = 'unavailable'
    enriched.dataUnavailableReasons.forwardPe = 'The provider estimate horizon could not be verified; next-fiscal-year or NTM EPS is unavailable.'
  }
  const latest = calculateFinancialMetrics(secPeriods.length ? secPeriods : periods)[0] ?? null
  if (!latest) return enriched
  const reportedRevenue = finiteOrNull(ttm?.revenueTtm) ?? (secPeriods.length ? null : finiteOrNull(latest.revenue))
  const reportedNetIncome = finiteOrNull(ttm?.netIncomeTtm) ?? (secPeriods.length ? null : finiteOrNull(latest.netIncome))
  const reportedCashFlow = finiteOrNull(ttm?.operatingCashFlowTtm) ?? (secPeriods.length ? null : finiteOrNull(latest.operatingCashFlow))
  const reportedFcf = finiteOrNull(ttm?.freeCashFlowTtm) ?? (secPeriods.length ? null : finiteOrNull(latest.freeCashFlow))
  const marketCap = finiteOrNull(enriched.marketCap)
  if (secPeriods.length) {
    const secGrowth = {
      revenueGrowth: latestSecAnnual?.revenueYoy ?? ttm?.revenueTtmYoy ?? null,
      revenueGrowth3Y: latestSecAnnual?.revenueCagr3Y,
      revenueGrowth5Y: latestSecAnnual?.revenueCagr5Y,
      epsGrowth: null,
      epsGrowth3Y: null,
      epsGrowth5Y: null,
      operatingIncomeGrowth: latestSecAnnual?.operatingIncomeYoy ?? latestSecQuarter?.operatingIncomeYoy ?? null,
      netIncomeGrowth: latestSecAnnual?.netIncomeYoy ?? latestSecQuarter?.netIncomeYoy ?? null,
      freeCashFlowGrowth: latestSecAnnual?.freeCashFlowYoy ?? latestSecQuarter?.freeCashFlowYoy ?? null,
    }
    enriched.revenueGrowthPeriod = latestSecAnnual?.revenueYoy != null
      ? 'Latest FY YoY'
      : ttm?.revenueTtmYoy != null ? 'TTM YoY' : 'Unavailable'
    enriched.revenueGrowthLabel = `${enriched.revenueGrowthPeriod === 'Unavailable' ? 'Revenue growth' : `Revenue growth — ${enriched.revenueGrowthPeriod}`}`
    for (const [key, value] of Object.entries(secGrowth)) {
      if (Number.isFinite(value)) {
        enriched[key] = value
        enriched.dataSources[key] = 'Calculated from aligned SEC reported periods'
        if (!enriched.calculatedFields.includes(key)) enriched.calculatedFields.push(key)
      }
    }
    for (const key of ['epsGrowth', 'epsGrowth3Y', 'epsGrowth5Y', 'earningsGrowth']) {
      enriched[key] = null
      enriched.dataUnavailableReasons[key] = 'Historical EPS values are not confirmed as stock-split comparable.'
    }
    if (reportedRevenue !== null) enriched.revenue = reportedRevenue
    if (reportedNetIncome !== null) enriched.netIncome = reportedNetIncome
    enriched.operatingCashFlow = reportedCashFlow
    enriched.capitalExpenditure = finiteOrNull(ttm?.capitalExpenditureTtm)
    enriched.freeCashFlow = reportedFcf
    const marginRevenue = ttm?.revenueTtm !== null && ttm?.revenueTtm !== undefined
      ? ttm.revenueTtm
      : finiteOrNull(latestSecAnnual?.revenue)
    const grossProfitForMargin = ttm?.grossProfitTtm ?? finiteOrNull(latestSecAnnual?.grossProfit)
    const operatingIncomeForMargin = ttm?.operatingIncomeTtm ?? finiteOrNull(latestSecAnnual?.operatingIncome)
    const netIncomeForMargin = ttm?.netIncomeTtm ?? finiteOrNull(latestSecAnnual?.netIncome)
    if (marginRevenue && grossProfitForMargin !== null) enriched.grossMargin = grossProfitForMargin / marginRevenue
    if (marginRevenue && operatingIncomeForMargin !== null) enriched.operatingMargin = operatingIncomeForMargin / marginRevenue
    if (marginRevenue && netIncomeForMargin !== null) enriched.netMargin = netIncomeForMargin / marginRevenue
    if (Number.isFinite(ttm?.fcfMarginTtm)) {
      enriched.fcfMargin = ttm.fcfMarginTtm
      enriched.dataSources.fcfMargin = 'Calculated from SEC EDGAR TTM free cash flow and revenue'
      if (!enriched.calculatedFields.includes('fcfMargin')) enriched.calculatedFields.push('fcfMargin')
    }
    enriched.balanceSheetAsOf = latestBalanceSheet?.periodEnd ?? null
    enriched.balanceSheetPeriod = latestBalanceSheet?.periodType ?? null
    enriched.balanceSheetProvider = 'SEC EDGAR'
    enriched.cash = finiteOrNull(latestBalanceSheet?.cashAndEquivalents)
    if (enriched.cash === null) enriched.dataUnavailableReasons.cash = 'Cash and cash equivalents were not reported for the selected balance-sheet period.'
    enriched.cashAndShortTermInvestments = balanceSheetMetrics?.cashAndShortTermInvestments ?? {
      value: null,
      status: 'UNAVAILABLE',
      reason: 'Cash and short-term investments unavailable for the selected balance-sheet period.',
      periodEnd: enriched.balanceSheetAsOf,
    }
    enriched.totalDebt = finiteOrNull(balanceSheetMetrics?.canonicalDebt?.value)
    if (enriched.totalDebt === null) {
      enriched.dataUnavailableReasons.totalDebt = balanceSheetMetrics?.canonicalDebt?.reason
        ?? 'Canonical Total Debt was not reported for the selected balance-sheet period.'
    } else delete enriched.dataUnavailableReasons.totalDebt
    enriched.netDebt = finiteOrNull(balanceSheetMetrics?.netDebt)
    enriched.currentRatio = finiteOrNull(balanceSheetMetrics?.currentRatio)
    enriched.quickRatio = finiteOrNull(balanceSheetMetrics?.quickRatio)
    const providerDebtEquity = finiteOrNull(directFundamentals?.debtEquity)
    if (Number.isFinite(balanceSheetMetrics?.debtEquity)) {
      enriched.debtEquity = balanceSheetMetrics.debtEquity
      enriched.debtEquityStatus = 'CALCULATED'
      enriched.dataSources.debtEquity = 'Calculated from canonical SEC debt and same-period SEC equity'
      enriched.calculatedFields.push('debtEquity')
    } else if (!Number.isFinite(enriched.totalDebt) && providerDebtEquity !== null) {
      enriched.debtEquity = providerDebtEquity
      enriched.debtEquityStatus = 'PROVIDER_REPORTED'
      enriched.dataSources.debtEquity = 'Finnhub provider-reported Debt/Equity'
      enriched.calculatedFields = enriched.calculatedFields.filter((key) => key !== 'debtEquity')
      delete enriched.dataUnavailableReasons.debtEquity
    } else {
      enriched.debtEquity = null
      enriched.debtEquityStatus = 'UNAVAILABLE'
      enriched.dataUnavailableReasons.debtEquity = balanceSheetMetrics?.debtEquityReason
        ?? 'Canonical Total Debt and same-period shareholders equity are required.'
    }
    enriched.financialHealthAsOf = enriched.balanceSheetAsOf
    enriched.dataSources.cash = latestBalanceSheet?.sources?.cashAndEquivalents?.form
      ? `SEC · ${latestBalanceSheet.sources.cashAndEquivalents.form} reported cash and cash equivalents`
      : 'Unavailable for the selected SEC balance-sheet period'
    enriched.dataSources.totalDebt = latestBalanceSheet?.sources?.totalDebt?.form
      ? `SEC · ${latestBalanceSheet.sources.totalDebt.form} canonical debt`
      : 'Unavailable for the selected SEC balance-sheet period'
    for (const key of ['netDebt', 'currentRatio', 'quickRatio', 'cashAndShortTermInvestments']) {
      if (Number.isFinite(enriched[key]) || Number.isFinite(enriched[key]?.value)) {
        enriched.dataSources[key] = `Calculated from SEC balance-sheet values as of ${enriched.balanceSheetAsOf ?? 'an unverified date'}`
        enriched.calculatedFields.push(key)
      } else {
        enriched.dataUnavailableReasons[key] = balanceSheetMetrics?.[`${key}Reason`]
          ?? `${key} unavailable: required values are not all available for the selected balance-sheet period.`
      }
    }
    enriched.roe = finiteOrNull(ttm?.roeTtm)
    if (Number.isFinite(ttm?.roicTtm)) {
      enriched.roic = ttm.roicTtm
      enriched.dataSources.roic = 'Calculated from SEC EDGAR TTM NOPAT and average invested capital'
      if (!enriched.calculatedFields.includes('roic')) enriched.calculatedFields.push('roic')
    }
    for (const key of [
      'revenue', 'netIncome', 'operatingCashFlow', 'freeCashFlow', 'grossMargin', 'operatingMargin',
      'netMargin', 'netDebt', 'currentRatio', 'debtEquity', 'cash', 'totalDebt', 'roe',
    ]) {
      if (Number.isFinite(enriched[key])) {
        const factSource = latest.sources?.[key]
        const calculated = ['freeCashFlow', 'grossMargin', 'operatingMargin', 'netMargin', 'netDebt', 'currentRatio', 'roe'].includes(key)
          || (key === 'debtEquity' && enriched.debtEquityStatus === 'CALCULATED')
          || (ttm && ['revenue', 'netIncome', 'operatingCashFlow'].includes(key))
          || factSource?.directOrCalculated === 'calculated'
        if (calculated && !enriched.calculatedFields.includes(key)) enriched.calculatedFields.push(key)
        enriched.dataSources[key] = key === 'debtEquity' && enriched.debtEquityStatus === 'PROVIDER_REPORTED'
          ? 'Finnhub provider-reported Debt/Equity'
          : ttm && ['revenue', 'netIncome', 'operatingCashFlow', 'freeCashFlow'].includes(key)
          ? ttm.sourceType
          : calculated
            ? 'Calculated from SEC EDGAR filings'
            : factSource?.form ? `SEC · ${factSource.form} reported` : 'SEC EDGAR reported periods'
      }
    }
    enriched.dataSources.fcfYield = Number.isFinite(marketCap) && marketCap > 0 && reportedFcf !== null
      ? 'Calculated from SEC filings and Finnhub market capitalization'
      : enriched.dataSources.fcfYield
    if (!Number.isFinite(enriched.roe)) {
      enriched.dataUnavailableReasons.roe = 'SEC-reported opening/closing equity and TTM net income are required.'
    }
    if (!Number.isFinite(enriched.roic)) {
      enriched.dataUnavailableReasons.roic = 'Unavailable: reliable NOPAT and invested-capital inputs are not present in the reported facts.'
    }
  }
  if (!secPeriods.length && (enriched.freeCashFlow === null || enriched.freeCashFlow === undefined)) {
    enriched.freeCashFlow = reportedFcf
    if (enriched.freeCashFlow !== null) enriched.calculatedFields.push('freeCashFlow')
  }
  if (!secPeriods.length && (enriched.operatingCashFlow === null || enriched.operatingCashFlow === undefined)) {
    enriched.operatingCashFlow = reportedCashFlow
    if (enriched.operatingCashFlow !== null) enriched.calculatedFields.push('operatingCashFlow')
  }
  if (!secPeriods.length && (enriched.cash === null || enriched.cash === undefined)) {
    enriched.cash = latest.totalCash ?? latest.cashAndEquivalents ?? null
    if (enriched.cash !== null) enriched.calculatedFields.push('cash')
  }
  if (!secPeriods.length && (enriched.totalDebt === null || enriched.totalDebt === undefined)) {
    enriched.totalDebt = finiteOrNull(latest.totalDebt)
    if (enriched.totalDebt !== null) enriched.calculatedFields.push('totalDebt')
  }
  if (!secPeriods.length && (enriched.netDebt === null || enriched.netDebt === undefined)) {
    enriched.netDebt = finiteOrNull(latest.netDebt)
    if (enriched.netDebt !== null) enriched.calculatedFields.push('netDebt')
  }
  if (!secPeriods.length && (enriched.currentRatio === null || enriched.currentRatio === undefined)) {
    enriched.currentRatio = finiteOrNull(latest.currentRatio)
    if (enriched.currentRatio !== null) enriched.calculatedFields.push('currentRatio')
  }
  if (!secPeriods.length && (enriched.quickRatio === null || enriched.quickRatio === undefined)) {
    enriched.quickRatio = finiteOrNull(latest.quickRatio)
    if (enriched.quickRatio !== null) enriched.calculatedFields.push('quickRatio')
  }
  if (!secPeriods.length && (enriched.debtEquity === null || enriched.debtEquity === undefined)) {
    enriched.debtEquity = finiteOrNull(latest.debtEquity)
    if (enriched.debtEquity !== null) enriched.calculatedFields.push('debtEquity')
  }
  if (!secPeriods.length && (enriched.cashConversion === null || enriched.cashConversion === undefined)) {
    enriched.cashConversion = finiteOrNull(latest.cashConversion)
    if (enriched.cashConversion !== null) enriched.calculatedFields.push('cashConversion')
  }
  if (!secPeriods.length && (enriched.grossMargin === null || enriched.grossMargin === undefined)) {
    enriched.grossMargin = finiteOrNull(latest.grossMargin)
    if (enriched.grossMargin !== null) enriched.calculatedFields.push('grossMargin')
  }
  if (!secPeriods.length && (enriched.operatingMargin === null || enriched.operatingMargin === undefined)) {
    enriched.operatingMargin = finiteOrNull(latest.operatingMargin)
    if (enriched.operatingMargin !== null) enriched.calculatedFields.push('operatingMargin')
  }
  if (!secPeriods.length && (enriched.netMargin === null || enriched.netMargin === undefined)) {
    enriched.netMargin = finiteOrNull(latest.netMargin)
    if (enriched.netMargin !== null) enriched.calculatedFields.push('netMargin')
  }
  if (!secPeriods.length && (enriched.fcfYield === null || enriched.fcfYield === undefined)) {
    enriched.fcfYield = marketCap !== null && marketCap > 0 && reportedFcf !== null
      ? reportedFcf / marketCap
      : null
    if (enriched.fcfYield !== null) enriched.calculatedFields.push('fcfYield')
  }
  return enriched
}
