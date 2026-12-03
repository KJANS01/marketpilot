import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonicalCash,
  canonicalLiquidity,
  calculateCagr,
  calculateYoy,
  calculateFinancialMetrics,
  calculateTtmMetrics,
  calculateTtmDiagnostic,
  compareComparablePeriods,
  enrichFundamentals,
} from '../src/analytics/financialMetrics.js'
import { normalizeFundamentals, normalizeEarnings, normalizeRecommendationTrend, normalizePeers } from '../src/services/marketData/providers/finnhubProvider.js'
import { reconcileCandidates } from '../src/analytics/dataReconciliation.js'
import { buildCoverageReport } from '../src/analytics/dataCoverage.js'
import { buildLongTermAssessment } from '../src/analytics/marketAnalysis.js'

test('comparable annual and quarterly YoY periods are matched correctly', () => {
  const annual = calculateFinancialMetrics([
    { periodType: 'annual', fiscalYear: 2025, revenue: 120, netIncome: -5 },
    { periodType: 'annual', fiscalYear: 2024, revenue: 100, netIncome: -10 },
  ])
  const annualCompared = compareComparablePeriods(annual, 'annual')
  assert.equal(annualCompared[0].revenueYoy, 0.2)
  assert.equal(annualCompared[0].netIncomeYoy, 0.5)

  const quarterly = compareComparablePeriods([
    { periodType: 'quarterly', fiscalYear: 2026, fiscalQuarter: 3, revenue: 90 },
    { periodType: 'quarterly', fiscalYear: 2025, fiscalQuarter: 3, revenue: 80 },
    { periodType: 'quarterly', fiscalYear: 2026, fiscalQuarter: 2, revenue: 85 },
  ], 'quarterly')
  assert.equal(quarterly.find((row) => row.fiscalQuarter === 3).revenueYoy, 0.125)
  assert.equal(quarterly.find((row) => row.fiscalQuarter === 3).previousQuarter.revenue, 85)
})

test('SEC financial metrics calculate aligned growth, FCF, ratios and TTM without mixing currencies', () => {
  const years = Array.from({ length: 6 }, (_, index) => {
    const fiscalYear = 2020 + index
    const revenue = 100 * (1.1 ** index)
    return {
      periodType: 'annual',
      fiscalYear,
      currency: 'USD',
      revenue,
      dilutedEPS: 2 * (1.1 ** index),
      operatingCashFlow: 80,
      capitalExpenditure: 20,
      totalDebt: 120,
      totalCash: 80,
      cashAndEquivalents: 60,
      shortTermInvestments: 20,
      currentAssets: 300,
      currentLiabilities: 150,
      shareholdersEquity: 200,
      sources: {
        revenue: { currency: 'USD', unit: 'USD' },
        dilutedEPS: { currency: 'USD', unit: 'USD/shares', splitComparable: true },
        operatingCashFlow: { currency: 'USD', unit: 'USD' },
        capitalExpenditure: { currency: 'USD', unit: 'USD' },
      },
    }
  })
  const annualCompared = compareComparablePeriods(years, 'annual')
  const latest = annualCompared.find((row) => row.fiscalYear === 2025)
  const financialRows = calculateFinancialMetrics([years.at(-1)])
  assert.ok(Math.abs(latest.revenueYoy - 0.1) < 1e-10)
  assert.ok(Math.abs(latest.dilutedEPSCagr3Y - 0.1) < 1e-10)
  assert.ok(Math.abs(latest.revenueCagr5Y - 0.1) < 1e-10)
  assert.equal(financialRows[0].freeCashFlow, 60)
  assert.equal(financialRows[0].netDebt, 40)
  assert.equal(financialRows[0].currentRatio, 2)
  assert.equal(financialRows[0].debtEquity, 0.6)

  const currencyMismatch = compareComparablePeriods([
    { periodType: 'annual', fiscalYear: 2025, currency: 'USD', revenue: 10, sources: { revenue: { currency: 'USD' } } },
    { periodType: 'annual', fiscalYear: 2024, currency: 'EUR', revenue: 8, sources: { revenue: { currency: 'EUR' } } },
  ], 'annual')
  assert.equal(currencyMismatch[0].revenueYoy, null)
})

test('growth assessment separates revenue growth from deteriorating or improving losses', () => {
  const worsening = buildLongTermAssessment({
    quote: { price: 10 },
    fundamentals: {
      revenueGrowth: 4,
      operatingIncomeGrowth: -0.3,
      netIncomeGrowth: -0.5,
    },
    indicators: {},
  })
  assert.equal(worsening.dimensions.find((item) => item.category === 'growth').state, 'Mixed')

  const improving = buildLongTermAssessment({
    quote: { price: 10 },
    fundamentals: {
      revenueGrowth: 4,
      operatingIncomeGrowth: 0.2,
      netIncomeGrowth: 0.1,
    },
    indicators: {},
  })
  assert.equal(improving.dimensions.find((item) => item.category === 'growth').state, 'Strong')
})

test('TTM diagnostic reports insufficient quarters and period gaps generically', () => {
  const insufficient = calculateTtmDiagnostic([
    { periodType: 'quarterly', fiscalYear: 2026, fiscalQuarter: 1, revenue: 100 },
  ])
  assert.equal(insufficient.code, 'INSUFFICIENT_QUARTERS')
  const gap = calculateTtmDiagnostic([
    { periodType: 'quarterly', fiscalYear: 2025, fiscalQuarter: 1, periodEnd: '2025-03-31' },
    { periodType: 'quarterly', fiscalYear: 2025, fiscalQuarter: 3, periodEnd: '2025-09-30' },
    { periodType: 'quarterly', fiscalYear: 2025, fiscalQuarter: 4, periodEnd: '2025-12-31' },
    { periodType: 'quarterly', fiscalYear: 2026, fiscalQuarter: 1, periodEnd: '2026-03-31' },
  ])
  assert.equal(gap.code, 'PERIOD_GAP')
  assert.match(gap.reason, /Period gap\/overlap: 2025-03-31 to 2025-09-30 spans 183 days/)
})

test('TTM only sums four consecutive compatible quarters and calculates FCF yield inputs', () => {
  const quarterEnds = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31']
  const quarterly = [1, 2, 3, 4].map((fiscalQuarter) => ({
    periodType: 'quarterly',
    fiscalYear: 2025,
    fiscalQuarter,
    periodEnd: quarterEnds[fiscalQuarter - 1],
    currency: 'USD',
    revenue: 100,
    grossProfit: 50,
    operatingIncome: 25,
    netIncome: 20,
    dilutedEPS: 1,
    operatingCashFlow: 30,
    capitalExpenditure: 5,
    shareholdersEquity: 100,
    sources: Object.fromEntries([
      'revenue', 'grossProfit', 'operatingIncome', 'netIncome', 'dilutedEPS',
      'operatingCashFlow', 'capitalExpenditure',
    ].map((key) => [key, { currency: 'USD', unit: key === 'dilutedEPS' ? 'USD/shares' : 'USD', ...(key === 'dilutedEPS' ? { splitComparable: true } : {}) }])),
  }))
  const ttm = calculateTtmMetrics(quarterly)
  assert.equal(ttm.revenueTtm, 400)
  assert.equal(ttm.netIncomeTtm, 80)
  assert.equal(ttm.dilutedEpsTtm, 4)
  assert.equal(ttm.freeCashFlowTtm, 100)
  assert.equal(ttm.sourceType, 'TTM calculated from reported SEC periods')
  assert.equal(calculateTtmMetrics(quarterly.slice(1)), null)
})

test('SEC-derived fundamentals use TTM values and retain unavailable ROE without opening equity', () => {
  const quarterEnds = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31']
  const periods = [1, 2, 3, 4].map((fiscalQuarter) => ({
    periodType: 'quarterly',
    fiscalYear: 2025,
    fiscalQuarter,
    periodEnd: quarterEnds[fiscalQuarter - 1],
    revenue: 100,
    grossProfit: 60,
    operatingIncome: 30,
    netIncome: 20,
    operatingCashFlow: 40,
    capitalExpenditure: 10,
    totalCash: 50,
    totalDebt: 80,
    currentAssets: 100,
    currentLiabilities: 50,
    shareholdersEquity: 200,
    sources: { revenue: { form: '10-Q', currency: 'USD', unit: 'USD' } },
  }))
  const metrics = calculateFinancialMetrics(periods)
  const result = enrichFundamentals({ marketCap: 1_000 }, { periods: metrics })
  assert.equal(result.revenue, 400)
  assert.equal(result.freeCashFlow, 120)
  assert.equal(result.fcfYield, 0.12)
  assert.equal(result.grossMargin, 0.6)
  assert.equal(result.roe, null)
})

test('Debt/Equity remains unavailable without canonical debt and confirmed zero debt stays zero', () => {
  const missing = calculateFinancialMetrics([{
    periodType: 'annual',
    fiscalYear: 2025,
    periodEnd: '2025-12-31',
    shareholdersEquity: 100,
  }])[0]
  assert.equal(missing.debtEquity, null)
  assert.equal(missing.debtEquityReason, 'Canonical Total Debt unavailable')

  const zeroDebt = calculateFinancialMetrics([{
    periodType: 'annual',
    fiscalYear: 2025,
    periodEnd: '2025-12-31',
    totalDebt: 0,
    shareholdersEquity: 100,
  }])[0]
  assert.equal(zeroDebt.totalDebt, 0)
  assert.equal(zeroDebt.debtEquity, 0)
})

test('provider Debt/Equity stays provider-reported when same-period canonical debt is missing', () => {
  const periods = [{
    periodType: 'quarterly',
    fiscalYear: 2026,
    fiscalQuarter: 1,
    periodEnd: '2026-03-31',
    cashAndEquivalents: 20,
    shareholdersEquity: 100,
    sources: { cashAndEquivalents: { form: '10-Q', concept: 'CashAndCashEquivalentsAtCarryingValue' } },
  }]
  const result = enrichFundamentals({
    debtEquity: 0.4,
    totalDebt: null,
    cash: 80,
    currentRatio: 2,
    dataSources: { debtEquity: 'Finnhub' },
  }, { periods })
  assert.equal(result.totalDebt, null)
  assert.equal(result.cash, 20)
  assert.equal(result.currentRatio, null)
  assert.equal(result.debtEquity, 0.4)
  assert.equal(result.debtEquityStatus, 'PROVIDER_REPORTED')
  assert.equal(result.calculatedFields.includes('debtEquity'), false)
  assert.equal(result.financialHealthAsOf, '2026-03-31')
})

test('cash-equivalent and cash-plus-investment concepts remain distinct and same-period', () => {
  const row = {
    periodEnd: '2025-12-31',
    cashAndEquivalents: 20,
    shortTermInvestments: 10,
    totalCash: 900,
    totalDebt: 50,
    shareholdersEquity: 100,
  }
  assert.equal(canonicalCash(row).value, 20)
  assert.equal(canonicalLiquidity(row).value, 30)
  assert.equal(calculateFinancialMetrics([row])[0].netDebt, 20)
  assert.equal(canonicalLiquidity({ periodEnd: '2025-12-31', cashAndEquivalents: 20 }).value, null)
})

test('TTM diagnostics propagate missing-quarter and dependency reasons through FCF Yield', () => {
  const periods = [1, 2, 3, 4].map((fiscalQuarter) => {
    const periodEnd = ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31'][fiscalQuarter - 1]
    return {
      periodType: 'quarterly',
      fiscalYear: 2025,
      fiscalQuarter,
      periodEnd,
      operatingCashFlow: 30,
      capitalExpenditure: fiscalQuarter === 4 ? null : -5,
      freeCashFlow: 25,
      sources: {
        operatingCashFlow: { form: '10-Q', periodEnd, currency: 'USD', unit: 'USD', concept: 'NetCashProvidedByUsedInOperatingActivities' },
        ...(fiscalQuarter === 4 ? {} : {
          capitalExpenditure: { form: '10-Q', periodEnd, currency: 'USD', unit: 'USD', concept: 'PaymentsToAcquirePropertyPlantAndEquipment' },
        }),
        freeCashFlow: { form: '10-Q', periodEnd, currency: 'USD', unit: 'USD' },
      },
      ...(fiscalQuarter === 4 ? { unavailableReasons: { capitalExpenditure: 'No compatible SEC XBRL concept was reported for this filing period.' } } : {}),
    }
  })
  const ttm = calculateTtmMetrics(periods)
  assert.equal(ttm.operatingCashFlowTtm, 120)
  assert.equal(ttm.capitalExpenditureTtm, null)
  assert.equal(ttm.freeCashFlowTtm, null)

  const result = enrichFundamentals({
    marketCap: 1_000,
    operatingCashFlow: 999,
    capitalExpenditure: 4,
    freeCashFlow: 888,
    fcfYield: 0.8,
  }, { periods })
  assert.equal(result.operatingCashFlow, 120)
  assert.equal(result.capitalExpenditure, null)
  assert.equal(result.freeCashFlow, null)
  assert.equal(result.fcfYield, null)
  assert.match(result.dataUnavailableReasons.capitalExpenditure, /Missing latest quarter 2025-12-31/)
  assert.match(result.dataUnavailableReasons.freeCashFlow, /CapEx TTM is unavailable/)
  assert.match(result.dataUnavailableReasons.fcfYield, /FCF TTM is unavailable/)
})

test('YoY zero and negative prior values are handled explicitly', () => {
  assert.equal(calculateYoy(10, 0), null)
  assert.equal(calculateYoy(8, -10), 1.8)
  assert.equal(calculateCagr(120, 100, 3), Math.pow(1.2, 1 / 3) - 1)
})

test('statement ratios calculate FCF, FCF yield, net debt, current ratio and operating margin', () => {
  const rows = calculateFinancialMetrics([{
    periodType: 'annual',
    fiscalYear: 2025,
    operatingCashFlow: 150,
    capitalExpenditure: -50,
    totalDebt: 200,
    totalCash: 80,
    cashAndEquivalents: 60,
    shortTermInvestments: 20,
    currentAssets: 300,
    currentLiabilities: 150,
    revenue: 1000,
    operatingIncome: 200,
  }])
  assert.equal(rows[0].freeCashFlow, 100)
  assert.equal(rows[0].netDebt, 120)
  assert.equal(rows[0].currentRatio, 2)
  assert.equal(rows[0].operatingMargin, 0.2)

  const enriched = enrichFundamentals({ marketCap: 2_000_000_000 }, { periods: rows })
  assert.equal(enriched.freeCashFlow, 100)
  assert.equal(enriched.fcfYield, 100 / 2_000_000_000)
})

test('forward P/E uses only compatible quote and forward EPS estimates', () => {
  assert.equal(enrichFundamentals({ forwardPe: null }, {
    quote: { price: 50 },
    forwardEps: 5,
  }).forwardPe, null)
  assert.equal(enrichFundamentals({}, {
    quote: { price: 50 },
    forwardEps: null,
  }).forwardPe, null)
  assert.equal(enrichFundamentals({}, {
    quote: { price: 50 },
    forwardEps: 0,
  }).forwardPe, null)
})

test('canonical market cap normalizes Finnhub millions exactly once', () => {
  const fundamentals = normalizeFundamentals({
    marketCapitalization: 3656451.9572662273,
    peTTM: 16.69,
    peForward: 51.65,
  }, { timestamp: '2026-12-03T10:11:00.623Z' })
  assert.equal(fundamentals.marketCap, 3656451.9572662273 * 1_000_000)
  assert.equal(fundamentals.canonicalMarketCap.unit, 'USD')
  assert.equal(fundamentals.canonicalMarketCap.sourceUnit, 'millions of USD')
  assert.equal(fundamentals.forwardPe, null)
  assert.equal(fundamentals.providerForwardPe, 51.65)
  assert.equal(fundamentals.trailingPe, 16.69)
  assert.equal(fundamentals.epsGrowth, null)
  assert.match(fundamentals.dataUnavailableReasons.epsGrowth, /stock-split comparable/)
})

test('EPS growth and CAGR are unavailable without split comparability', () => {
  const periods = [
    { periodType: 'annual', fiscalYear: 2025, dilutedEPS: 4, currency: 'USD', sources: { dilutedEPS: { currency: 'USD', unit: 'USD/shares', splitComparable: false } } },
    { periodType: 'annual', fiscalYear: 2024, dilutedEPS: 2, currency: 'USD', sources: { dilutedEPS: { currency: 'USD', unit: 'USD/shares', splitComparable: false } } },
  ]
  const compared = compareComparablePeriods(periods, 'annual')
  assert.equal(compared[0].dilutedEPSYoy, null)
  assert.equal(compared[0].dilutedEPSCagr3Y, null)
  assert.equal(compared[0].dilutedEPSCagr5Y, null)
})

test('earnings mapping rejects future reported periods and past upcoming dates', () => {
  const now = Date.parse('2026-12-03T00:00:00Z')
  const earnings = normalizeEarnings({
    earnings: [
      { actual: 2.68, estimate: 2.5252, period: '2026-12-31', quarter: 3, year: 2027 },
      { actual: 1.87, estimate: 1.7922, period: '2026-09-30', quarter: 1, year: 2027 },
    ],
    calendar: { earningsCalendar: [
      { date: '2026-11-17', quarter: 3, year: 2027, epsEstimate: 2.5252, epsActual: 2.68 },
      { date: '2026-02-17', quarter: 4, year: 2026, epsEstimate: 1.2, epsActual: 1.3 },
    ] },
  }, now)
  assert.equal(earnings.providerPeriod, '2026-09-30')
  assert.equal(earnings.dateFields.fiscalQuarterEnd, null)
  assert.equal(earnings.dateFields.earningsAnnouncementDate, null)
  assert.equal(earnings.fiscalPeriodStatus, 'ambiguous')
  assert.equal(earnings.dateFields.upcomingEstimatedDate, null)
})

test('recommendation trends, peers, and reconciliation normalize deterministically', () => {
  const recommendations = normalizeRecommendationTrend([
    { period: '2026-12', strongBuy: 12, buy: 20, hold: 8, sell: 1, strongSell: 0 },
  ])
  assert.equal(recommendations[0].strongBuy, 12)
  assert.equal(recommendations[0].status, 'ESTIMATED')
  assert.deepEqual(normalizePeers([' nvda ', 'AAPL', 'NVDA']), ['NVDA', 'AAPL'])

  const agreed = reconcileCandidates('marketCap', [
    { source: 'SEC EDGAR', normalizedValue: 100 },
    { source: 'Finnhub', normalizedValue: 102 },
  ], 'SEC EDGAR')
  assert.equal(agreed.status, 'CROSS_CHECKED')
  const disputed = reconcileCandidates('annualRevenue', [
    { source: 'SEC EDGAR', normalizedValue: 100 },
    { source: 'Finnhub', normalizedValue: 105 },
  ], 'SEC EDGAR')
  assert.equal(disputed.status, 'DISPUTED')
  assert.equal(disputed.value, 100)
})

test('coverage report counts required metrics and unresolved plan-restricted fields', () => {
  const report = buildCoverageReport({
    profile: { companyName: 'NVDA', exchange: 'NASDAQ', country: 'US', currency: 'USD', industry: 'Semiconductors', sector: null, description: null, ipo: '1999-01-22' },
    quote: { price: 151.72 },
    fundamentals: { marketCap: 3_775_747_000_000, canonicalMarketCap: { value: 3_775_747_000_000 }, forwardPe: null, peg: null },
    annualFinancials: [{ revenue: 130497000000, dilutedEPS: 2.94 }],
    earnings: { epsActual: 2.68, epsEstimate: 2.5252 },
    analyst: {
      epsAnnual: { status: 'PLAN_RESTRICTED' },
      revenueAnnual: { status: 'PLAN_RESTRICTED' },
      priceTarget: { status: 'PLAN_RESTRICTED' },
      recommendationConsensus: [{ period: '2026-12' }],
      splits: { status: 'PLAN_RESTRICTED' },
    },
  })
  assert.ok(report.requiredMetricCount > 0)
  assert.ok(report.unresolvedMetrics.some((item) => item.metric === 'sector'))
  assert.ok(report.unresolvedMetrics.some((item) => item.metric === 'annualEPSEstimates'))
  assert.equal(report.unresolvedMetrics.filter((item) => item.status === 'PLAN_RESTRICTED').length >= 3, true)
})
