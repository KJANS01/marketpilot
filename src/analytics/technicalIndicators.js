function validNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

export function simpleMovingAverage(values, period) {
  if (!Number.isInteger(period) || period < 1) return []
  let total = 0
  let invalidCount = 0
  return values.map((value, index) => {
    if (validNumber(value)) total += value
    else invalidCount += 1

    const expiredIndex = index - period
    if (expiredIndex >= 0) {
      const expiredValue = values[expiredIndex]
      if (validNumber(expiredValue)) total -= expiredValue
      else invalidCount -= 1
    }

    return index >= period - 1 && invalidCount === 0 ? total / period : null
  })
}

export function exponentialMovingAverage(values, period) {
  if (!Number.isInteger(period) || period < 1) return []
  const result = Array(values.length).fill(null)
  const multiplier = 2 / (period + 1)
  let seedValues = []
  let previousEma = null

  values.forEach((value, index) => {
    if (!validNumber(value)) {
      seedValues = []
      previousEma = null
      return
    }

    if (previousEma === null) {
      seedValues.push(value)
      if (seedValues.length === period) {
        previousEma = seedValues.reduce((sum, item) => sum + item, 0) / period
        result[index] = previousEma
      }
      return
    }

    previousEma = (value - previousEma) * multiplier + previousEma
    result[index] = previousEma
  })

  return result
}

export function relativeStrengthIndex(values, period = 14) {
  if (!Number.isInteger(period) || period < 1) return []
  const result = Array(values.length).fill(null)
  let changes = []
  let averageGain = null
  let averageLoss = null

  for (let index = 1; index < values.length; index += 1) {
    const difference = values[index] - values[index - 1]
    if (!Number.isFinite(difference)) {
      changes = []
      averageGain = null
      averageLoss = null
      continue
    }

    if (averageGain === null || averageLoss === null) {
      changes.push(difference)
      if (changes.length < period) continue
      averageGain = changes.reduce((total, change) => total + Math.max(0, change), 0) / period
      averageLoss = changes.reduce((total, change) => total + Math.max(0, -change), 0) / period
      changes = []
      result[index] = rsiValue(averageGain, averageLoss)
      continue
    }

    averageGain = (averageGain * (period - 1) + Math.max(0, difference)) / period
    averageLoss = (averageLoss * (period - 1) + Math.max(0, -difference)) / period
    result[index] = rsiValue(averageGain, averageLoss)
  }
  return result
}

function rsiValue(averageGain, averageLoss) {
  if (averageGain === 0 && averageLoss === 0) return 50
  if (averageLoss === 0) return 100
  if (averageGain === 0) return 0
  const relativeStrength = averageGain / averageLoss
  return 100 - 100 / (1 + relativeStrength)
}

export function movingAverageConvergenceDivergence(values, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const fast = exponentialMovingAverage(values, fastPeriod)
  const slow = exponentialMovingAverage(values, slowPeriod)
  const line = fast.map((value, index) => (
    value === null || slow[index] === null ? null : value - slow[index]
  ))
  const compactLine = line.filter(validNumber)
  const compactSignal = exponentialMovingAverage(compactLine, signalPeriod)
  let signalIndex = 0
  const signal = line.map((value) => {
    if (value === null) return null
    const result = compactSignal[signalIndex]
    signalIndex += 1
    return result
  })
  const histogram = line.map((value, index) => (
    value === null || signal[index] === null ? null : value - signal[index]
  ))
  return { line, signal, histogram }
}

function latest(values) {
  const value = values.at(-1)
  return validNumber(value) ? value : null
}

export function calculateTechnicalIndicators(candles = []) {
  const closes = candles.map((candle) => candle?.close)
  const volumes = candles.map((candle) => candle?.volume)
  const macd = movingAverageConvergenceDivergence(closes)
  const volumeAverageSeries = simpleMovingAverage(volumes, 20)
  const currentVolume = latest(volumes)
  const averageVolume = latest(volumeAverageSeries)
  const latestClose = latest(closes)
  const sma50 = latest(simpleMovingAverage(closes, 50))
  const sma200 = latest(simpleMovingAverage(closes, 200))
  const trendContext = latestClose === null || sma50 === null || sma200 === null
    ? null
    : latestClose > sma50 && latestClose > sma200 ? 'Above 50/200 SMA'
      : latestClose < sma50 && latestClose < sma200 ? 'Below 50/200 SMA'
        : 'Mixed vs. averages'

  return {
    sma20: latest(simpleMovingAverage(closes, 20)),
    sma50,
    sma200,
    ema12: latest(exponentialMovingAverage(closes, 12)),
    ema26: latest(exponentialMovingAverage(closes, 26)),
    rsi14: latest(relativeStrengthIndex(closes, 14)),
    macd: latest(macd.line),
    macdSignal: latest(macd.signal),
    macdHistogram: latest(macd.histogram),
    averageVolume,
    currentVolume,
    relativeVolume: averageVolume > 0 && currentVolume !== null ? currentVolume / averageVolume : null,
    trendContext,
  }
}
