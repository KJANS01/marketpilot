import { createMarketApiServer } from '../server/marketApi.js'

const server = createMarketApiServer()
const [handler] = server.listeners('request')

if (typeof handler !== 'function') {
  throw new Error('MarketPilot API request handler could not be initialized.')
}

export default function marketPilotApiHandler(request, response) {
  return handler(request, response)
}
