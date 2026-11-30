export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateAccount(values) {
  const errors = {}
  if (!values.firstName?.trim()) errors.firstName = 'First name is required.'
  if (!values.lastName?.trim()) errors.lastName = 'Last name is required.'
  const displayName = values.displayName?.trim() || ''
  if (displayName.length < 2 || displayName.length > 50) errors.displayName = 'Display name must be between 2 and 50 characters.'
  if (!EMAIL_PATTERN.test(values.email?.trim() || '')) errors.email = 'Enter a valid email address.'
  if (!values.password || values.password.length < 8) errors.password = 'Password must be at least 8 characters.'
  if (values.password !== values.confirmPassword) errors.confirmPassword = 'Passwords do not match.'
  return errors
}

export function validateResetPassword(password, confirmation) {
  const errors = {}
  if (!password || password.length < 8) errors.password = 'Password must be at least 8 characters.'
  if (password !== confirmation) errors.confirmPassword = 'Passwords do not match.'
  return errors
}

export function getAccessGate(profile) {
  if (!profile || !profile.account_status) return 'missing'
  if (profile.account_status === 'APPROVED') return 'approved'
  if (profile.account_status === 'PENDING_APPROVAL') return 'pending'
  if (profile.account_status === 'REJECTED') return 'rejected'
  if (profile.account_status === 'SUSPENDED') return 'suspended'
  return 'missing'
}
