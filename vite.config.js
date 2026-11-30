import react from '@vitejs/plugin-react'
import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'

const allowedSupabaseVariables = new Set([
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
])
const forbiddenClientSecrets = new Set([
  'VITE_FINNHUB_API_KEY',
  'VITE_ALPACA_API_KEY',
  'VITE_ALPACA_SECRET_KEY',
  'VITE_SEC_CONTACT_EMAIL',
])

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), '')
  const environmentNames = Object.keys({ ...environment, ...process.env })
  const unsupportedSupabaseVariables = environmentNames.filter(
    (name) => name.startsWith('VITE_SUPABASE_') && !allowedSupabaseVariables.has(name),
  )
  const exposedServerSecrets = environmentNames.filter((name) => forbiddenClientSecrets.has(name))

  if (unsupportedSupabaseVariables.length > 0) {
    throw new Error(`Unsupported Vite Supabase variables: ${unsupportedSupabaseVariables.join(', ')}`)
  }
  if (exposedServerSecrets.length > 0) {
    throw new Error(`Server-only credentials must not use Vite variables: ${exposedServerSecrets.join(', ')}`)
  }

  return {
    plugins: [react()],
    envPrefix: [
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_PUBLISHABLE_KEY',
      'VITE_MARKET_DATA_PROVIDER',
      'VITE_STOCK_UNIVERSE_ENABLED',
    ],
    server: {
      proxy: {
        '/api': 'http://127.0.0.1:3001',
      },
    },
  }
})
