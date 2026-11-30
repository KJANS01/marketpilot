export class MarketDataError extends Error {
  constructor(message, code = 'MARKET_DATA_ERROR', details = {}) {
    super(message)
    this.name = 'MarketDataError'
    this.code = code
    this.details = details
  }
}
