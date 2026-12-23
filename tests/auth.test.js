import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { registerRequest } from '../src/api/auth.api.js'
import { showAuthError } from '../src/features/auth/authErrors.js'
import { loginSchema, registrationSchema, toNationalDigits } from '../src/schemas/auth.schema.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('authentication form validation', async (t) => {
  const credentials = { mobileNumber: '9876543210', password: 'TestPassword1', confirmPassword: 'TestPassword1' }

  await t.test('both forms send ten national digits with a single +91 prefix', () => {
    for (const schema of [loginSchema, registrationSchema]) {
      assert.equal(schema.parse(credentials).mobileNumber, '+919876543210')
      for (const mobileNumber of ['+919876543210', '12345678901', '98765 43210', '987654321x']) {
        assert.equal(schema.safeParse({ ...credentials, mobileNumber }).success, false)
      }
    }
  })

  await t.test('mobile input keeps only the ten national digits from typed or pasted values', () => {
    for (const raw of ['9876543210', '+91 98765 43210', '+919876543210', '098765-43210', '98765432109999']) {
      assert.equal(toNationalDigits(raw), '9876543210')
    }
    assert.equal(toNationalDigits('98a7'), '987')
  })

  await t.test('rejects invalid and missing mobile numbers and passwords', () => {
    assert.equal(loginSchema.safeParse({ mobileNumber: '123', password: 'test' }).success, false)
    assert.equal(loginSchema.safeParse({ mobileNumber: '+1 202 555 0101', password: '   ' }).success, false)
    const result = loginSchema.safeParse({ mobileNumber: '', password: '' })
    assert.equal(result.success, false)
    assert.deepEqual(result.error.issues.map((issue) => issue.path[0]).sort(), ['mobileNumber', 'password'])
  })

  await t.test('rejects missing and mismatched confirmations', () => {
    const missing = registrationSchema.safeParse({ ...credentials, confirmPassword: '' })
    const mismatch = registrationSchema.safeParse({ ...credentials, confirmPassword: 'different' })
    assert.equal(missing.success, false)
    assert.equal(mismatch.success, false)
    assert.equal(mismatch.error.issues.some((issue) => issue.path[0] === 'confirmPassword'), true)
    assert.equal(registrationSchema.safeParse(credentials).success, true)
  })

  await t.test('registration accepts five characters without complexity rules but rejects shorter passwords', () => {
    for (const password of ['12345', 'abcde', 'ABCDE', '!!!!!']) {
      assert.equal(registrationSchema.safeParse({ ...credentials, password, confirmPassword: password }).success, true)
    }
    for (const password of ['', '1234', '     ']) {
      assert.equal(registrationSchema.safeParse({ ...credentials, password, confirmPassword: password }).success, false)
    }
    assert.equal(loginSchema.safeParse({ ...credentials, password: '1234' }).success, true)
  })

  await t.test('new passwords retain the 72-byte UTF-8 hashing limit', () => {
    for (const password of ['a'.repeat(72), '\u00e9'.repeat(36)]) {
      assert.equal(registrationSchema.safeParse({ ...credentials, password, confirmPassword: password }).success, true)
    }
    for (const password of ['a'.repeat(73), '\u00e9'.repeat(37)]) {
      const result = registrationSchema.safeParse({ ...credentials, password, confirmPassword: password })
      assert.equal(result.success, false)
      assert.equal(result.error.issues.some((issue) => issue.path[0] === 'password' && issue.message === 'Use at most 72 UTF-8 bytes.'), true)
    }
  })
})

test('registration service sends the public backend contract and reports duplicate numbers', async () => {
  let duplicate = false
  const credentials = { mobileNumber: '+12025550101', password: 'TestPassword1', confirmPassword: 'TestPassword1' }
  useAuthStore.getState().setAccessToken('test-access')
  apiClient.defaults.adapter = async (config) => {
    assert.equal(config.url, '/auth/register')
    assert.equal(config.method, 'post')
    assert.equal(config.withCredentials, true)
    assert.equal(config.headers.has('Authorization'), false)
    const body = JSON.parse(config.data)
    assert.equal(body.mobileNumber === credentials.mobileNumber && body.password === credentials.password && body.confirmPassword === credentials.confirmPassword, true)
    if (duplicate) {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
        status: 409,
        data: { success: false, message: 'Mobile number already registered', errorCode: 'MOBILE_ALREADY_REGISTERED', errors: null },
        config,
      })
    }
    return { data: { success: true, message: 'Success', data: null }, status: 201, statusText: 'Created', headers: {}, config }
  }

  assert.equal(await registerRequest(credentials), null)
  assert.equal(useAuthStore.getState().isAuthenticated, false)
  duplicate = true
  await assert.rejects(registerRequest(credentials), (error) => error.status === 409 && error.errorCode === 'MOBILE_ALREADY_REGISTERED')
})

test('backend validation errors are presented on the relevant field', () => {
  const errors = []
  const setError = (field, error) => errors.push({ field, message: error.message })
  const summary = showAuthError({ errorCode: 'MOBILE_ALREADY_REGISTERED', message: 'Mobile number already registered', errors: null }, setError, ['mobileNumber', 'password'])
  assert.equal(summary, null)
  assert.equal(errors[0].field, 'mobileNumber')
  assert.equal(errors[0].message, 'Mobile number already registered')
  assert.equal(showAuthError({ errorCode: 'INVALID_CREDENTIALS' }, setError, []), 'The mobile number or password is incorrect.')
  assert.equal(showAuthError({ errorCode: 'VALIDATION_ERROR', message: 'Request validation failed', errors: { unexpected: 'invalid' } }, setError, []), 'Request validation failed')
})
