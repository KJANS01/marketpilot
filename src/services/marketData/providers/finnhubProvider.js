import { MarketDataError } from '../marketDataErrors.js'

const API_BASE = '/api/market'
const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/

function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function validIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null
}

export function normalizeRecommendationTrend(rows = []) {
  if (!Array.isArray(rows)) return []
  return rows.map((row) => ({
    period: typeof row?.period === 'string' ? row.period : null,
    strongBuy: finiteOrNull(row?.strongBuy),
    buy: finiteOrNull(row?.buy),
    hold: finiteOrNull(row?.hold),
    sell: finiteOrNull(row?.sell),
    strongSell: finiteOrNull(row?.strongSell),
    status: 'ESTIMATED',
    source: 'Finnhub',
    providerField: 'stock/recommendation',
  })).filter((row) => row.period !== null)
}

export function normalizePeers(rows = []) {
  return Array.isArray(rows)
    ? [...new Set(rows.filter((symbol) => typeof symbol === 'string').map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))]
    : []
}

async function request(path, params = {}) {
  const url = new URL(`${API_BASE}/${path}`, window.location.origin)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value))
  }

  let response
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } })
  } catch {
    throw new MarketDataError('The MarketPilot market-data service could not be reached.', 'NETWORK_ERROR')
  }

  let body
  try {
    body = await response.json()
  } catch {
    throw new MarketDataError('The MarketPilot market-data service returned an invalid response.', 'INVALID_PROVIDER_RESPONSE')
  }
  if (!response.ok) {
    throw new MarketDataError(
      body?.error?.message || 'Market data could not be loaded.',
      body?.error?.code || 'MARKET_DATA_ERROR',
      { status: response.status },
    )
  }
  return body
}

async function screenerRequest(path, method = 'GET', payload) {
  let response
  try {
    const url = new URL(`/api/screener${path}`, window.location.origin)
    response = await fetch(url, {
      method,
      headers: { Accept: 'application/json', ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    })
  } catch {
    throw new MarketDataError('The MarketPilot screening service could not be reached.', 'NETWORK_ERROR')
  }
  let body
  try {
    body = await response.json()
  } catch {
    throw new MarketDataError('The MarketPilot screening service returned an invalid response.', 'INVALID_PROVIDER_RESPONSE')
  }
  if (!response.ok) {
    throw new MarketDataError(
      body?.error?.message || 'Screening could not be completed.',
      body?.error?.code || 'SCREENING_ERROR',
      { status: response.status },
    )
  }
  return body
}

function metadata(response, extra = {}) {
  return {
    provider: 'finnhub',
    timestamp: response?.metadata?.timestamp ?? new Date().toISOString(),
    stale: response?.metadata?.stale === true,
    warning: response?.metadata?.warning ?? null,
    marketStatus: null,
    currency: 'USD',
    exchange: null,
    isRealtime: false,
    isDelayed: false,
    delayMinutes: null,
    ...extra,
  }
}

function financialReports(response) {
  if (Array.isArray(response?.data)) return response.data
  if (Array.isArray(response?.data?.data)) return response.data.data
  return []
}

function financialProviderMetadata(response) {
  const nested = response?.data?.metadata
  const outer = response?.metadata
  return nested?.provider === 'SEC EDGAR' ? nested : outer ?? nested ?? {}
}

function isNormalizedSecFinancials(reports) {
  return reports.some((row) => row?.periodType
    && row?.sources
    && Object.values(row.sources).some((source) => /^10-[KQ]/.test(String(source?.form ?? ''))))
}

function requireSymbol(symbol) {
  const normalized = String(symbol ?? '').trim().toUpperCase()
  if (!SYMBOL_PATTERN.test(normalized)) {
    throw new MarketDataError(`Invalid US stock symbol: ${normalized || 'empty symbol'}.`, 'INVALID_SYMBOL')
  }
  return normalized
}

function metricValue(metrics, ...keys) {
  for (const key of keys) {
    const value = finiteOrNull(metrics?.[key])
    if (value !== null) return value
  }
  return null
}

function normalizeQuote(symbol, quote) {
  const price = finiteOrNull(quote?.c)
  if (price === null || price <= 0 || !finiteOrNull(quote?.t) || quote.t <= 0) return null
  return {
    data: {
      symbol,
      companyName: null,
      price,
      change: finiteOrNull(quote?.d),
      changePercent: finiteOrNull(quote?.dp),
      currency: 'USD',
      exchange: null,
    },
    metadata: {
      provider: 'finnhub',
      timestamp: new Date(quote.t * 1000).toISOString(),
      stale: false,
      warning: null,
      currency: 'USD',
      exchange: null,
    },
  }
}

export function normalizeFundamentals(metrics, responseMetadata = {}) {
  const growthAsFraction = (...keys) => {
    const value = metricValue(metrics, ...keys)
    return value === null ? null : value / 100
  }
  const hasQuarterlyBalanceSheet = [
    'cashAndCashEquivalentsQuarterly',
    'totalDebtQuarterly',
    'totalDebt/totalEquityQuarterly',
    'currentRatioQuarterly',
    'quickRatioQuarterly',
  ].some((key) => metricValue(metrics, key) !== null)
  const balanceSheetPeriod = hasQuarterlyBalanceSheet ? 'Quarterly' : 'Annual'
  const marketCapMillions = metricValue(metrics, 'marketCapitalization')
  const marketCap = marketCapMillions === null ? null : marketCapMillions * 1_000_000
  const marketCapObject = marketCap === null ? null : {
    value: marketCap,
    currency: 'USD',
    unit: 'USD',
    status: 'reported',
    source: 'Finnhub',
    providerField: 'marketCapitalization',
    sourceUnit: 'millions of USD',
    asOf: responseMetadata.timestamp ?? null,
  }
  const cash = metricValue(metrics, `cashAndCashEquivalents${balanceSheetPeriod}`)
  const totalDebt = metricValue(metrics, `totalDebt${balanceSheetPeriod}`)
  return {
    marketCap,
    canonicalMarketCap: marketCapObject,
    dataUnavailableReasons: {
      epsGrowth: 'Historical EPS values are not confirmed as stock-split comparable.',
      epsGrowth3Y: 'Historical EPS values are not confirmed as stock-split comparable.',
      epsGrowth5Y: 'Historical EPS values are not confirmed as stock-split comparable.',
      forwardPe: 'The provider forward P/E horizon could not be verified; the denominator is not presented as next-fiscal-year or NTM.',
    },
    trailingPe: (() => {
      const value = metricValue(metrics, 'peTTM', 'peBasicExclExtraTTM')
      return value !== null && value > 0 ? value : null
    })(),
    trailingPeStatus: 'provider-reported',
    trailingPeSource: 'Finnhub peTTM',
    providerForwardPe: metricValue(metrics, 'peForward'),
    forwardPe: null,
    forwardPeStatus: 'unavailable',
    forwardPeLabel: 'Forward P/E unavailable: provider estimate horizon is unverified',
    forwardPeSource: 'Finnhub peForward',
    peg: metricValue(metrics, 'pegRatio'),
    priceSales: metricValue(metrics, 'psTTM'),
    priceBook: metricValue(metrics, 'pbQuarterly', 'pbAnnual'),
    evEbitda: metricValue(metrics, 'evEbitdaTTM'),
    enterpriseValue: marketCap === null || cash === null || totalDebt === null
      ? null
      : marketCap + totalDebt - cash,
    eps: metricValue(metrics, 'epsTTM', 'epsBasicExclExtraItemsTTM'),
    revenue: metricValue(metrics, 'revenueTTM'),
    revenueGrowth: growthAsFraction('revenueGrowthTTMYoy'),
    revenueGrowth3Y: growthAsFraction('revenueGrowth3Y'),
    revenueGrowth5Y: growthAsFraction('revenueGrowth5Y'),
    epsGrowth: null,
    epsGrowth3Y: null,
    epsGrowth5Y: null,
    freeCashFlowGrowth: growthAsFraction('freeCashFlowGrowthTTMYoy'),
    operatingIncomeGrowth: growthAsFraction('operatingIncomeGrowthTTMYoy'),
    netIncomeGrowth: growthAsFraction('netIncomeGrowthTTMYoy'),
    grossMargin: growthAsFraction('grossMarginTTM'),
    operatingMargin: growthAsFraction('operatingMarginTTM'),
    netMargin: growthAsFraction('netProfitMarginTTM'),
    roe: growthAsFraction('roeTTM'),
    roa: growthAsFraction('roaTTM'),
    roic: growthAsFraction('roicTTM'),
    netIncome: metricValue(metrics, 'netIncomeTTM'),
    earningsGrowth: null,
    freeCashFlow: metricValue(metrics, 'freeCashFlowTTM'),
    operatingCashFlow: metricValue(metrics, 'operatingCashFlowTTM', 'cashFlowFromOperationsTTM'),
    ebitda: metricValue(metrics, 'ebitdaTTM'),
    cashConversion: metricValue(metrics, 'operatingCashFlowTTM', 'cashFlowFromOperationsTTM') !== null
      && metricValue(metrics, 'netIncomeTTM') > 0
      ? metricValue(metrics, 'operatingCashFlowTTM', 'cashFlowFromOperationsTTM') / metricValue(metrics, 'netIncomeTTM')
      : null,
    fcfYield: marketCap && marketCap > 0 && metricValue(metrics, 'freeCashFlowTTM') !== null
      ? metricValue(metrics, 'freeCashFlowTTM') / marketCap
      : null,
    earningsYield: metricValue(metrics, 'peTTM', 'peBasicExclExtraTTM') > 0
      ? 1 / metricValue(metrics, 'peTTM', 'peBasicExclExtraTTM')
      : null,
    dividendYield: growthAsFraction('dividendYieldIndicatedAnnual'),
    dividendPayoutRatio: growthAsFraction('payoutRatioTTM'),
    dividendGrowth5Y: growthAsFraction('dividendGrowthRate5Y'),
    debtEquity: metricValue(metrics, `totalDebt/totalEquity${balanceSheetPeriod}`),
    debtEquityStatus: metricValue(metrics, `totalDebt/totalEquity${balanceSheetPeriod}`) === null
      ? 'UNAVAILABLE' : 'PROVIDER_REPORTED',
    netDebt: cash !== null && totalDebt !== null ? totalDebt - cash : null,
    currentRatio: metricValue(metrics, `currentRatio${balanceSheetPeriod}`),
    quickRatio: metricValue(metrics, `quickRatio${balanceSheetPeriod}`),
    balanceSheetPeriod: balanceSheetPeriod.toLowerCase(),
    balanceSheetAsOf: null,
    cash,
    totalDebt,
    sharesOutstanding: metricValue(metrics, 'sharesOutstanding'),
    sharesOutstandingGrowth: growthAsFraction('sharesOutstandingGrowthTTMYoy'),
    week52High: metricValue(metrics, '52WeekHigh'),
    week52Low: metricValue(metrics, '52WeekLow'),
    week52Return: growthAsFraction('52WeekPriceReturnDaily'),
  }
}

export function normalizeEarnings(data, now = Date.now()) {
  const earnings = Array.isArray(data?.earnings) ? data.earnings
    : Array.isArray(data) ? data : []
  const calendarRows = Array.isArray(data?.calendar?.earningsCalendar)
    ? data.calendar.earningsCalendar
    : []
  const today = new Date(now)
  today.setUTCHours(0, 0, 0, 0)
  const future = calendarRows
    .filter((item) => {
      const date = validIsoDate(item?.date)
      return date !== null && date >= today
        && (Number.isFinite(item?.epsEstimate) || Number.isFinite(item?.revenueEstimate))
    })
    .sort((left, right) => String(left.date || '').localeCompare(String(right.date || '')))[0] ?? null
  const sorted = earnings
    .filter((item) => item && (item.period || Number.isFinite(item.actual)))
    .filter((item) => {
      const providerPeriod = validIsoDate(item?.period)
      if (!providerPeriod) return true
      return providerPeriod <= today
    })
    .filter((item, index, rows) => rows.findIndex((candidate) => (
      candidate.period === item.period
      && candidate.quarter === item.quarter
      && candidate.year === item.year
    )) === index)
    .sort((left, right) => String(right.period || '').localeCompare(String(left.period || '')))
  const latest = sorted[0] ?? null
  if (!latest) return null
  const epsActual = finiteOrNull(latest.actual)
  const epsEstimate = finiteOrNull(latest.estimate)
  const revenueActual = finiteOrNull(latest.revenueActual)
  const revenueEstimate = finiteOrNull(latest.revenueEstimate)
  let epsConsecutiveBeats = 0
  for (const item of sorted) {
    if (!Number.isFinite(item.actual) || !Number.isFinite(item.estimate)) break
    if (item.actual <= item.estimate) break
    epsConsecutiveBeats += 1
  }
  return {
    latestQuarter: Number.isFinite(latest.quarter) && Number.isFinite(latest.year)
      ? `Q${latest.quarter} FY${latest.year}`
      : null,
    providerPeriod: latest.period || null,
    providerEventDate: latest.period || null,
    reportDate: null,
    fiscalQuarter: Number.isFinite(latest.quarter) ? latest.quarter : null,
    fiscalYear: Number.isFinite(latest.year) ? latest.year : null,
    earningsStatus: 'reported',
    fiscalPeriodStatus: 'ambiguous',
    dateFields: {
      fiscalQuarterEnd: null,
      earningsAnnouncementDate: null,
      upcomingEstimatedDate: future?.date || null,
    },
    epsActual,
    epsEstimate,
    revenueActual,
    revenueEstimate,
    epsSurprise: epsActual !== null && epsEstimate !== null ? epsActual - epsEstimate : null,
    epsSurprisePercent: epsActual !== null && epsEstimate !== null && epsEstimate !== 0
      ? (epsActual - epsEstimate) / Math.abs(epsEstimate)
      : null,
    revenueSurprisePercent: revenueActual !== null && revenueEstimate !== null && revenueEstimate !== 0
      ? (revenueActual - revenueEstimate) / Math.abs(revenueEstimate)
      : null,
    epsConsecutiveBeats: sorted.length ? epsConsecutiveBeats : null,
    nextEarningsDate: future?.date || calendarRows.map((item) => item.date).find(Boolean) || null,
    forwardEps: future ? finiteOrNull(future.epsEstimate) : null,
  }
}

export const finnhubProvider = {
  id: 'finnhub',

  runScreener(payload) {
    return screenerRequest('/run', 'POST', payload)
  },

  getScreenerPage(sessionId, page) {
    return screenerRequest(`/session/${encodeURIComponent(sessionId)}/page/${page}`)
  },

  advanceScreener(sessionId) {
    return screenerRequest(`/session/${encodeURIComponent(sessionId)}/next`, 'POST', {})
  },

  resumeScreener(sessionId) {
    return screenerRequest(`/session/${encodeURIComponent(sessionId)}/resume`, 'POST', {})
  },

  cancelScreener(sessionId) {
    return screenerRequest(`/session/${encodeURIComponent(sessionId)}/cancel`, 'POST', {})
  },

  deleteScreener(sessionId) {
    return screenerRequest(`/session/${encodeURIComponent(sessionId)}`, 'DELETE')
  },

  async searchSymbols(query = '') {
    const response = await request('search', { q: String(query ?? '').trim() })
    const data = (Array.isArray(response.data?.result) ? response.data.result : [])
      .filter((item) => typeof item?.symbol === 'string' && item.symbol && item.type === 'Common Stock')
      .filter((item) => !item.exchange || /NASDAQ|NYSE|NYSE AMERICAN|NYSE ARCA/i.test(item.exchange))
      .map((item) => ({
        symbol: item.symbol.toUpperCase(),
        name: item.description || null,
        exchange: item.exchange || null,
        currency: 'USD',
      }))
    return { data, metadata: metadata(response) }
  },

  async getStockUniverse() {
    const response = await request('universe')
    return {
      data: Array.isArray(response.data) ? response.data.map((item) => ({
        ...item,
        name: item.companyName || item.name || item.symbol,
      })) : [],
      metadata: metadata(response, {
        provider: response.metadata?.provider ?? 'alpaca',
        count: response.metadata?.count ?? 0,
      }),
    }
  },

  async enrichUniverseSymbols(symbols = [], { includeTechnical = false, includeEarnings = false, includeSec = false } = {}) {
    const normalized = [...new Set(symbols.map((symbol) => requireSymbol(symbol)))]
    if (normalized.length === 0 || normalized.length > 10) {
      throw new MarketDataError('Enrich between one and ten symbols at a time.', 'INVALID_QUERY')
    }
    const response = await request('universe/enrich', {
      symbols: normalized.join(','),
      technical: String(includeTechnical),
      earnings: String(includeEarnings),
      sec: String(includeSec),
    })
    const data = (Array.isArray(response.data) ? response.data : []).map((item) => {
      const quote = normalizeQuote(item.symbol, item.data?.quote)
      const metricObject = item.data?.fundamentals?.metric
      const fundamentals = metricObject ? normalizeFundamentals(metricObject) : null
      return {
        symbol: item.symbol,
        status: item.status,
        data: {
          quote: quote ? {
            ...quote,
            metadata: {
              ...quote.metadata,
              stale: item.metadata?.quote?.stale === true,
            },
          } : null,
          fundamentals: fundamentals || item.data?.secFundamentals
            ? { ...(fundamentals ?? {}), ...(item.data?.secFundamentals ?? {}) }
            : null,
          secFundamentals: item.data?.secFundamentals ?? null,
          technical: item.data?.technical ?? null,
          earnings: item.data?.earnings ? normalizeEarnings(item.data.earnings) : null,
        },
        metadata: item.metadata ?? null,
        error: item.error ?? null,
      }
    })
    return { data, metadata: metadata(response, { count: data.length }) }
  },

  async getQuote(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('quote', { symbol: normalized })
    const result = normalizeQuote(normalized, response.data)
    if (!result) {
      throw new MarketDataError(`No Finnhub quote is available for ${normalized}.`, 'INVALID_SYMBOL')
    }
    return { ...result, metadata: { ...result.metadata, stale: response.metadata?.stale === true } }
  },

  async getHistoricalPrices(symbol, range) {
    const normalized = requireSymbol(symbol)
    const response = await request('history', { symbol: normalized, range })
    if (!Array.isArray(response.data)) {
      throw new MarketDataError('Alpaca historical data is unavailable.', 'DATA_UNAVAILABLE')
    }
    return {
      data: response.data,
      range,
      metadata: metadata(response, {
        provider: 'alpaca',
        feed: response.metadata?.feed ?? null,
        feedDescription: response.metadata?.feedDescription ?? null,
        dataTimestamp: response.metadata?.dataTimestamp ?? null,
      }),
    }
  },

  async getCompanyProfile(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('profile', { symbol: normalized })
    const profile = response.data
    if (!profile || !profile.name) {
      throw new MarketDataError(`No Finnhub company profile is available for ${normalized}.`, 'DATA_UNAVAILABLE')
    }
    return {
      data: {
        symbol: normalized,
        companyName: profile.name,
        exchange: profile.exchange || null,
        sector: null,
        industry: profile.finnhubIndustry || null,
        description: null,
        marketCap: finiteOrNull(profile.marketCapitalization) === null
          ? null
          : profile.marketCapitalization * 1_000_000,
        canonicalMarketCap: finiteOrNull(profile.marketCapitalization) === null
          ? null
          : {
              value: profile.marketCapitalization * 1_000_000,
              currency: profile.currency || 'USD',
              unit: 'USD',
              status: 'reported',
              source: 'Finnhub',
              providerField: 'marketCapitalization',
              sourceUnit: 'millions of USD',
              asOf: response.metadata?.timestamp ?? null,
            },
        country: profile.country || null,
        currency: profile.currency || 'USD',
        logo: profile.logo || null,
        website: profile.weburl || null,
      },
      metadata: metadata(response, { exchange: profile.exchange || null, currency: profile.currency || 'USD' }),
    }
  },

  async getFundamentals(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('fundamentals', { symbol: normalized })
    const metrics = response.data?.metric
    if (!metrics || typeof metrics !== 'object') {
      throw new MarketDataError(`Fundamentals are unavailable for ${normalized} under the current provider entitlement.`, 'DATA_UNAVAILABLE')
    }
    return {
      data: normalizeFundamentals(metrics, response.metadata),
      metadata: metadata(response),
    }
  },

  async getAnalystData(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('analyst', { symbol: normalized })
    const raw = response.data?.data ?? response.data ?? {}
    return {
      data: {
        ...raw,
        recommendationConsensus: normalizeRecommendationTrend(
          raw.recommendationConsensus ?? raw.recommendations?.data,
        ),
        peers: normalizePeers(raw.peers?.data),
      },
      metadata: metadata(response),
    }
  },

  async getEarnings(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('earnings', { symbol: normalized })
    const data = normalizeEarnings(response.data)
    if (!data) {
      throw new MarketDataError(`Earnings data is unavailable for ${normalized} under the current provider entitlement.`, 'DATA_UNAVAILABLE')
    }
    return { data, metadata: metadata(response) }
  },

  async getFinancials(symbol, period = 'annual') {
    const normalized = requireSymbol(symbol)
    const normalizedPeriod = period === 'quarterly' ? 'quarterly' : 'annual'
    const response = await request('financials', { symbol: normalized, period: normalizedPeriod })
    const reports = financialReports(response)
    const providerMetadata = financialProviderMetadata(response)
    if (providerMetadata.provider === 'SEC EDGAR' || isNormalizedSecFinancials(reports)) {
      return {
        data: reports,
        metadata: metadata(response, {
          ...providerMetadata,
          provider: 'SEC EDGAR',
          sourceType: providerMetadata.sourceType ?? 'reported filing',
          ticker: normalized,
          companyName: providerMetadata.companyName ?? null,
          cik: providerMetadata.cik ?? null,
          stale: response.metadata?.stale === true || providerMetadata.stale === true,
          cacheTimestamp: providerMetadata.cacheTimestamp ?? providerMetadata.timestamp ?? response.metadata?.timestamp ?? null,
          warning: providerMetadata.warning ?? response.metadata?.warning ?? null,
        }),
      }
    }
    const reportValue = (section, concepts) => {
      const entries = Array.isArray(section) ? section : []
      const normalizedConcepts = concepts.map((concept) => concept.toLowerCase())
      const entry = entries.find((item) => normalizedConcepts.includes(String(item?.concept ?? '').toLowerCase()))
        ?? entries.find((item) => normalizedConcepts.some((concept) => String(item?.label ?? '').toLowerCase().includes(concept)))
      return finiteOrNull(entry?.value)
    }
    const years = reports.map((report) => {
      const income = report?.ic
      const cashFlow = report?.cf
      const balance = report?.bs
      const revenue = reportValue(income, ['revenuefromcontractwithcustomerexcludingassessedtax', 'revenues', 'salesrevenuenet'])
      const costOfRevenue = reportValue(income, ['costofrevenue', 'costofgoodssold', 'costofsales'])
      const grossProfit = reportValue(income, ['grossprofit'])
      const ebit = reportValue(income, ['incomeoperatingaftertax', 'operatingincomeloss'])
      const ebitda = reportValue(income, ['ebitda', 'incomebeforeincometaxesandextraordinaryitems'])
      const pretaxIncome = reportValue(income, ['incomebeforeincometaxes', 'profitlossbeforetax'])
      const operatingCashFlow = reportValue(cashFlow, ['netcashprovidedbyusedinoperatingactivities'])
      const capitalExpenditure = reportValue(cashFlow, ['paymentsforpropertyplantandequipment', 'paymentstoacquirepropertyplantandequipment'])
      const dividendsPaid = reportValue(cashFlow, ['paymentsofdividends'])
      const shareRepurchases = reportValue(cashFlow, ['purchaseofcommonsstock', 'paymentstoacquireorredeemtreasuryshares'])
      const shortTermInvestments = reportValue(balance, ['shortterminvestments', 'marketablesecurities'])
      const cashAndEquivalents = reportValue(balance, ['cashandcashequivalentsatcarryingvalue'])
      const totalCash = shortTermInvestments !== null && cashAndEquivalents !== null
        ? shortTermInvestments + cashAndEquivalents
        : null
      const longTermDebt = reportValue(balance, ['longtermdebtnoncurrent', 'longtermdebtandfinanceleaseobligationsnoncurrent'])
      const shortTermDebt = reportValue(balance, ['longtermdebtcurrent', 'shorttermdebt', 'notespayablecurrent'])
      const totalDebt = reportValue(balance, ['longtermdebtcurrent', 'longtermdebtnoncurrent', 'longtermdebtandfinanceleaseobligationscurrent'])
      const combinedDebt = shortTermDebt !== null || longTermDebt !== null
        ? (shortTermDebt ?? 0) + (longTermDebt ?? 0)
        : totalDebt
      return {
        periodEnd: report?.period || null,
        fiscalYear: finiteOrNull(report?.year),
        fiscalQuarter: normalizedPeriod === 'quarterly'
          && typeof report?.period === 'string'
          ? (() => {
              const explicitQuarter = report.period.match(/Q([1-4])/i)?.[1]
              if (explicitQuarter) return Number(explicitQuarter)
              const date = new Date(`${report.period}T00:00:00Z`)
              if (!Number.isNaN(date.getTime())) return Math.ceil((date.getUTCMonth() + 1) / 3)
              return null
            })()
          : null,
        periodType: normalizedPeriod,
        currency: null,
        revenue,
        costOfRevenue,
        grossProfit,
        netIncome: reportValue(income, ['profitloss', 'netincome', 'netincomeloss']),
        operatingIncome: reportValue(income, ['operatingincome', 'operatingincomeloss']),
        ebit,
        ebitda,
        pretaxIncome,
        basicEPS: reportValue(income, ['earningspersharebasic']),
        dilutedEPS: reportValue(income, ['earningspersharediluted']),
        operatingCashFlow,
        capitalExpenditure,
        dividendsPaid,
        shareRepurchases,
        freeCashFlow: operatingCashFlow !== null && capitalExpenditure !== null
          ? operatingCashFlow - Math.abs(capitalExpenditure)
          : null,
        cashAndEquivalents,
        shortTermInvestments,
        totalCash,
        cash: totalCash,
        shortTermDebt,
        longTermDebt,
        totalDebt: combinedDebt,
        currentAssets: reportValue(balance, ['assetscurrent']),
        currentLiabilities: reportValue(balance, ['liabilitiescurrent']),
        totalAssets: reportValue(balance, ['assets']),
        shareholdersEquity: reportValue(balance, ['stockholdersequity', 'stockholdersequityincludingportionattributabletononcontrollinginterest']),
        sharesOutstanding: reportValue(balance, ['entitycommonstocksharesoutstanding']),
      }
    }).filter((report) => Number.isInteger(report.fiscalYear) || report.periodEnd)
      .sort((left, right) => String(right.periodEnd || '').localeCompare(String(left.periodEnd || '')))

    return {
      data: years,
      metadata: metadata(response, {
        provider: response.metadata?.provider ?? 'finnhub',
        sourceType: response.metadata?.sourceType ?? 'reported filing fallback',
        fallbackReason: response.metadata?.fallbackReason ?? null,
        stale: response.metadata?.stale === true,
        cacheTimestamp: response.metadata?.timestamp ?? null,
      }),
    }
  },

  async getNews(symbol) {
    const normalized = requireSymbol(symbol)
    const response = await request('news', { symbol: normalized })
    const data = (Array.isArray(response.data) ? response.data : []).slice(0, 12).map((item) => ({
      source: item.source || null,
      headline: item.headline || null,
      summary: item.summary || null,
      publishedAt: Number.isFinite(item.datetime) ? new Date(item.datetime * 1000).toISOString() : null,
      url: item.url || null,
    })).filter((item) => item.headline)
    return { data, metadata: metadata(response) }
  },

  async getMarketStatus() {
    const response = await request('status')
    const status = response.data?.isOpen === true ? 'open'
      : response.data?.isOpen === false ? 'closed' : 'unknown'
    return {
      data: {
        status,
        description: response.data?.session || null,
        timezone: response.data?.timezone || null,
      },
      metadata: metadata(response, {
        timestamp: Number.isFinite(response.data?.t) ? new Date(response.data.t * 1000).toISOString() : response.metadata.timestamp,
        marketStatus: status,
      }),
    }
  },

  async getMarketIndices() {
    throw new MarketDataError('Market indices are not available from the current Finnhub integration.', 'DATA_UNAVAILABLE')
  },
}
