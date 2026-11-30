import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './design-tokens.css'
import App from './App.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import { AccountGate } from './auth/AccessGate.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <AccountGate>
        <App />
      </AccountGate>
    </AuthProvider>
  </StrictMode>,
)
