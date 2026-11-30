import { useState } from 'react'
import { authService } from '../services/authService.js'
import { validateAccount, validateResetPassword, EMAIL_PATTERN } from '../auth/authPolicy.js'
import './AuthPage.css'

export default function AuthPage({ mode: initialMode = 'signin', resetMode = false }) {
  const [mode, setMode] = useState(resetMode ? 'reset' : initialMode)
  const [values, setValues] = useState({ firstName: '', lastName: '', displayName: '', email: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [verificationEmail, setVerificationEmail] = useState('')
  const [resetSent, setResetSent] = useState(false)
  const [resetComplete, setResetComplete] = useState(false)

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (mode === 'signup') {
      const nextErrors = validateAccount(values)
      setErrors(nextErrors)
      if (Object.keys(nextErrors).length) return
    } else if (mode === 'forgot') {
      if (!EMAIL_PATTERN.test(values.email.trim())) {
        setErrors({ email: 'Enter a valid email address.' })
        return
      }
    } else if (mode === 'reset') {
      const nextErrors = validateResetPassword(values.password, values.confirmPassword)
      setErrors(nextErrors)
      if (Object.keys(nextErrors).length) return
    }

    setBusy(true)
    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await authService.signUp({
          email: values.email,
          password: values.password,
          firstName: values.firstName,
          lastName: values.lastName,
          displayName: values.displayName,
        })
        if (signUpError) throw signUpError
        setVerificationEmail(values.email.trim())
        setMode('verify')
        if (data?.session) setMode('verify')
      } else if (mode === 'signin') {
        const { error: signInError } = await authService.signIn({ email: values.email, password: values.password })
        if (signInError) throw signInError
      } else if (mode === 'forgot') {
        await authService.requestPasswordReset(values.email)
        setResetSent(true)
      } else if (mode === 'reset') {
        const { error: updateError } = await authService.updatePassword(values.password)
        if (updateError) throw updateError
        setResetComplete(true)
      }
    } catch (submitError) {
      setError(submitError.message || 'Request could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  async function resend() {
    setBusy(true)
    setError('')
    try {
      const { error: resendError } = await authService.resendVerification(verificationEmail)
      if (resendError) throw resendError
    } catch (resendError) {
      setError(resendError.message || 'Unable to resend the verification email.')
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'signup' ? 'Create Account'
    : mode === 'forgot' ? 'Forgot Password'
      : mode === 'reset' ? 'Reset Password'
        : mode === 'verify' ? 'Verify your email'
          : 'Sign In'

  return (
    <main className="auth-page">
      <section className="auth-brand-panel" aria-label="MarketPilot">
        <div className="auth-brand"><span className="auth-brand-mark"><i /><i /><i /></span><strong>market<span>pilot</span></strong></div>
        <div className="auth-brand-copy"><p>MARKETPILOT</p><h1>Invest with clarity</h1></div>
      </section>
      <section className="auth-form-panel">
        <div className="auth-card">
          {mode === 'verify' ? (
            <>
              <p className="auth-eyebrow">ACCOUNT VERIFICATION</p>
              <h2>Verify your email</h2>
              <p className="auth-copy">We sent a verification link to <strong>{verificationEmail}</strong>.</p>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="auth-primary" type="button" disabled={busy} onClick={resend}>Resend verification</button>
              <button className="auth-link" type="button" onClick={() => setMode('signin')}>Back to Sign In</button>
            </>
          ) : mode === 'forgot' && resetSent ? (
            <>
              <p className="auth-eyebrow">PASSWORD RECOVERY</p>
              <h2>Check your email</h2>
              <p className="auth-copy">If an eligible account exists, we sent password recovery instructions.</p>
              <button className="auth-link" type="button" onClick={() => { setResetSent(false); setMode('signin') }}>Back to Sign In</button>
            </>
          ) : mode === 'reset' && resetComplete ? (
            <>
              <p className="auth-eyebrow">PASSWORD UPDATED</p>
              <h2>Password reset successful</h2>
              <p className="auth-copy">You can now continue securely.</p>
              <button className="auth-primary" type="button" onClick={() => setMode('signin')}>Return to Sign In</button>
            </>
          ) : (
            <>
              <p className="auth-eyebrow">MARKETPILOT ACCOUNT</p>
              <h2>{title}</h2>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <form onSubmit={submit} noValidate>
                {mode === 'signup' && (
                  <div className="auth-name-grid">
                    <label>First Name<input value={values.firstName} maxLength="50" onChange={(event) => update('firstName', event.target.value)} />{errors.firstName && <small>{errors.firstName}</small>}</label>
                    <label>Last Name<input value={values.lastName} maxLength="50" onChange={(event) => update('lastName', event.target.value)} />{errors.lastName && <small>{errors.lastName}</small>}</label>
                  </div>
                )}
                {mode === 'signup' && <label>Display Name<input value={values.displayName} maxLength="50" onChange={(event) => update('displayName', event.target.value)} />{errors.displayName && <small>{errors.displayName}</small>}</label>}
                {mode !== 'reset' && <label>Email<input type="email" autoComplete="email" value={values.email} maxLength="254" onChange={(event) => update('email', event.target.value)} />{errors.email && <small>{errors.email}</small>}</label>}
                {mode !== 'forgot' && <label>{mode === 'reset' ? 'New Password' : 'Password'}<input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={values.password} maxLength="128" onChange={(event) => update('password', event.target.value)} />{errors.password && <small>{errors.password}</small>}</label>}
                {(mode === 'signup' || mode === 'reset') && <label>Confirm Password<input type="password" autoComplete="new-password" value={values.confirmPassword} maxLength="128" onChange={(event) => update('confirmPassword', event.target.value)} />{errors.confirmPassword && <small>{errors.confirmPassword}</small>}</label>}
                {mode === 'signin' && <button className="auth-link auth-forgot" type="button" onClick={() => setMode('forgot')}>Forgot Password?</button>}
                <button className="auth-primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : title}</button>
              </form>
              {mode === 'signin' && <p className="auth-switch">New to MarketPilot? <button type="button" onClick={() => setMode('signup')}>Create Account</button></p>}
              {mode === 'signup' && <p className="auth-switch">Already have an account? <button type="button" onClick={() => setMode('signin')}>Sign In</button></p>}
              {mode === 'forgot' && <button className="auth-link" type="button" onClick={() => setMode('signin')}>Back to Sign In</button>}
            </>
          )}
        </div>
      </section>
    </main>
  )
}
