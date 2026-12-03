/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { authService } from '../services/authService.js'
import { supabaseConfigured } from '../services/supabaseClient.js'
import { setLocale, normalizeLocale } from '../i18n.js'

const AuthContext = createContext(null)

function readStoredTheme(preferences) {
  if (preferences?.theme === 'light' || preferences?.theme === 'dark') return preferences.theme
  return 'system'
}

function applyTheme(theme, density = 'cozy') {
  const resolved = theme === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme
  document.documentElement.dataset.theme = resolved
  document.documentElement.dataset.density = density
  document.documentElement.style.colorScheme = resolved
}

function applyLocale(language) {
  setLocale(normalizeLocale(language))
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [authUser, setAuthUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [preferences, setPreferences] = useState(null)
  const [loading, setLoading] = useState(supabaseConfigured)
  const [authError, setAuthError] = useState(supabaseConfigured ? '' : 'Supabase is unavailable.')

  async function resolveSession(nextSession) {
    if (!nextSession?.user) {
      setSession(null)
      setAuthUser(null)
      setProfile(null)
      setPreferences(null)
      setLoading(false)
      applyTheme('light', 'cozy')
      applyLocale('en')
      return
    }
    setLoading(true)
    setSession(nextSession)
    setAuthUser(nextSession.user)
    try {
      const account = await authService.loadAccountState(nextSession.user.id)
      setProfile(account.profile)
      setPreferences(account.preferences)
      applyTheme(readStoredTheme(account.preferences), account.preferences?.density || 'cozy')
      applyLocale(account.preferences?.language)
    } catch (error) {
      setAuthError(error.message)
      setProfile(null)
      setPreferences(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let subscription
    let active = true
    if (!supabaseConfigured) {
      return
    }

    authService.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setAuthError('Unable to resolve your secure session.')
      resolveSession(data?.session)
    })

    subscription = authService.subscribeToAuthChanges((_event, nextSession) => {
      if (!active) return
      resolveSession(nextSession)
    })
    return () => {
      active = false
      subscription?.data?.subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (preferences?.theme !== 'system') return
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const handler = () => applyTheme('system', preferences.density || 'cozy')
    media?.addEventListener?.('change', handler)
    return () => media?.removeEventListener?.('change', handler)
  }, [preferences])

  const accountStatus = profile?.account_status || null
  const role = profile?.role || null
  const value = useMemo(() => ({
    session,
    authUser,
    profile,
    preferences,
    accountStatus,
    role,
    isAdmin: role === 'ADMIN',
    loading,
    authError,
    refreshAccount: () => resolveSession(session),
    setPreferencesLocally: (next) => {
      setPreferences(next)
      applyTheme(readStoredTheme(next), next?.density || 'cozy')
      applyLocale(next?.language)
    },
  }), [session, authUser, profile, preferences, accountStatus, role, loading, authError])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
