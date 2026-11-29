import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { getRepayment, listOutstanding, listRepayments } from '../src/api/repayment.api.js'
import { repaymentFormSchema, repaymentPayload } from '../src/features/repayments/repaymentForm.js'
import { getCurrentLoan } from '../src/features/repayments/repaymentQueries.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { useAuthStore } from '../src/store/auth.store.js'
import { compareCurrency } from '../src/utils/currency.js'

const loan = '{"originalTransactionId":9007199254740993,"type":"LEND","originalAmount":99999999999999999.99,"totalRepaid":0.01,"remainingAmount":99999999999999999.98,"personAccountId":3,"personAccountName":"Person","transactionDate":"2026-01-01","dueDate":null,"status":"PARTIALLY_REPAID","overdue":false}'
const repayment = '{"id":7,"originalTransactionId":9007199254740993,"repaymentTransactionId":8,"type":"REPAYMENT_RECEIVED","amount":0.01,"accountId":1,"personAccountId":3,"transactionDate":"2026-01-02","description":null,"createdAt":"2026-01-02T00:00:00Z"}'
const values = { originalTransactionId: '9007199254740993', accountId: '1', amount: '0.01', transactionDate: '2026-01-02', description: '' }

test('repayment validation and comparisons preserve exact precision', () => {
  assert.equal(repaymentFormSchema.safeParse(values).success, true)
  assert.equal(repaymentFormSchema.safeParse({ ...values, amount: '0.00' }).success, false)
  assert.equal(repaymentFormSchema.safeParse({ ...values, amount: '1.001' }).success, false)
  assert.equal(repaymentFormSchema.safeParse({ ...values, originalTransactionId: '0' }).success, false)
  assert.equal(compareCurrency('99999999999999999.99', '99999999999999999.98'), 1)
  assert.equal(compareCurrency('1.0', '1.00'), 0)
  assert.equal(compareCurrency('-0.01', '0'), -1)
  assert.deepEqual(repaymentPayload(values), { originalTransactionId: values.originalTransactionId, accountId: '1', amount: '0.01', transactionDate: '2026-01-02' })
})

test('repayment endpoints preserve schemas, pagination, filters, and find the selected loan', async () => {
  const original = apiClient.defaults.adapter
  const calls = []
  apiClient.defaults.adapter = async (config) => {
    calls.push(config)
    const data = config.url === '/repayments/7' ? repayment
      : config.url === '/repayments/outstanding'
        ? `{"items":${config.params.page === 0 && config.params.size === 100 ? '[]' : `[${loan}]`},"page":${config.params.page},"size":${config.params.size},"totalElements":101,"totalPages":2}`
        : `{"items":[${repayment}],"page":0,"size":12,"totalElements":1,"totalPages":1}`
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` }
  }
  try {
    const params = { type: 'LEND', status: 'PARTIALLY_REPAID', personAccountId: '3', dueDate: '2026-02-01', overdue: 'false', page: 0, size: 12 }
    const page = await listOutstanding({ params })
    assert.deepEqual(calls[0].params, params)
    assert.equal(page.items[0].remainingAmount, '99999999999999999.98')
    assert.equal((await getRepayment('7')).repaymentTransactionId, '8')
    assert.equal((await listRepayments({})).items[0].originalTransactionId, '9007199254740993')
    await listRepayments({ originalId: '9007199254740993', page: 0 })
    assert.equal(calls[3].url, '/transactions/9007199254740993/repayments')
    const current = await getCurrentLoan(page.items[0])
    assert.equal(current.originalTransactionId, '9007199254740993')
    assert.deepEqual(calls.slice(4).map((call) => call.params.page), [0, 1])
    await assert.rejects(getCurrentLoan({ ...page.items[0], personAccountId: '4' }), /selected loan has changed/)
  } finally { apiClient.defaults.adapter = original }
})

test('repayment retries share durable financial recovery and retain the same key', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 1 })
  const calls = []
  apiClient.defaults.adapter = async (config) => {
    calls.push({ path: config.url, key: config.headers.get('Idempotency-Key'), body: config.data })
    if (calls.length === 1) throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    return { status: 201, config, headers: {}, data: `{"success":true,"data":${repayment}}` }
  }
  try {
    await assert.rejects(executeTransaction('1', { kind: 'repayment', payload: repaymentPayload(values) }))
    assert.equal(readPendingOperation('1').kind, 'repayment')
    await assert.rejects(executeTransaction('1', { kind: 'reverse', id: '1' }), /financial operation is unresolved/)
    const result = await executeTransaction('1')
    assert.equal(result.type, 'REPAYMENT_RECEIVED')
    assert.deepEqual(calls[0], calls[1])
    assert.match(calls[0].body, /"originalTransactionId":9007199254740993/)
    assert.equal(calls[0].path, '/repayments')
    assert.equal(readPendingOperation('1'), null)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})
