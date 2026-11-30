import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calculateCagr,
  calculateYoy,
  calculateFinancialMetrics,
  calculateTtmMetrics,
  compareComparablePeriods,
  enrichFundamentals,
} from '../src/analytics/financialMetrics.js'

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
      currentAssets: 300,
      currentLiabilities: 150,
      shareholdersEquity: 200,
      sources: {
        revenue: { currency: 'USD', unit: 'USD' },
        dilutedEPS: { currency: 'USD', unit: 'USD/shares' },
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

test('TTM only sums four consecutive compatible quarters and calculates FCF yield inputs', () => {
  const quarterly = [1, 2, 3, 4].map((fiscalQuarter) => ({
    periodType: 'quarterly',
    fiscalYear: 2025,
    fiscalQuarter,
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
    ].map((key) => [key, { currency: 'USD', unit: key === 'dilutedEPS' ? 'USD/shares' : 'USD' }])),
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
  const periods = [1, 2, 3, 4].map((fiscalQuarter) => ({
    periodType: 'quarterly',
    fiscalYear: 2025,
    fiscalQuarter,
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
  assert.equal(enrichFundamentals({}, {
    quote: { price: 50 },
    forwardEps: 5,
  }).forwardPe, 10)
  assert.equal(enrichFundamentals({}, {
    quote: { price: 50 },
    forwardEps: null,
  }).forwardPe, null)
  assert.equal(enrichFundamentals({}, {
    quote: { price: 50 },
    forwardEps: 0,
  }).forwardPe, null)
})
