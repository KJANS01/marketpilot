import { createMarketApiServer } from '../server/marketApi.js'

const server = createMarketApiServer()

export default function handler(request, response) {
  server.emit('request', request, response)
}
