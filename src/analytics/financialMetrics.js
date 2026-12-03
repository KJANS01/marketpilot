export function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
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
      const totalCash = finiteOrNull(row.totalCash)
      const cashAndEquivalents = finiteOrNull(row.cashAndEquivalents)
      const effectiveCash = totalCash ?? cashAndEquivalents
      const shortTermInvestments = finiteOrNull(row.shortTermInvestments)
      const totalDebt = finiteOrNull(row.totalDebt)
      const shareholdersEquity = finiteOrNull(row.shareholdersEquity)
      const currentAssets = finiteOrNull(row.currentAssets)
      const currentLiabilities = finiteOrNull(row.currentLiabilities)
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
        netDebt: totalDebt !== null && effectiveCash !== null && compatibleInputs(row, 'totalDebt', 'totalCash')
          ? totalDebt - effectiveCash : null,
        currentRatio: currentAssets !== null && currentLiabilities !== null && currentLiabilities !== 0
          && compatibleInputs(row, 'currentAssets', 'currentLiabilities')
          ? currentAssets / currentLiabilities : null,
        quickRatio: (cashAndEquivalents !== null || shortTermInvestments !== null)
          && currentLiabilities !== null && currentLiabilities !== 0
          ? ((cashAndEquivalents ?? 0) + (shortTermInvestments ?? 0)) / currentLiabilities : null,
        debtEquity: totalDebt !== null && shareholdersEquity !== null && shareholdersEquity !== 0
          && compatibleInputs(row, 'totalDebt', 'shareholdersEquity')
          ? totalDebt / shareholdersEquity : null,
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
    .sort((left, right) => (left.fiscalYear * 10 + left.fiscalQuarter) - (right.fiscalYear * 10 + right.fiscalQuarter))
  const latest = quarterly.slice(-4)
  if (latest.length !== 4) return null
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
    ['operatingCashFlow', 'operatingCashFlowTtm'],
    ['freeCashFlow', 'freeCashFlowTtm'],
  ]
  const values = {}
  for (const [sourceKey, targetKey] of metricKeys) {
    const observations = latest.map((row) => finiteOrNull(row[sourceKey]))
    const compatible = latest.every((row, index) => index === 0 || compatibleSource(row, latest[0], sourceKey))
    values[targetKey] = compatible && observations.every((value) => value !== null)
      ? observations.reduce((sum, value) => sum + value, 0)
      : null
  }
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
  const openingInvested = Number.isFinite(openingEquity?.totalDebt)
    && Number.isFinite(openingEquity?.shareholdersEquity)
    && Number.isFinite(openingEquity?.totalCash)
    ? openingEquity.totalDebt + openingEquity.shareholdersEquity - openingEquity.totalCash
    : null
  const closingInvested = Number.isFinite(closingEquity?.totalDebt)
    && Number.isFinite(closingEquity?.shareholdersEquity)
    && Number.isFinite(closingEquity?.totalCash)
    ? closingEquity.totalDebt + closingEquity.shareholdersEquity - closingEquity.totalCash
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
  return {
    ...values,
    periodEnd: latest.at(-1).periodEnd,
    periodEnds: latest.map((row) => row.periodEnd),
    currency: latest.every((row) => row.currency === latest[0].currency) ? latest[0].currency : null,
    sourceType: 'TTM calculated from reported SEC periods',
  }
}

export function enrichFundamentals(directFundamentals = {}, { periods = [] } = {}) {
  const enriched = { ...(directFundamentals ?? {}) }
  enriched.calculatedFields = []
  enriched.dataSources = { ...(directFundamentals?.dataSources ?? {}) }
  enriched.dataUnavailableReasons = { ...(directFundamentals?.dataUnavailableReasons ?? {}) }
  const secPeriods = periods.filter((row) => row?.sources && Object.values(row.sources).some((source) => source?.form?.startsWith('10-')))
  const ttm = calculateTtmMetrics(secPeriods)
  const secAnnual = compareComparablePeriods(secPeriods, 'annual')
  const secQuarterly = compareComparablePeriods(secPeriods, 'quarterly')
  const latestSecAnnual = secAnnual[0] ?? null
  const latestSecQuarter = secQuarterly[0] ?? null
  if (ttm) {
    enriched.ttm = ttm
    for (const key of ['revenueTtm', 'grossProfitTtm', 'operatingIncomeTtm', 'pretaxIncomeTtm', 'taxExpenseTtm', 'netIncomeTtm', 'dilutedEpsTtm', 'operatingCashFlowTtm', 'freeCashFlowTtm', 'fcfMarginTtm', 'effectiveTaxRateTtm', 'roicTtm']) {
      if (Number.isFinite(ttm[key])) enriched.calculatedFields.push(key)
    }
  }
  if (secPeriods.length && !ttm) {
    enriched.dataUnavailableReasons.revenue = 'Four consecutive comparable SEC-reported quarters are not available for a TTM value.'
    enriched.dataUnavailableReasons.freeCashFlow = 'Four consecutive comparable SEC-reported quarters or a complete operating cash flow/CapEx pair is unavailable.'
    enriched.dataUnavailableReasons.roe = 'TTM net income or both opening and closing SEC-reported equity values are unavailable.'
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
      revenueGrowth: latestSecQuarter?.revenueYoy ?? latestSecAnnual?.revenueYoy,
      revenueGrowth3Y: latestSecAnnual?.revenueCagr3Y,
      revenueGrowth5Y: latestSecAnnual?.revenueCagr5Y,
      epsGrowth: null,
      epsGrowth3Y: null,
      epsGrowth5Y: null,
      operatingIncomeGrowth: latestSecQuarter?.operatingIncomeYoy ?? latestSecAnnual?.operatingIncomeYoy,
      netIncomeGrowth: latestSecQuarter?.netIncomeYoy ?? latestSecAnnual?.netIncomeYoy,
      freeCashFlowGrowth: latestSecQuarter?.freeCashFlowYoy ?? latestSecAnnual?.freeCashFlowYoy,
    }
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
    if (reportedCashFlow !== null) enriched.operatingCashFlow = reportedCashFlow
    if (reportedFcf !== null) enriched.freeCashFlow = reportedFcf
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
    if (Number.isFinite(latest.netDebt)) enriched.netDebt = latest.netDebt
    if (Number.isFinite(latest.currentRatio)) enriched.currentRatio = latest.currentRatio
    if (Number.isFinite(latest.quickRatio)) enriched.quickRatio = latest.quickRatio
    if (Number.isFinite(latest.debtEquity)) enriched.debtEquity = latest.debtEquity
    if (Number.isFinite(latest.totalCash ?? latest.cashAndEquivalents)) enriched.cash = latest.totalCash ?? latest.cashAndEquivalents
    if (Number.isFinite(latest.totalDebt)) enriched.totalDebt = latest.totalDebt
    enriched.roe = finiteOrNull(ttm?.roeTtm)
    if (Number.isFinite(ttm?.roicTtm)) {
      enriched.roic = ttm.roicTtm
      enriched.dataSources.roic = 'Calculated from SEC EDGAR TTM NOPAT and average invested capital'
      if (!enriched.calculatedFields.includes('roic')) enriched.calculatedFields.push('roic')
    }
    if (marketCap !== null && marketCap > 0 && reportedFcf !== null) {
      enriched.fcfYield = reportedFcf / marketCap
      enriched.dataSources.fcfYield = 'Calculated from SEC TTM free cash flow and Finnhub market capitalization'
      if (!enriched.calculatedFields.includes('fcfYield')) enriched.calculatedFields.push('fcfYield')
    }
    for (const key of [
      'revenue', 'netIncome', 'operatingCashFlow', 'freeCashFlow', 'grossMargin', 'operatingMargin',
      'netMargin', 'netDebt', 'currentRatio', 'debtEquity', 'cash', 'totalDebt', 'roe',
    ]) {
      if (Number.isFinite(enriched[key])) {
        const factSource = latest.sources?.[key]
        const calculated = ['freeCashFlow', 'grossMargin', 'operatingMargin', 'netMargin', 'netDebt', 'currentRatio', 'debtEquity', 'roe'].includes(key)
          || (ttm && ['revenue', 'netIncome', 'operatingCashFlow'].includes(key))
          || factSource?.directOrCalculated === 'calculated'
        if (calculated && !enriched.calculatedFields.includes(key)) enriched.calculatedFields.push(key)
        enriched.dataSources[key] = ttm && ['revenue', 'netIncome', 'operatingCashFlow', 'freeCashFlow'].includes(key)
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
  if (enriched.freeCashFlow === null || enriched.freeCashFlow === undefined) {
    enriched.freeCashFlow = reportedFcf
    if (enriched.freeCashFlow !== null) enriched.calculatedFields.push('freeCashFlow')
  }
  if (enriched.operatingCashFlow === null || enriched.operatingCashFlow === undefined) {
    enriched.operatingCashFlow = reportedCashFlow
    if (enriched.operatingCashFlow !== null) enriched.calculatedFields.push('operatingCashFlow')
  }
  if (enriched.cash === null || enriched.cash === undefined) {
    enriched.cash = latest.totalCash ?? latest.cashAndEquivalents ?? null
    if (enriched.cash !== null) enriched.calculatedFields.push('cash')
  }
  if (enriched.totalDebt === null || enriched.totalDebt === undefined) {
    enriched.totalDebt = finiteOrNull(latest.totalDebt)
    if (enriched.totalDebt !== null) enriched.calculatedFields.push('totalDebt')
  }
  if (enriched.netDebt === null || enriched.netDebt === undefined) {
    enriched.netDebt = finiteOrNull(latest.netDebt)
    if (enriched.netDebt !== null) enriched.calculatedFields.push('netDebt')
  }
  if (enriched.currentRatio === null || enriched.currentRatio === undefined) {
    enriched.currentRatio = finiteOrNull(latest.currentRatio)
    if (enriched.currentRatio !== null) enriched.calculatedFields.push('currentRatio')
  }
  if (enriched.quickRatio === null || enriched.quickRatio === undefined) {
    enriched.quickRatio = finiteOrNull(latest.quickRatio)
    if (enriched.quickRatio !== null) enriched.calculatedFields.push('quickRatio')
  }
  if (enriched.debtEquity === null || enriched.debtEquity === undefined) {
    enriched.debtEquity = finiteOrNull(latest.debtEquity)
    if (enriched.debtEquity !== null) enriched.calculatedFields.push('debtEquity')
  }
  if (enriched.cashConversion === null || enriched.cashConversion === undefined) {
    enriched.cashConversion = finiteOrNull(latest.cashConversion)
    if (enriched.cashConversion !== null) enriched.calculatedFields.push('cashConversion')
  }
  if (enriched.grossMargin === null || enriched.grossMargin === undefined) {
    enriched.grossMargin = finiteOrNull(latest.grossMargin)
    if (enriched.grossMargin !== null) enriched.calculatedFields.push('grossMargin')
  }
  if (enriched.operatingMargin === null || enriched.operatingMargin === undefined) {
    enriched.operatingMargin = finiteOrNull(latest.operatingMargin)
    if (enriched.operatingMargin !== null) enriched.calculatedFields.push('operatingMargin')
  }
  if (enriched.netMargin === null || enriched.netMargin === undefined) {
    enriched.netMargin = finiteOrNull(latest.netMargin)
    if (enriched.netMargin !== null) enriched.calculatedFields.push('netMargin')
  }
  if (enriched.fcfYield === null || enriched.fcfYield === undefined) {
    enriched.fcfYield = marketCap !== null && marketCap > 0 && reportedFcf !== null
      ? reportedFcf / marketCap
      : null
    if (enriched.fcfYield !== null) enriched.calculatedFields.push('fcfYield')
  }
  return enriched
}
