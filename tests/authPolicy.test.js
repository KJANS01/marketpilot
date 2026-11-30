import test from 'node:test'
import assert from 'node:assert/strict'
import { getAccessGate, validateAccount, validateResetPassword } from '../src/auth/authPolicy.js'

test('account validation covers required and malformed fields', () => {
  const errors = validateAccount({
    firstName: '',
    lastName: ' ',
    displayName: 'x',
    email: 'not-an-email',
    password: 'short',
    confirmPassword: 'different',
  })
  assert.ok(errors.firstName)
  assert.ok(errors.lastName)
  assert.ok(errors.displayName)
  assert.ok(errors.email)
  assert.ok(errors.password)
  assert.ok(errors.confirmPassword)

  assert.deepEqual(validateAccount({
    firstName: ' Ada ',
    lastName: ' Lovelace ',
    displayName: 'Ada',
    email: 'ada@example.com',
    password: 'long-enough',
    confirmPassword: 'long-enough',
  }), {})
})

test('reset password validation requires matching secure length', () => {
  assert.deepEqual(validateResetPassword('12345678', '12345678'), {})
  assert.ok(validateResetPassword('short', 'different').password)
  assert.ok(validateResetPassword('12345678', '87654321').confirmPassword)
})

test('access gating fails closed and recognizes every account state', () => {
  assert.equal(getAccessGate(null), 'missing')
  assert.equal(getAccessGate({}), 'missing')
  assert.equal(getAccessGate({ account_status: 'APPROVED' }), 'approved')
  assert.equal(getAccessGate({ account_status: 'PENDING_APPROVAL' }), 'pending')
  assert.equal(getAccessGate({ account_status: 'REJECTED' }), 'rejected')
  assert.equal(getAccessGate({ account_status: 'SUSPENDED' }), 'suspended')
  assert.equal(getAccessGate({ account_status: 'UNKNOWN' }), 'missing')
})
