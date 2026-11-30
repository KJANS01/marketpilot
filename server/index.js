import process from 'node:process'
import { createMarketApiServer } from './marketApi.js'

const port = Number(process.env.API_PORT ?? 3001)
const server = createMarketApiServer()

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`MarketPilot API listening on 127.0.0.1:${port}\n`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
