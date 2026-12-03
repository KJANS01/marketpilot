const STORAGE_KEY = 'marketpilot.stock-analysis-profiles.v1'
const SCHEMA_VERSION = 1
const CHANGE_EVENT = 'marketpilot:stock-analysis-profiles-change'
const NAME_LIMIT = 48

export const STOCK_ANALYSIS_SECTIONS = Object.freeze([
  { id: 'quote', label: 'Company Header and Latest Quote' },
  { id: 'chart', label: 'Historical Chart' },
  { id: 'snapshot', label: 'Long-term Investment Assessment' },
  { id: 'factors', label: 'Bullish Factors, Bearish Factors, Risks and Things to Watch' },
  { id: 'fundamentals', label: 'Key Fundamentals' },
  { id: 'financials', label: 'Annual and Quarterly Financial Statements' },
  { id: 'technicals', label: 'Technical Analysis' },
  { id: 'company', label: 'Company Profile' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'analyst', label: 'Analyst Expectations' },
  { id: 'news', label: 'News' },
  { id: 'dataQuality', label: 'Data Quality' },
  { id: 'valuation', label: 'Valuation' },
  { id: 'growth', label: 'Growth' },
  { id: 'profitability', label: 'Profitability' },
  { id: 'financialHealth', label: 'Financial Health' },
  { id: 'cashFlow', label: 'Cash Flow' },
])

export const FUNDAMENTAL_METRICS = Object.freeze([
  { id: 'marketCap', label: 'Market cap', group: 'Valuation' },
  { id: 'enterpriseValue', label: 'Enterprise value', group: 'Valuation' },
  { id: 'trailingPe', label: 'Trailing P/E', group: 'Valuation' },
  { id: 'forwardPe', label: 'Forward P/E', group: 'Valuation' },
  { id: 'peg', label: 'PEG', group: 'Valuation' },
  { id: 'priceSales', label: 'Price / sales', group: 'Valuation' },
  { id: 'priceBook', label: 'Price / book', group: 'Valuation' },
  { id: 'evEbitda', label: 'EV / EBITDA', group: 'Valuation' },
  { id: 'fcfYield', label: 'FCF yield', group: 'Valuation' },
  { id: 'earningsYield', label: 'Earnings yield', group: 'Valuation' },
  { id: 'revenueGrowth', label: 'Revenue growth — Latest FY YoY', group: 'Growth' },
  { id: 'revenueGrowth3Y', label: 'Revenue 3-year CAGR', group: 'Growth' },
  { id: 'revenueGrowth5Y', label: 'Revenue 5-year CAGR', group: 'Growth' },
  { id: 'epsGrowth', label: 'EPS growth YoY', group: 'Growth' },
  { id: 'epsGrowth3Y', label: 'EPS 3-year CAGR', group: 'Growth' },
  { id: 'epsGrowth5Y', label: 'EPS 5-year CAGR', group: 'Growth' },
  { id: 'operatingIncomeGrowth', label: 'Operating income growth', group: 'Growth' },
  { id: 'netIncomeGrowth', label: 'Net income growth', group: 'Growth' },
  { id: 'freeCashFlowGrowth', label: 'FCF growth', group: 'Growth' },
  { id: 'grossMargin', label: 'Gross margin', group: 'Profitability' },
  { id: 'operatingMargin', label: 'Operating margin', group: 'Profitability' },
  { id: 'netMargin', label: 'Net margin', group: 'Profitability' },
  { id: 'roe', label: 'ROE', group: 'Profitability' },
  { id: 'roa', label: 'ROA', group: 'Profitability' },
  { id: 'roic', label: 'ROIC', group: 'Profitability' },
  { id: 'cash', label: 'Cash', group: 'Financial Health' },
  { id: 'totalDebt', label: 'Total debt', group: 'Financial Health' },
  { id: 'netDebt', label: 'Net debt', group: 'Financial Health' },
  { id: 'debtEquity', label: 'Debt / equity', group: 'Financial Health' },
  { id: 'currentRatio', label: 'Current ratio', group: 'Financial Health' },
  { id: 'quickRatio', label: 'Quick ratio', group: 'Financial Health' },
  { id: 'operatingCashFlow', label: 'Operating cash flow', group: 'Cash Flow' },
  { id: 'capitalExpenditure', label: 'Capital expenditure', group: 'Cash Flow' },
  { id: 'freeCashFlow', label: 'Free cash flow', group: 'Cash Flow' },
  { id: 'cashConversion', label: 'Cash conversion', group: 'Cash Flow' },
  { id: 'dividendYield', label: 'Dividend yield', group: 'Shareholder Returns' },
  { id: 'dividendPayoutRatio', label: 'Payout ratio', group: 'Shareholder Returns' },
  { id: 'dividendGrowth5Y', label: 'Dividend growth', group: 'Shareholder Returns' },
  { id: 'week52Return', label: '52-week performance', group: 'Shareholder Returns' },
  { id: 'week52High', label: '52-week high', group: 'Shareholder Returns' },
  { id: 'week52Low', label: '52-week low', group: 'Shareholder Returns' },
  { id: 'revenue', label: 'Revenue TTM', group: 'Cash Flow' },
  { id: 'netIncome', label: 'Net income TTM', group: 'Profitability' },
  { id: 'eps', label: 'EPS', group: 'Profitability' },
  { id: 'earningsGrowth', label: 'Earnings growth', group: 'Growth' },
])

export const FINANCIAL_ROWS = Object.freeze([
  { id: 'revenue', label: 'Revenue' },
  { id: 'grossProfit', label: 'Gross profit' },
  { id: 'operatingIncome', label: 'Operating income' },
  { id: 'netIncome', label: 'Net income' },
  { id: 'dilutedEPS', label: 'Diluted EPS' },
  { id: 'operatingCashFlow', label: 'Operating cash flow' },
  { id: 'capitalExpenditure', label: 'Capital expenditure' },
  { id: 'freeCashFlow', label: 'Free cash flow' },
])

export const TECHNICAL_METRICS = Object.freeze([
  'RSI (14)', 'SMA (20)', 'SMA (50)', 'SMA (200)', 'EMA (12 / 26)',
  'MACD', 'MACD signal', 'Volume average (20)', 'Relative volume', 'Trend context',
])

function defaultConfig() {
  return {
    sections: STOCK_ANALYSIS_SECTIONS.map(({ id }) => id),
    sectionOrder: STOCK_ANALYSIS_SECTIONS.map(({ id }) => id),
    fundamentalMetrics: FUNDAMENTAL_METRICS.map(({ id }) => id),
    financialRows: FINANCIAL_ROWS.map(({ id }) => id),
    technicalMetrics: [...TECHNICAL_METRICS],
    chart: {
      range: '1M',
      mode: 'line',
      showTooltip: true,
      showVolume: true,
      showLatestQuote: true,
      showSource: true,
      showTimestamp: true,
      showRangeSelector: true,
      showModeSelector: true,
    },
    financials: {
      quarterlySummary: true,
      annualSummary: true,
      quarterlyMatrix: true,
      annualMatrix: true,
      yoy: true,
      previousQuarter: true,
      cagr3Y: true,
      cagr5Y: true,
      sourceBadges: true,
      trendCharts: true,
    },
    explanations: { fundamentals: 'on-click', technicals: 'on-click' },
    news: { maxStories: 10, showSource: true, showPublishedTime: true, showSummary: true, showExternalLink: true, sort: 'newest' },
    analysis: { signal: true, bullish: true, bearish: true, risks: true, thingsToWatch: true, why: true, coverage: true },
    defaultSection: 'chart',
    density: 'cozy',
    defaultAnalysisView: 'long-term-investor',
    annualHistoryLength: 10,
    periods: {
      growthPeriod: 'Latest FY',
      latestFY: true,
      ttm: true,
      quarterly: false,
      cagr3Y: true,
      cagr5Y: true,
    },
    technical: {
      sma20: false,
      sma50: true,
      sma200: true,
      ema12: true,
      ema26: true,
      rsi: true,
      macd: true,
      volume: true,
    },
    transparency: {
      showSources: true,
      showPeriods: true,
      showQuality: true,
      showCalculations: true,
      showUnavailable: true,
      dataQualityDetails: true,
    },
  }
}

function configure(base, updates) {
  const config = structuredClone(base)
  config.sections = updates.sections ?? config.sections
  config.sectionOrder = updates.sectionOrder ?? config.sectionOrder
  config.fundamentalMetrics = updates.fundamentalMetrics ?? config.fundamentalMetrics
  config.financialRows = updates.financialRows ?? config.financialRows
  config.technicalMetrics = updates.technicalMetrics ?? config.technicalMetrics
  config.chart = { ...config.chart, ...updates.chart }
  config.financials = { ...config.financials, ...updates.financials }
  config.explanations = { ...config.explanations, ...updates.explanations }
  config.news = { ...config.news, ...updates.news }
  config.analysis = { ...config.analysis, ...updates.analysis }
  config.defaultSection = updates.defaultSection ?? config.defaultSection
  config.density = updates.density ?? config.density
  config.defaultAnalysisView = updates.defaultAnalysisView ?? config.defaultAnalysisView
  config.annualHistoryLength = updates.annualHistoryLength ?? config.annualHistoryLength
  config.periods = { ...config.periods, ...updates.periods }
  config.technical = { ...config.technical, ...updates.technical }
  config.transparency = { ...config.transparency, ...updates.transparency }
  return config
}

const BASE = defaultConfig()
const allSectionIds = BASE.sections
const standardConfig = configure(BASE, {
  sections: ['quote', 'chart', 'snapshot', 'fundamentals', 'financials', 'technicals', 'earnings', 'news', 'company', 'factors'],
})
const longTermConfig = configure(standardConfig, {
  sectionOrder: ['quote', 'chart', 'fundamentals', 'financials', 'snapshot', 'earnings', 'technicals', 'company', 'news', 'factors'],
  chart: { range: '5Y', mode: 'line' },
  technicalMetrics: ['Trend context', 'SMA (50)', 'SMA (200)'],
  fundamentalMetrics: BASE.fundamentalMetrics.filter((id) => !['week52High', 'week52Low', 'relativeVolume'].includes(id)),
})
const technicalConfig = configure(standardConfig, {
  sectionOrder: ['quote', 'chart', 'technicals', 'snapshot', 'factors', 'fundamentals', 'financials', 'earnings', 'news', 'company'],
  chart: { range: '1Y', mode: 'candles' },
})
const growthMetricOrder = [
  'revenueGrowth', 'revenueGrowth3Y', 'revenueGrowth5Y', 'epsGrowth', 'epsGrowth3Y',
  'epsGrowth5Y', 'operatingIncomeGrowth', 'netIncomeGrowth', 'freeCashFlowGrowth',
  'grossMargin', 'operatingMargin', 'netMargin', 'trailingPe', 'forwardPe', 'peg',
]
const earningsConfig = configure(standardConfig, {
  sectionOrder: ['quote', 'earnings', 'financials', 'chart', 'fundamentals', 'news', 'snapshot', 'factors', 'technicals', 'company'],
  financials: { quarterlySummary: true, quarterlyMatrix: true },
})
const builtInDefinitions = [
  { id: 'standard', name: 'Standard', description: 'Balanced company research across fundamentals, financials and market context.', config: standardConfig },
  { id: 'long-term-investor', name: 'Long-term Investor', description: 'Emphasizes long-range financial history, margins, cash flow and valuation.', config: longTermConfig },
  { id: 'growth-research', name: 'Growth Research', description: 'Prioritizes growth metrics, estimates, earnings and historical context.', config: configure(standardConfig, { sectionOrder: ['quote', 'fundamentals', 'financials', 'earnings', 'snapshot', 'factors', 'chart', 'technicals', 'news', 'company'], fundamentalMetrics: growthMetricOrder.filter((id) => BASE.fundamentalMetrics.includes(id)) }) },
  { id: 'value-research', name: 'Value Research', description: 'Focuses on valuation, cash generation, balance-sheet metrics and financial statements.', config: configure(standardConfig, { sectionOrder: ['quote', 'fundamentals', 'financials', 'snapshot', 'factors', 'chart', 'earnings', 'technicals', 'company', 'news'], fundamentalMetrics: BASE.fundamentalMetrics.filter((id) => ['trailingPe', 'forwardPe', 'priceBook', 'evEbitda', 'fcfYield', 'earningsYield', 'cash', 'totalDebt', 'netDebt', 'currentRatio', 'debtEquity', 'grossMargin', 'operatingMargin', 'netMargin', 'operatingCashFlow', 'capitalExpenditure', 'freeCashFlow'].includes(id)) }) },
  { id: 'technical-analysis', name: 'Technical Analysis', description: 'Centers historical price action, technical indicators and volume.', config: technicalConfig },
  { id: 'earnings-review', name: 'Earnings Review', description: 'Emphasizes quarterly statements, aligned comparisons and reported estimates.', config: earningsConfig },
]

function createBuiltIns() {
  return builtInDefinitions.map((profile) => ({
    ...profile,
    builtIn: true,
    updatedAt: null,
  }))
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function mergeStockAnalysisConfig(savedConfig) {
  const defaults = defaultConfig()
  if (!isRecord(savedConfig)) return structuredClone(defaults)
  return {
    ...defaults,
    ...savedConfig,
    chart: { ...defaults.chart, ...savedConfig.chart },
    financials: { ...defaults.financials, ...savedConfig.financials },
    explanations: { ...defaults.explanations, ...savedConfig.explanations },
    news: { ...defaults.news, ...savedConfig.news },
    analysis: { ...defaults.analysis, ...savedConfig.analysis },
    periods: { ...defaults.periods, ...savedConfig.periods },
    technical: { ...defaults.technical, ...savedConfig.technical },
    transparency: { ...defaults.transparency, ...savedConfig.transparency },
  }
}

function uniqueKnownIds(value, allowed) {
  return Array.isArray(value)
    && value.every((id) => typeof id === 'string' && allowed.includes(id))
    && new Set(value).size === value.length
}

export function validateProfileConfig(config) {
  if (!isRecord(config)
    || !uniqueKnownIds(config.sections, allSectionIds)
    || !uniqueKnownIds(config.sectionOrder, allSectionIds)
    || !uniqueKnownIds(config.fundamentalMetrics, BASE.fundamentalMetrics)
    || !uniqueKnownIds(config.financialRows, BASE.financialRows)
    || !uniqueKnownIds(config.technicalMetrics, BASE.technicalMetrics)
    || !isRecord(config.chart) || !isRecord(config.financials)
    || !isRecord(config.explanations) || !isRecord(config.news)
    || !isRecord(config.analysis)
    || !isRecord(config.periods)
    || !isRecord(config.technical)
    || !isRecord(config.transparency)
    || !['1D', '1W', '1M', '3M', '6M', '1Y', '5Y'].includes(config.chart.range)
    || !['line', 'candles'].includes(config.chart.mode)
    || !['always', 'on-click', 'hidden'].includes(config.explanations.fundamentals)
    || !['always', 'on-click', 'hidden'].includes(config.explanations.technicals)
    || ![5, 10, 20].includes(config.news.maxStories)
    || !['newest', 'relevance'].includes(config.news.sort)
    || !['cozy', 'compact'].includes(config.density)
    || !['1D', '1W', '1M', '3M', '6M', '1Y', '5Y'].includes(config.chart.range)
    || !allSectionIds.includes(config.defaultSection)) return false
  const booleans = [
    ...['showTooltip', 'showVolume', 'showLatestQuote', 'showSource', 'showTimestamp', 'showRangeSelector', 'showModeSelector']
      .map((key) => config.chart[key]),
    ...['quarterlySummary', 'annualSummary', 'quarterlyMatrix', 'annualMatrix', 'yoy', 'previousQuarter', 'cagr3Y', 'cagr5Y', 'sourceBadges', 'trendCharts']
      .map((key) => config.financials[key]),
    ...['showSource', 'showPublishedTime', 'showSummary', 'showExternalLink'].map((key) => config.news[key]),
    ...['signal', 'bullish', 'bearish', 'risks', 'thingsToWatch', 'why', 'coverage'].map((key) => config.analysis[key]),
    ...['latestFY', 'ttm', 'quarterly', 'cagr3Y', 'cagr5Y'].map((key) => config.periods[key]),
    ...['sma20', 'sma50', 'sma200', 'ema12', 'ema26', 'rsi', 'macd', 'volume'].map((key) => config.technical[key]),
    ...['showSources', 'showPeriods', 'showQuality', 'showCalculations', 'showUnavailable', 'dataQualityDetails'].map((key) => config.transparency[key]),
  ]
  return booleans.every((value) => typeof value === 'boolean')
    && ['Latest FY', 'TTM', 'Latest quarter', '3Y CAGR', '5Y CAGR'].includes(config.periods.growthPeriod)
    && Number.isInteger(config.annualHistoryLength) && config.annualHistoryLength >= 3 && config.annualHistoryLength <= 20
}

function validProfile(profile) {
  return isRecord(profile)
    && typeof profile.id === 'string' && profile.id.length > 0
    && typeof profile.name === 'string' && profile.name.trim().length > 0 && profile.name.length <= NAME_LIMIT
    && typeof profile.description === 'string'
    && typeof profile.builtIn === 'boolean'
    && (profile.updatedAt === null || typeof profile.updatedAt === 'string')
    && validateProfileConfig(profile.config)
}

function initialState() {
  const profiles = createBuiltIns()
  return {
    schemaVersion: SCHEMA_VERSION,
    activeProfileId: 'standard',
    defaultProfileId: 'standard',
    profiles,
  }
}

export function createStockAnalysisProfileService(storage = null, eventTarget = null, { now = () => new Date().toISOString() } = {}) {
  const listeners = new Set()
  let state = initialState()
  let committedState = structuredClone(state)

  function persist() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch (error) {
      state = structuredClone(committedState)
      throw new Error('Unable to save Stock Analysis profiles in this browser.', { cause: error })
    }
    committedState = structuredClone(state)
    if (eventTarget && typeof Event !== 'undefined') eventTarget.dispatchEvent(new Event(CHANGE_EVENT))
    listeners.forEach((listener) => listener(getState()))
    return true
  }

  function getState() {
    return structuredClone(state)
  }

  function uniqueName(name, exceptId = null) {
    const normalized = String(name ?? '').trim().toLocaleLowerCase()
    return !state.profiles.some((profile) => profile.id !== exceptId
      && profile.name.trim().toLocaleLowerCase() === normalized)
  }

  function validateName(name, exceptId = null) {
    const trimmed = String(name ?? '').trim()
    if (!trimmed) throw new TypeError('Profile name is required.')
    if (trimmed.length > NAME_LIMIT) throw new RangeError(`Profile names must be ${NAME_LIMIT} characters or fewer.`)
    if (!uniqueName(trimmed, exceptId)) throw new TypeError('A profile with this name already exists.')
    return trimmed
  }

  function restoreBuiltInProfiles() {
    const builtIns = createBuiltIns()
    const builtInIds = new Set(builtIns.map(({ id }) => id))
    const customs = state.profiles.filter((profile) => !builtInIds.has(profile.id))
    state.profiles = [...builtIns, ...customs]
    if (!state.profiles.some((profile) => profile.id === state.defaultProfileId)) state.defaultProfileId = 'standard'
    if (!state.profiles.some((profile) => profile.id === state.activeProfileId)) state.activeProfileId = state.defaultProfileId
    persist()
    return getProfiles()
  }

  function load() {
    if (!storage) return getState()
    try {
      const raw = storage.getItem(STORAGE_KEY)
      if (!raw) return getState()
      const saved = JSON.parse(raw)
      if (!isRecord(saved) || !Array.isArray(saved.profiles)) throw new TypeError('Invalid profile storage.')
      const migratedProfiles = saved.profiles
        .filter(isRecord)
        .map((profile) => ({ ...profile, config: mergeStockAnalysisConfig(profile.config) }))
        .filter(validProfile)
      const validProfiles = migratedProfiles
      const builtInById = new Map(createBuiltIns().map((profile) => [profile.id, profile]))
      const merged = validProfiles.map((profile) => builtInById.has(profile.id)
        ? { ...builtInById.get(profile.id), ...profile, builtIn: true }
        : profile)
      const uniqueProfiles = []
      const seenIds = new Set()
      const seenNames = new Set()
      for (const profile of merged) {
        const name = profile.name.trim().toLocaleLowerCase()
        if (seenIds.has(profile.id) || seenNames.has(name)) continue
        seenIds.add(profile.id)
        seenNames.add(name)
        uniqueProfiles.push(profile)
      }
      const standard = builtInById.get('standard')
      if (!uniqueProfiles.some((profile) => profile.id === 'standard')) uniqueProfiles.unshift(standard)
      const ids = new Set(uniqueProfiles.map((profile) => profile.id))
      state = {
        schemaVersion: SCHEMA_VERSION,
        profiles: uniqueProfiles,
        activeProfileId: ids.has(saved.activeProfileId) ? saved.activeProfileId : 'standard',
        defaultProfileId: ids.has(saved.defaultProfileId) ? saved.defaultProfileId : 'standard',
      }
      committedState = structuredClone(state)
      if (saved.schemaVersion !== SCHEMA_VERSION || validProfiles.length !== saved.profiles.length) {
        try {
          persist()
        } catch {
          committedState = structuredClone(state)
        }
      }
    } catch {
      state = initialState()
      committedState = structuredClone(state)
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch {
        return getState()
      }
    }
    return getState()
  }

  function getProfiles() {
    return getState().profiles
  }

  function getProfile(id) {
    const profile = state.profiles.find((item) => item.id === id)
    return profile ? structuredClone(profile) : null
  }

  function saveProfile(profile, { asNew = false } = {}) {
    if (!isRecord(profile) || !validateProfileConfig(profile.config)) throw new TypeError('Invalid profile configuration.')
    const id = asNew ? `custom-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`
      : String(profile.id ?? '')
    const existing = state.profiles.find((item) => item.id === id)
    if (!asNew && !existing) throw new TypeError('Profile does not exist.')
    const name = validateName(profile.name, asNew ? null : id)
    const saved = {
      id,
      name,
      description: String(profile.description ?? '').trim(),
      builtIn: existing?.builtIn ?? false,
      updatedAt: now(),
      config: structuredClone(profile.config),
    }
    if (asNew) state.profiles.push(saved)
    else state.profiles = state.profiles.map((item) => item.id === id ? saved : item)
    if (profile.isDefault) state.defaultProfileId = id
    persist()
    return structuredClone(saved)
  }

  function setDefaultProfile(id) {
    if (!state.profiles.some((profile) => profile.id === id)) throw new TypeError('Profile does not exist.')
    state.defaultProfileId = id
    persist()
    return getProfile(id)
  }

  function setActiveProfile(id) {
    if (!state.profiles.some((profile) => profile.id === id)) throw new TypeError('Profile does not exist.')
    state.activeProfileId = id
    persist()
    return getProfile(id)
  }

  function deleteProfile(id) {
    const profile = getProfile(id)
    if (!profile) return false
    if (profile.builtIn) throw new TypeError('Built-in profiles cannot be deleted.')
    state.profiles = state.profiles.filter((item) => item.id !== id)
    if (state.defaultProfileId === id) state.defaultProfileId = 'standard'
    if (state.activeProfileId === id) state.activeProfileId = state.defaultProfileId
    persist()
    return true
  }

  return {
    load,
    getProfiles,
    getProfile,
    getDefaultProfile: () => getProfile(state.defaultProfileId) ?? getProfile('standard'),
    getActiveProfile: () => getProfile(state.activeProfileId) ?? getProfile(state.defaultProfileId) ?? getProfile('standard'),
    createProfile(profile) {
      return saveProfile(profile, { asNew: true })
    },
    updateProfile(profile) {
      return saveProfile(profile)
    },
    duplicateProfile(id) {
      const source = getProfile(id)
      if (!source) throw new TypeError('Profile does not exist.')
      let suffix = 1
      let name = `${source.name} copy`
      while (!uniqueName(name)) {
        suffix += 1
        name = `${source.name} copy ${suffix}`
      }
      return saveProfile({
        ...source,
        id: '',
        name,
        isDefault: false,
      }, { asNew: true })
    },
    renameProfile(id, name) {
      const profile = getProfile(id)
      if (!profile) throw new TypeError('Profile does not exist.')
      return saveProfile({ ...profile, name })
    },
    deleteProfile,
    setDefaultProfile,
    setActiveProfile,
    resetBuiltInProfile(id) {
      const builtIn = createBuiltIns().find((profile) => profile.id === id)
      if (!builtIn) throw new TypeError('Built-in profile does not exist.')
      const existing = getProfile(id)
      state.profiles = existing
        ? state.profiles.map((profile) => profile.id === id ? builtIn : profile)
        : [...state.profiles, builtIn]
      persist()
      return getProfile(id)
    },
    restoreBuiltInProfiles,
    restoreStandardProfile() {
      state.profiles = state.profiles.map((profile) => profile.id === 'standard' ? createBuiltIns()[0] : profile)
      if (!state.profiles.some((profile) => profile.id === 'standard')) state.profiles.unshift(createBuiltIns()[0])
      state.defaultProfileId = 'standard'
      state.activeProfileId = 'standard'
      persist()
      return getProfile('standard')
    },
    subscribe(callback) {
      listeners.add(callback)
      const storageListener = (event) => {
        if (event.key === STORAGE_KEY || event.key === null) {
          load()
          callback(getState())
        }
      }
      eventTarget?.addEventListener?.('storage', storageListener)
      return () => {
        listeners.delete(callback)
        eventTarget?.removeEventListener?.('storage', storageListener)
      }
    },
  }
}

let profileStorage = null
if (typeof window !== 'undefined') {
  try {
    profileStorage = window.localStorage
  } catch {
    profileStorage = null
  }
}

// Components use this service boundary so persistence can later move to an authenticated account store.
export const stockAnalysisProfileService = createStockAnalysisProfileService(profileStorage, typeof window !== 'undefined' ? window : null)
stockAnalysisProfileService.load()
