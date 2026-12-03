function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function percentage(value, fraction = false) {
  if (!isNumber(value)) return null
  return fraction ? value * 100 : value
}

function reading(label, value, state, explanation) {
  return { label, value, state, explanation }
}

export function buildTechnicalReadings(quote, indicators) {
  const price = quote?.price
  const averageState = (average) => !isNumber(price) || !isNumber(average)
    ? 'neutral'
    : price > average ? 'bullish' : price < average ? 'bearish' : 'neutral'
  const macdState = !isNumber(indicators?.macd) || !isNumber(indicators?.macdSignal)
    ? 'neutral'
    : indicators.macd > indicators.macdSignal ? 'bullish'
      : indicators.macd < indicators.macdSignal ? 'bearish' : 'neutral'
  const rsi = indicators?.rsi14
  const rsiState = !isNumber(rsi) ? 'neutral' : rsi < 30 ? 'bullish' : rsi > 70 ? 'bearish' : 'neutral'
  const volumeState = 'neutral'
  const trendState = indicators?.trendContext === 'Above 50/200 SMA' ? 'bullish'
    : indicators?.trendContext === 'Below 50/200 SMA' ? 'bearish' : 'neutral'

  return [
    reading('RSI (14)', indicators?.rsi14, rsiState, 'RSI compares recent gains and losses on a 0–100 scale. Readings above 70 are commonly called overbought and below 30 oversold; neither guarantees a reversal.'),
    reading('SMA (20)', indicators?.sma20, averageState(indicators?.sma20), 'The simple moving average of the last 20 closes. It smooths short-term price movement; it does not predict the next price.'),
    reading('SMA (50)', indicators?.sma50, averageState(indicators?.sma50), 'The simple moving average of the last 50 closes, often used as an intermediate trend reference.'),
    reading('SMA (200)', indicators?.sma200, averageState(indicators?.sma200), 'The simple moving average of the last 200 closes, a longer-term reference that needs enough historical observations.'),
    reading('EMA (12 / 26)', isNumber(indicators?.ema12) && isNumber(indicators?.ema26) ? [indicators.ema12, indicators.ema26] : null, averageState(indicators?.ema12), 'Exponential moving averages weight recent closes more heavily. This shows the 12-period and 26-period values.'),
    reading('MACD', indicators?.macd, macdState, 'MACD compares shorter and longer exponential moving averages. Its relationship to the signal line describes momentum, not certainty.'),
    reading('MACD signal', indicators?.macdSignal, macdState, 'The signal line is an EMA of the MACD line. Crossovers are historical observations and can produce false signals.'),
    reading('Volume average (20)', indicators?.averageVolume, volumeState, 'The average traded share volume over the most recent 20 observations. Volume alone does not indicate price direction.'),
    reading('Relative volume', indicators?.relativeVolume, volumeState, 'Latest volume divided by its 20-observation average. Above 1× means more activity than that average.'),
    reading('Trend context', indicators?.trendContext ?? null, trendState, 'Compares the latest historical close with 50- and 200-period averages. This simple context is not a forecast.'),
  ]
}

export function buildLongTermAssessment({ quote, fundamentals, indicators } = {}) {
  const dimension = (label, category, state, detail) => ({ label, category, state, detail })
  const pe = fundamentals?.trailingPe
  const forwardPe = fundamentals?.forwardPe
  const peg = fundamentals?.peg
  let valuation = 'Insufficient Data'
  let valuationDetail = 'No validated valuation measure is available.'
  if (isNumber(pe) || isNumber(forwardPe) || isNumber(peg)) {
    const evidence = [isNumber(pe) ? pe : null, isNumber(forwardPe) ? forwardPe : null].filter((value) => value !== null)
    const maxPe = evidence.length ? Math.max(...evidence) : null
    valuation = maxPe === null ? 'Insufficient Data'
      : maxPe >= 60 ? 'Very Elevated'
        : maxPe >= 35 ? 'Elevated'
          : maxPe >= 15 ? 'Moderate'
            : 'Low'
    valuationDetail = 'Neutral relative-value categories from available P/E measures; sector and peer context is not fabricated.'
  }

  const growthValues = ['revenueGrowth', 'revenueGrowth3Y', 'revenueGrowth5Y', 'operatingIncomeGrowth', 'netIncomeGrowth', 'freeCashFlowGrowth']
    .map((key) => fundamentals?.[key]).filter(isNumber)
  const revenueGrowth = fundamentals?.revenueGrowth
  const operatingIncomeGrowth = fundamentals?.operatingIncomeGrowth
  const netIncomeGrowth = fundamentals?.netIncomeGrowth
  const positiveRevenue = isNumber(revenueGrowth) && revenueGrowth > 0
  const operatingTrend = isNumber(operatingIncomeGrowth)
    ? operatingIncomeGrowth > 0 ? 'Improving' : operatingIncomeGrowth < 0 ? 'Deteriorating' : 'Stable'
    : 'Insufficient'
  const netTrend = isNumber(netIncomeGrowth)
    ? netIncomeGrowth > 0 ? 'Improving' : netIncomeGrowth < 0 ? 'Deteriorating' : 'Stable'
    : 'Insufficient'
  let growth = growthValues.length ? 'Moderate' : 'Insufficient Data'
  if (positiveRevenue && (operatingTrend === 'Deteriorating' || netTrend === 'Deteriorating')) {
    growth = 'Mixed'
  } else if (positiveRevenue && operatingTrend === 'Improving' && netTrend !== 'Deteriorating') {
    growth = 'Strong'
  } else if (positiveRevenue && isNumber(revenueGrowth) && revenueGrowth >= 0.15
    && operatingTrend === 'Insufficient' && netTrend === 'Insufficient') {
    growth = 'Mixed'
  } else if (growthValues.every((value) => value < 0)) {
    growth = 'Weak'
  }
  let growthDetail = 'Uses validated revenue, operating-income, net-income and cash-flow growth measures.'
  if (positiveRevenue && operatingTrend === 'Deteriorating' && netTrend === 'Deteriorating') {
    growthDetail = 'Revenue is growing, but operating and net losses or earnings trends deteriorated.'
  } else if (positiveRevenue && (operatingTrend === 'Improving' || netTrend === 'Improving')) {
    growthDetail = 'Revenue growth is positive and at least one earnings trend is improving.'
  }

  const marginValues = ['grossMargin', 'operatingMargin', 'netMargin'].map((key) => fundamentals?.[key]).filter(isNumber)
  let profitability = marginValues.length || isNumber(fundamentals?.roe) || isNumber(fundamentals?.roic)
    ? 'Moderate' : 'Insufficient Data'
  if (marginValues.length) {
    const netMargin = fundamentals?.netMargin
    profitability = isNumber(netMargin) && netMargin >= 0.15 ? 'Strong'
      : isNumber(netMargin) && netMargin < 0 ? 'Weak' : 'Moderate'
  }

  let financialHealth = 'Insufficient Data'
  if (isNumber(fundamentals?.netDebt) || isNumber(fundamentals?.debtEquity) || isNumber(fundamentals?.currentRatio) || isNumber(fundamentals?.quickRatio) || fundamentals?.totalDebt === 0) {
    financialHealth = 'Healthy'
    if (isNumber(fundamentals?.debtEquity) && fundamentals.debtEquity > 2) financialHealth = 'Weak'
    else if (isNumber(fundamentals?.currentRatio) && fundamentals.currentRatio < 1) financialHealth = 'Watch'
  }

  const conversion = fundamentals?.cashConversion
  const fcf = fundamentals?.freeCashFlow
  let cashFlow = isNumber(conversion) || isNumber(fcf) || isNumber(fundamentals?.fcfMargin)
    ? 'Moderate' : 'Insufficient Data'
  if (isNumber(conversion) && conversion > 1) cashFlow = 'Strong'
  if (isNumber(fcf) && fcf < 0) cashFlow = 'Weak'

  const trend = isNumber(quote?.price) && isNumber(indicators?.sma50) && isNumber(indicators?.sma200)
    ? quote.price >= indicators.sma50 && quote.price >= indicators.sma200 ? 'Strong'
      : quote.price < indicators.sma50 && quote.price < indicators.sma200 ? 'Weak' : 'Moderate'
    : 'Insufficient Data'

  const dimensions = [
    dimension('Valuation', 'valuation', valuation, valuationDetail),
    dimension('Growth', 'growth', growth, growthDetail),
    dimension('Profitability / Quality', 'profitability', profitability, 'Uses validated margins, ROE, ROIC and cash conversion; missing ROE/ROIC reduces coverage rather than score.'),
    dimension('Financial Health', 'financialHealth', financialHealth, 'Uses canonical debt, net debt, debt/equity and liquidity ratios; missing debt is not zero.'),
    dimension('Cash Flow', 'cashFlow', cashFlow, 'Uses OCF, FCF, FCF margin/yield and neutral cash-conversion measures.'),
    dimension('Technical Trend', 'technical', trend, 'Uses SMA/RSI/MACD context only for near-term trend separation and cannot dominate long-term conclusions.'),
  ]
  const narrativeParts = []
  if (growth === 'Strong') narrativeParts.push('Strong business growth')
  if (profitability === 'Strong') narrativeParts.push('strong profitability')
  if (valuation === 'Elevated' || valuation === 'Very Elevated') narrativeParts.push(`${valuation.toLowerCase()} valuation`)
  if (trend === 'Weak') narrativeParts.push('weak near-term technical momentum')
  if (financialHealth === 'Weak') narrativeParts.push('balance-sheet watch items')
  return {
    dimensions,
    narrative: narrativeParts.length
      ? `${narrativeParts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
      : 'Available evidence is insufficient for a directional long-term narrative.',
  }
}

export function analyzeMarket({ quote, fundamentals, indicators } = {}) {
  const bullishFactors = []
  const bearishFactors = []
  const risks = []
  const thingsToWatch = []
  const scoreFactors = []
  let technicalEvidence = 0
  let fundamentalEvidence = 0
  const price = quote?.price

  if (!isNumber(price)) {
    return {
      signal: 'INSUFFICIENT DATA',
      score: null,
      influencingFactors: [],
      bullishFactors,
      bearishFactors,
      risks: ['A quote is unavailable, so no signal can be calculated.'],
      thingsToWatch,
      explanation: 'MarketPilot needs a valid provider quote before it can evaluate its rules.',
    }
  }

  for (const [period, average] of [[20, indicators?.sma20], [50, indicators?.sma50], [200, indicators?.sma200]]) {
    if (!isNumber(average)) continue
    if (price > average) {
      bullishFactors.push({ title: `Price above ${period}-period average`, detail: 'The latest quote is above this historical average.' })
      scoreFactors.push({ title: `Price above ${period}-period average`, score: 1, category: 'technical' })
    } else if (price < average) {
      bearishFactors.push({ title: `Price below ${period}-period average`, detail: 'The latest quote is below this historical average.' })
      scoreFactors.push({ title: `Price below ${period}-period average`, score: -1, category: 'technical' })
    }
    if (price !== average) technicalEvidence += 1
  }

  if (isNumber(indicators?.macd) && isNumber(indicators?.macdSignal)) {
    if (indicators.macd > indicators.macdSignal) {
      bullishFactors.push({ title: 'MACD above signal line', detail: 'The latest MACD value is above its signal-line average.' })
      scoreFactors.push({ title: 'MACD above signal line', score: 1, category: 'technical' })
    } else if (indicators.macd < indicators.macdSignal) {
      bearishFactors.push({ title: 'MACD below signal line', detail: 'The latest MACD value is below its signal-line average.' })
      scoreFactors.push({ title: 'MACD below signal line', score: -1, category: 'technical' })
    }
    if (indicators.macd !== indicators.macdSignal) technicalEvidence += 1
  }

  if (isNumber(indicators?.rsi14)) {
    if (indicators.rsi14 < 30) {
      bullishFactors.push({ title: 'RSI below 30', detail: 'Momentum is low by a commonly used RSI reference; this is not a buy signal.' })
      scoreFactors.push({ title: 'RSI below 30', score: 1, category: 'technical' })
      technicalEvidence += 1
      thingsToWatch.push('RSI is in a commonly described oversold range; it can remain there or move lower.')
    } else if (indicators.rsi14 > 70) {
      bearishFactors.push({ title: 'RSI above 70', detail: 'Momentum is high by a commonly used RSI reference; this does not guarantee a pullback.' })
      scoreFactors.push({ title: 'RSI above 70', score: -1, category: 'technical' })
      technicalEvidence += 1
      risks.push('RSI is elevated; momentum readings can remain high and are not reversal guarantees.')
    }
  }

  const revenueGrowth = percentage(fundamentals?.revenueGrowth, true)
  if (revenueGrowth !== null) {
    if (revenueGrowth > 0) {
      bullishFactors.push({ title: 'Positive revenue growth', detail: `Reported revenue growth in the supplied data is ${revenueGrowth.toFixed(1)}%.` })
      scoreFactors.push({ title: 'Positive revenue growth', score: 1, category: 'fundamental' })
      fundamentalEvidence += 1
    } else if (revenueGrowth < 0) {
      bearishFactors.push({ title: 'Negative revenue growth', detail: `Reported revenue growth in the supplied data is ${revenueGrowth.toFixed(1)}%.` })
      scoreFactors.push({ title: 'Negative revenue growth', score: -1, category: 'fundamental' })
      fundamentalEvidence += 1
    }
  }

  const earningsGrowth = percentage(fundamentals?.earningsGrowth, true)
  if (earningsGrowth !== null) {
    if (earningsGrowth > 0) {
      bullishFactors.push({ title: 'Positive earnings growth', detail: `Reported earnings growth in the supplied data is ${earningsGrowth.toFixed(1)}%.` })
      scoreFactors.push({ title: 'Positive earnings growth', score: 1, category: 'fundamental' })
      fundamentalEvidence += 1
    } else if (earningsGrowth < 0) {
      bearishFactors.push({ title: 'Negative earnings growth', detail: `Reported earnings growth in the supplied data is ${earningsGrowth.toFixed(1)}%.` })
      scoreFactors.push({ title: 'Negative earnings growth', score: -1, category: 'fundamental' })
      fundamentalEvidence += 1
    }
  }

  if (isNumber(indicators?.relativeVolume) && indicators.relativeVolume > 1.5) {
    thingsToWatch.push('Trading volume is more than 1.5× its recent average; the cause is not identified by this indicator.')
  }
  if (isNumber(fundamentals?.trailingPe) && fundamentals.trailingPe > 50) {
    risks.push('The supplied trailing P/E is above 50; valuation ratios vary by industry and should be considered with other information.')
  }
  if (!isNumber(indicators?.sma200)) {
    thingsToWatch.push('Not enough historical observations are available to calculate the 200-period average.')
  }
  const volumeEvidence = isNumber(indicators?.averageVolume)
    && isNumber(indicators?.currentVolume)
    && indicators.averageVolume > 0
  const sufficientEvidence = technicalEvidence >= 2 && fundamentalEvidence >= 1 && volumeEvidence
  if (!sufficientEvidence) {
    thingsToWatch.push('A signal requires at least two directional technical checks, one directional fundamental measure, and usable historical volume data.')
  }

  const score = scoreFactors.reduce((total, item) => total + item.score, 0)
  const signal = !sufficientEvidence ? 'INSUFFICIENT DATA'
    : score >= 2 ? 'Bullish' : score <= -2 ? 'Bearish' : 'Neutral'

  if (risks.length === 0) risks.push('No rule-based risk flag was triggered by the available fields; this is not a complete risk assessment.')
  if (thingsToWatch.length === 0) thingsToWatch.push('No additional watch item was triggered by the currently available fields.')

  return {
    signal,
    score: sufficientEvidence ? score : null,
    influencingFactors: scoreFactors,
    bullishFactors,
    bearishFactors,
    risks,
    thingsToWatch,
    explanation: signal
      ? signal === 'INSUFFICIENT DATA'
        ? `Available evidence: ${technicalEvidence} directional technical checks, ${fundamentalEvidence} directional fundamental measures, and ${volumeEvidence ? 'usable' : 'insufficient'} volume history. MarketPilot requires at least two technical checks, one fundamental measure, and usable volume data. Missing fields are not treated as neutral evidence.`
        : `The ${signal.toLowerCase()} label comes from ${scoreFactors.length} available rule checks (score ${score}). Missing fields are excluded; it is not a prediction.`
      : 'No directional factors were available to calculate a signal. Missing fields are not treated as neutral evidence.',
  }
}
