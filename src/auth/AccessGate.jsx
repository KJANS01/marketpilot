import { authService } from '../services/authService.js'
import { useAuth } from './AuthContext.jsx'
import AuthPage from '../pages/AuthPage.jsx'

async function signOut() {
  await authService.signOut()
}

export function LoadingGate() {
  return (
    <main className="gate-page" role="status" aria-live="polite">
      <div className="gate-card"><span className="gate-spinner" /><h1>Securing MarketPilot</h1><p>Verifying your session and account access…</p></div>
    </main>
  )
}

export function AccountGate({ children }) {
  const { session, authUser, profile, accountStatus, loading, authError, refreshAccount } = useAuth()
  const resetMode = new URLSearchParams(window.location.search).get('auth') === 'reset'

  if (loading) return <LoadingGate />
  if (!session || !authUser) return <AuthPage resetMode={resetMode} />
  if (!profile || !accountStatus) {
    return (
      <main className="gate-page">
        <section className="gate-card gate-error"><p className="gate-eyebrow">ACCOUNT ACCESS</p><h1>Account unavailable</h1><p>We could not verify a complete MarketPilot profile. Access has been stopped securely.</p><button type="button" onClick={signOut}>Sign Out</button></section>
      </main>
    )
  }
  if (accountStatus === 'PENDING_APPROVAL') {
    const displayName = profile.display_name || profile.displayName || authUser.user_metadata?.display_name || authUser.email
    return (
      <main className="gate-page">
        <section className="gate-card">
          <p className="gate-eyebrow">ACCESS REQUEST PENDING</p>
          <h1>Access request pending</h1>
          <p>Your email has been verified. Your MarketPilot account is awaiting administrator approval.</p>
          <dl><div><dt>Display name</dt><dd>{displayName}</dd></div><div><dt>Email</dt><dd>{authUser.email}</dd></div>{profile.created_at && <div><dt>Request date</dt><dd>{new Date(profile.created_at).toLocaleString()}</dd></div>}</dl>
          {authError && <p className="gate-error-text">{authError}</p>}
          <div className="gate-actions"><button type="button" onClick={refreshAccount}>Refresh Status</button><button type="button" className="gate-secondary" onClick={signOut}>Sign Out</button></div>
        </section>
      </main>
    )
  }
  if (accountStatus === 'REJECTED') {
    return (
      <main className="gate-page"><section className="gate-card gate-error"><p className="gate-eyebrow">ACCESS DENIED</p><h1>Access request rejected</h1><p>This account does not have access to MarketPilot.</p><button type="button" onClick={signOut}>Sign Out</button></section></main>
    )
  }
  if (accountStatus === 'SUSPENDED') {
    return (
      <main className="gate-page"><section className="gate-card gate-error"><p className="gate-eyebrow">ACCOUNT SUSPENDED</p><h1>Account suspended</h1><p>This MarketPilot account is currently suspended.</p><button type="button" onClick={signOut}>Sign Out</button></section></main>
    )
  }
  if (accountStatus !== 'APPROVED') {
    return (
      <main className="gate-page"><section className="gate-card gate-error"><p className="gate-eyebrow">ACCOUNT ACCESS</p><h1>Account unavailable</h1><p>Your account status could not be verified. Access has been stopped securely.</p><button type="button" onClick={signOut}>Sign Out</button></section></main>
    )
  }
  return children
}
