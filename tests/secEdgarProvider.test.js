import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeSecCompanyFacts,
  normalizeSecTickerDirectory,
  padCik,
} from '../server/secEdgarProvider.js'

function observation(start, end, val, form, fy, fp, filed = `${end.slice(0, 4)}-02-01`, accn = `${fy}${fp}${form}`) {
  return { start, end, val, form, fy, fp, filed, accn }
}

function companyFacts() {
  const usd = (tag, values) => [tag, { units: { USD: values } }]
  const concepts = Object.fromEntries([
    usd('RevenueFromContractWithCustomerExcludingAssessedTax', [
      observation('2023-01-01', '2023-03-31', 200, '10-Q', 2023, 'Q1', '2023-04-25'),
      observation('2023-01-01', '2023-06-30', 450, '10-Q', 2023, 'Q2', '2023-07-25'),
      observation('2023-01-01', '2023-09-30', 700, '10-Q', 2023, 'Q3', '2023-10-25'),
      observation('2023-01-01', '2023-12-31', 1000, '10-K', 2023, 'FY', '2024-02-20'),
      observation('2024-01-01', '2024-03-31', 250, '10-Q', 2024, 'Q1', '2024-04-25'),
      observation('2024-01-01', '2024-03-31', 240, '10-Q', 2024, 'Q1', '2024-04-20', 'old-accession'),
      observation('2024-01-01', '2024-03-31', 255, '10-Q/A', 2024, 'Q1', '2024-05-10', 'amended-accession'),
      observation('2024-01-01', '2024-06-30', 550, '10-Q', 2024, 'Q2', '2024-07-25'),
      observation('2024-01-01', '2024-09-30', 900, '10-Q', 2024, 'Q3', '2024-10-25'),
      observation('2024-01-01', '2024-12-31', 1200, '10-K', 2024, 'FY', '2025-02-20'),
      observation('2025-01-01', '2025-12-31', 9999, '8-K', 2025, 'FY', '2026-02-01'),
    ]),
    usd('NetIncomeLoss', [
      observation('2023-01-01', '2023-03-31', 20, '10-Q', 2023, 'Q1'),
      observation('2023-01-01', '2023-06-30', 50, '10-Q', 2023, 'Q2'),
      observation('2023-01-01', '2023-09-30', 75, '10-Q', 2023, 'Q3'),
      observation('2023-01-01', '2023-12-31', 100, '10-K', 2023, 'FY'),
      observation('2024-01-01', '2024-03-31', 25, '10-Q', 2024, 'Q1'),
      observation('2024-01-01', '2024-06-30', 60, '10-Q', 2024, 'Q2'),
      observation('2024-01-01', '2024-09-30', 90, '10-Q', 2024, 'Q3'),
      observation('2024-01-01', '2024-12-31', 120, '10-K', 2024, 'FY'),
    ]),
    usd('NetCashProvidedByUsedInOperatingActivities', [
      observation('2023-01-01', '2023-03-31', 40, '10-Q', 2023, 'Q1'),
      observation('2023-01-01', '2023-06-30', 80, '10-Q', 2023, 'Q2'),
      observation('2023-01-01', '2023-09-30', 130, '10-Q', 2023, 'Q3'),
      observation('2023-01-01', '2023-12-31', 160, '10-K', 2023, 'FY'),
      observation('2024-01-01', '2024-03-31', 30, '10-Q', 2024, 'Q1'),
      observation('2024-01-01', '2024-06-30', 70, '10-Q', 2024, 'Q2'),
      observation('2024-01-01', '2024-09-30', 120, '10-Q', 2024, 'Q3'),
      observation('2024-01-01', '2024-12-31', 180, '10-K', 2024, 'FY'),
    ]),
    usd('PaymentsToAcquirePropertyPlantAndEquipment', [
      observation('2023-01-01', '2023-03-31', 10, '10-Q', 2023, 'Q1'),
      observation('2023-01-01', '2023-06-30', 20, '10-Q', 2023, 'Q2'),
      observation('2023-01-01', '2023-09-30', 35, '10-Q', 2023, 'Q3'),
      observation('2023-01-01', '2023-12-31', 45, '10-K', 2023, 'FY'),
      observation('2024-01-01', '2024-03-31', 5, '10-Q', 2024, 'Q1'),
      observation('2024-01-01', '2024-06-30', 20, '10-Q', 2024, 'Q2'),
      observation('2024-01-01', '2024-09-30', 30, '10-Q', 2024, 'Q3'),
      observation('2024-01-01', '2024-12-31', 50, '10-K', 2024, 'FY'),
    ]),
  ])
  concepts.EarningsPerShareDiluted = { units: { 'USD/shares': [
    observation('2023-01-01', '2023-12-31', 4, '10-K', 2023, 'FY'),
    observation('2024-01-01', '2024-12-31', 5, '10-K', 2024, 'FY'),
  ] } }
  concepts.AssetsCurrent = { units: { USD: [
    { end: '2024-12-31', val: 300, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.LiabilitiesCurrent = { units: { USD: [
    { end: '2024-12-31', val: 150, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.CashAndCashEquivalentsAtCarryingValue = { units: { USD: [
    { end: '2024-12-31', val: 80, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.ShortTermBorrowings = { units: { USD: [
    { end: '2024-12-31', val: 20, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.LongTermDebtCurrent = { units: { USD: [
    { end: '2024-12-31', val: 0, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.LongTermDebtNoncurrent = { units: { USD: [
    { end: '2024-12-31', val: 100, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  concepts.StockholdersEquity = { units: { USD: [
    { end: '2024-12-31', val: 200, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' },
  ] } }
  return {
    facts: {
      'us-gaap': concepts,
      dei: {
        EntityCommonStockSharesOutstanding: { units: { shares: [
          { end: '2024-12-31', val: 4_000_000_000, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'shares-2024' },
        ] } },
      },
    },
  }
}

test('SEC ticker directory maps tickers to correctly padded CIK values', () => {
  const directory = normalizeSecTickerDirectory({
    fields: ['cik', 'name', 'ticker', 'exchange'],
    data: [
      [320193, 'Apple Inc.', 'AAPL', 'Nasdaq'],
      [789019, 'Microsoft Corporation', 'MSFT', 'Nasdaq'],
      [1045810, 'NVIDIA Corporation', 'NVDA', 'Nasdaq'],
      [50863, 'Intel Corporation', 'INTC', 'Nasdaq'],
      [1652044, 'Alphabet Inc.', 'GOOGL', 'Nasdaq'],
      [1326801, 'Meta Platforms, Inc.', 'META', 'Nasdaq'],
      [1018724, 'Amazon.com, Inc.', 'AMZN', 'Nasdaq'],
      [1318605, 'Tesla, Inc.', 'TSLA', 'Nasdaq'],
    ],
  })
  assert.equal(padCik(320193), '0000320193')
  assert.deepEqual(directory[0], {
    ticker: 'AAPL',
    cik: '0000320193',
    companyName: 'Apple Inc.',
    exchange: 'Nasdaq',
  })
  assert.deepEqual(directory.map((item) => item.cik), [
    '0000320193', '0000789019', '0001045810', '0000050863',
    '0001652044', '0001326801', '0001018724', '0001318605',
  ])
})

test('annual comparative facts deduplicate into one economic period per fiscal year', () => {
  const make = (start, end, val, fy, filed, accn) =>
    observation(start, end, val, '10-K', fy, 'FY', filed, accn)
  const facts = {
    facts: {
      'us-gaap': {
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [
          make('2024-07-01', '2025-06-30', 281724000000, 2025, '2025-08-01', 'fy2025'),
          make('2023-07-01', '2024-06-30', 211915000000, 2024, '2024-08-01', 'fy2024'),
          make('2023-07-01', '2024-06-30', 211915000000, 2025, '2025-08-01', 'fy2025'),
          make('2022-07-01', '2023-06-30', 211915000000, 2023, '2023-08-01', 'fy2023'),
          make('2022-07-01', '2023-06-30', 211915000000, 2024, '2024-08-01', 'fy2024'),
        ] } },
      },
    },
  }
  const annual = normalizeSecCompanyFacts(facts).annual
  assert.equal(annual.filter((row) => row.periodEnd === '2024-06-30').length, 1)
  assert.equal(annual.filter((row) => row.periodEnd === '2023-06-30').length, 1)
  assert.equal(annual.find((row) => row.periodEnd === '2024-06-30').fiscalYear, 2024)
  assert.equal(annual.find((row) => row.periodEnd === '2023-06-30').fiscalYear, 2023)
})

test('company facts keep annual and quarterly periods separate and derive YTD quarters and Q4', () => {
  const result = normalizeSecCompanyFacts(companyFacts())
  const annual2024 = result.annual.find((row) => row.fiscalYear === 2024)
  const quarter1 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 1)
  const quarter2 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 2)
  const quarter3 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 3)
  const quarter4 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 4)

  assert.equal(result.metadata.provider, 'SEC EDGAR')
  assert.equal(result.annual.some((row) => row.fiscalYear === 2025), false)
  assert.equal(annual2024.revenue, 1200)
  assert.equal(annual2024.form, '10-K')
  assert.equal(quarter1.revenue, 255)
  assert.equal(quarter1.accessionNumber, 'amended-accession')
  assert.equal(quarter2.revenue, 295)
  assert.equal(quarter2.periodStart, '2024-04-01')
  assert.equal(quarter3.revenue, 350)
  assert.equal(quarter4.revenue, 300)
  assert.equal(quarter4.sources.revenue.directOrCalculated, 'calculated')
  assert.equal(quarter4.sources.revenue.derivedFrom.length, 4)
  assert.equal(quarter4.operatingCashFlow, 60)
  assert.equal(quarter4.capitalExpenditure, 20)
  assert.equal(annual2024.totalDebt, 120)
  assert.equal(annual2024.issuerFiscalYear, 2024)
  assert.equal(annual2024.issuerFiscalPeriod, 'FY')
  assert.equal(annual2024.periodEnd, '2024-12-31')
  assert.equal(annual2024.currentPortionLongTermDebt, 0)
  assert.equal(annual2024.sharesOutstanding, 4_000_000_000)
  assert.equal(annual2024.sources.dilutedEPS.splitComparable, false)
  assert.equal(annual2024.sources.dilutedEPS.comparabilityStatus, 'ambiguous')
  assert.equal(quarter4.periodType, 'quarterly')
  assert.equal(result.quarterly.every((row) => row.form === '10-Q' || row.form === '10-K' || row.form === '10-Q/A'), true)
})

test('generic CapEx and debt candidates preserve sign and component provenance', () => {
  const instant = (val) => ({
    end: '2025-12-31',
    val,
    form: '10-K',
    fy: 2025,
    fp: 'FY',
    filed: '2026-02-20',
    accn: 'debt-cash-2025',
  })
  const duration = (val) => observation('2025-01-01', '2025-12-31', val, '10-K', 2025, 'FY', '2026-02-20', 'facts-2025')
  const company = {
    facts: {
      'us-gaap': {
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [duration(100)] } },
        NetCashProvidedByUsedInOperatingActivities: { units: { USD: [duration(80)] } },
        PaymentsForPropertyPlantAndEquipment: { units: { USD: [duration(-20)] } },
        DebtCurrent: { units: { USD: [instant(10)] } },
        LongTermDebtCurrent: { units: { USD: [instant(5)] } },
        DebtNoncurrent: { units: { USD: [instant(30)] } },
        StockholdersEquity: { units: { USD: [instant(100)] } },
      },
    },
  }
  const annual = normalizeSecCompanyFacts(company).annual[0]
  assert.equal(annual.capitalExpenditure, -20)
  assert.equal(annual.sources.capitalExpenditure.reportedSign, 'negative')
  assert.equal(annual.sources.capitalExpenditure.normalizedMagnitude, 20)
  assert.equal(annual.totalDebt, 45)
  assert.equal(annual.sources.totalDebt.directOrCalculated, 'calculated')
})

test('acquisitions are not mistaken for CapEx', () => {
  const duration = (val) => observation('2025-01-01', '2025-12-31', val, '10-K', 2025, 'FY')
  const company = {
    facts: {
      'us-gaap': {
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [duration(100)] } },
        PaymentsToAcquireBusinessesNetOfCashAcquired: { units: { USD: [duration(25)] } },
      },
    },
  }
  const annual = normalizeSecCompanyFacts(company).annual[0]
  assert.equal(annual.capitalExpenditure, null)
})

test('SEC normalization uses compatible tag aliases and derives only supported missing concepts', () => {
  const durationFact = (val) => observation('2025-01-01', '2025-12-31', val, '10-K', 2025, 'FY')
  const instantFact = (val) => ({
    end: '2025-12-31',
    val,
    form: '10-K',
    fy: 2025,
    fp: 'FY',
    filed: '2026-02-20',
    accn: 'annual-2025',
  })
  const company = {
    facts: {
      'us-gaap': {
        SalesRevenueNet: { units: { USD: [durationFact(100)] } },
        CostOfGoodsAndServicesSold: { units: { USD: [durationFact(40)] } },
        ProfitLoss: { units: { USD: [durationFact(12)] } },
        EarningsPerShareDiluted: { units: { 'USD/shares': [durationFact(2.4)] } },
        NetCashProvidedByUsedInOperatingActivities: { units: { USD: [durationFact(30)] } },
        PaymentsToAcquirePropertyPlantAndEquipmentAndIntangibleAssets: { units: { USD: [durationFact(5)] } },
        CashAndCashEquivalentsAtCarryingValue: { units: { USD: [instantFact(10)] } },
        LongTermDebtAndFinanceLeaseObligations: { units: { USD: [instantFact(24)] } },
        Assets: { units: { USD: [instantFact(100)] } },
        StockholdersEquity: { units: { USD: [instantFact(70)] } },
      },
    },
  }

  const annual = normalizeSecCompanyFacts(company).annual[0]
  assert.equal(annual.revenue, 100)
  assert.equal(annual.grossProfit, 60)
  assert.equal(annual.sources.grossProfit.directOrCalculated, 'calculated')
  assert.equal(annual.sources.grossProfit.derivedFrom.length, 2)
  assert.equal(annual.operatingIncome, null)
  assert.match(annual.unavailableReasons.operatingIncome, /No compatible SEC XBRL concept/)
  assert.equal(annual.netIncome, 12)
  assert.equal(annual.dilutedEPS, 2.4)
  assert.equal(annual.operatingCashFlow, 30)
  assert.equal(annual.capitalExpenditure, 5)
  assert.equal(annual.cash, 10)
  assert.equal(annual.totalDebt, 24)
  assert.equal(annual.totalAssets, 100)
  assert.equal(annual.shareholdersEquity, 70)
})

test('newer annual filing selects the full FY2025 period instead of its FY2024 comparative value', () => {
  const facts = companyFacts()
  const revenue = facts.facts['us-gaap'].RevenueFromContractWithCustomerExcludingAssessedTax.units.USD
  revenue.push(
    observation('2025-01-01', '2025-12-31', 75048000000, '10-K', 2025, 'FY', '2026-01-29', 'new-2025'),
    observation('2024-01-01', '2024-12-31', 71043000000, '10-K', 2025, 'FY', '2026-01-29', 'new-2025'),
  )
  const annual = normalizeSecCompanyFacts(facts).annual
  const fy2025 = annual.find((row) => row.fiscalYear === 2025)
  assert.equal(fy2025.revenue, 75048000000)
  assert.equal(fy2025.periodEnd, '2025-12-31')
  assert.equal(fy2025.accessionNumber, 'new-2025')
})

test('gross profit rejects operating income substitutions while preserving operating margin inputs', () => {
  const facts = companyFacts()
  facts.facts['us-gaap'].GrossProfit = { units: { USD: [
    { start: '2024-01-01', end: '2024-12-31', val: 120, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'gross-2024' },
  ] } }
  facts.facts['us-gaap'].OperatingIncomeLoss = { units: { USD: [
    { start: '2024-01-01', end: '2024-12-31', val: 120, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'operating-2024' },
  ] } }
  const annual = normalizeSecCompanyFacts(facts).annual.find((row) => row.fiscalYear === 2024)
  assert.equal(annual.grossProfit, null)
  assert.match(annual.unavailableReasons.grossProfit, /Gross profit concept/i)
  assert.equal(annual.operatingIncome, 120)
})

test('SEC does not infer missing debt components or substitute equity including noncontrolling interests', () => {
  const facts = companyFacts()
  delete facts.facts['us-gaap'].LongTermDebtCurrent
  delete facts.facts['us-gaap'].StockholdersEquity
  facts.facts['us-gaap'].StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest = {
    units: { USD: [{ end: '2024-12-31', val: 250, form: '10-K', fy: 2024, fp: 'FY', filed: '2025-02-20', accn: 'balance-2024' }] },
  }
  const result = normalizeSecCompanyFacts(facts)
  const annual2024 = result.annual.find((row) => row.fiscalYear === 2024)
  assert.equal(annual2024.totalDebt, null)
  assert.equal(annual2024.shareholdersEquity, null)
})

test('SEC does not combine incompatible currencies or unsupported duration periods', () => {
  const facts = companyFacts()
  facts.facts['us-gaap'].RevenueFromContractWithCustomerExcludingAssessedTax.units.CAD = [
    observation('2024-01-01', '2024-06-30', 9000, '10-Q', 2024, 'Q2'),
  ]
  const result = normalizeSecCompanyFacts(facts)
  const q2 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 2)
  assert.equal(q2.revenue, 295)
  assert.equal(q2.currency, 'USD')
  assert.equal(result.annual.some((row) => row.fiscalYear === 2025), false)
})

test('SEC refuses YTD derivation and annual alignment when reporting periods do not match', () => {
  const facts = companyFacts()
  const revenueFacts = facts.facts['us-gaap'].RevenueFromContractWithCustomerExcludingAssessedTax.units.USD
  revenueFacts.find((fact) => fact.form === '10-Q/A').start = '2024-01-02'
  const incomeFacts = facts.facts['us-gaap'].NetIncomeLoss.units.USD
  incomeFacts.find((fact) => fact.form === '10-K' && fact.fy === 2024).end = '2024-12-30'
  const result = normalizeSecCompanyFacts(facts)
  const quarter2 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 2)
  const annual2024 = result.annual.find((row) => row.fiscalYear === 2024)
  assert.equal(quarter2.revenue, null)
  assert.equal(quarter2.sources.revenue, undefined)
  assert.equal(annual2024.netIncome, null)
})

test('duplicate contradictory XBRL facts are rejected and ordered aliases fill only missing periods', () => {
  const facts = companyFacts()
  const revenue = facts.facts['us-gaap'].RevenueFromContractWithCustomerExcludingAssessedTax.units.USD
  revenue.push({ ...revenue.find((fact) => fact.form === '10-Q/A'), val: 999 })
  facts.facts['us-gaap'].SalesRevenueNet = { units: { USD: [
    observation('2022-01-01', '2022-12-31', 400, '10-K', 2022, 'FY'),
  ] } }
  const result = normalizeSecCompanyFacts(facts)
  const quarter1 = result.quarterly.find((row) => row.fiscalYear === 2024 && row.fiscalQuarter === 1)
  assert.equal(quarter1.revenue, 250)
  assert.equal(quarter1.sources.revenue.form, '10-Q')
  assert.equal(result.annual.find((row) => row.fiscalYear === 2022).revenue, 400)
})
