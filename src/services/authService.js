import { supabase } from './supabaseClient.js'

function requireClient() {
  if (!supabase) throw new Error('Supabase is unavailable. Please try again later.')
  return supabase
}

export async function loadAccountState(userId) {
  if (!userId) return { profile: null, preferences: null }
  const client = requireClient()
  const [profileResult, preferencesResult] = await Promise.all([
    client.from('profiles').select('*').eq('id', userId).maybeSingle(),
    client.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
  ])
  if (profileResult.error) throw new Error('Unable to load your MarketPilot account.')
  if (preferencesResult.error) throw new Error('Unable to load your preferences.')
  return { profile: profileResult.data, preferences: preferencesResult.data }
}

export const authService = {
  getSession: () => requireClient().auth.getSession(),
  getUser: () => requireClient().auth.getUser(),
  signUp: ({ email, password, firstName, lastName, displayName }) => requireClient().auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        display_name: displayName.trim(),
      },
    },
  }),
  signIn: ({ email, password }) => requireClient().auth.signInWithPassword({ email: email.trim(), password }),
  signOut: () => requireClient().auth.signOut(),
  resendVerification: (email) => requireClient().auth.resend({ type: 'signup', email: email.trim() }),
  requestPasswordReset: (email) => requireClient().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${window.location.pathname}?auth=reset`,
  }),
  updatePassword: (password) => requireClient().auth.updateUser({ password }),
  updateEmail: (email) => requireClient().auth.updateUser({ email: email.trim() }),
  subscribeToAuthChanges: (callback) => requireClient().auth.onAuthStateChange(callback),
  loadAccountState,
  updateProfile: async (userId, fields) => {
    const allowed = {}
    for (const key of ['first_name', 'last_name', 'display_name', 'country', 'timezone']) {
      if (typeof fields[key] === 'string') allowed[key] = fields[key].trim()
    }
    const { data, error } = await requireClient().from('profiles').update(allowed).eq('id', userId).select('*').maybeSingle()
    if (error) throw new Error('Your profile could not be updated safely.')
    return data
  },
  updatePreferences: async (userId, fields) => {
    const allowed = {}
    for (const key of ['language', 'theme', 'density', 'preferred_currency', 'default_landing_page', 'stock_analysis_config', 'stock_analysis_profiles']) {
      if (Object.hasOwn(fields, key)) allowed[key] = fields[key]
    }
    const { data, error } = await requireClient().from('user_preferences').upsert(
      { user_id: userId, ...allowed },
      { onConflict: 'user_id' },
    ).select('*').maybeSingle()
    if (error) throw new Error('Your preferences could not be saved.')
    return data
  },
  listPendingProfiles: async () => {
    const { data, error } = await requireClient().from('profiles')
      .select('*')
      .eq('account_status', 'PENDING_APPROVAL')
      .order('created_at', { ascending: false })
    if (error) throw new Error('Unable to load access requests.')
    return data || []
  },
}
