import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { getRecentTransactions, getTransaction, listTransactions, transactionBody } from '../src/api/transaction.api.js'
import { fixedAccountField, transactionFormSchema, transactionPayload } from '../src/features/transactions/transactionForm.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { useAuthStore } from '../src/store/auth.store.js'
import { createAppQueryClient } from '../src/app/queryClient.js'
import { invalidateTransactionEffects } from '../src/features/transactions/transactionQueries.js'

const base = { type: 'EXPENSE', amount: '12.30', transactionDate: '2026-01-01', sourceAccountId: '1', destinationAccountId: '2', personAccountId: '3', categoryId: '4', dueDate: '2026-02-01', description: 'Lunch', notes: '' }
const response = '{"id":10,"type":"EXPENSE","amount":12.30,"transactionDate":"2026-01-01","sourceAccountId":1,"destinationAccountId":null,"personAccountId":null,"categoryId":4,"dueDate":null,"description":null,"notes":null,"status":"POSTED","revision":0,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'

test('transaction forms validate all types and exclude irrelevant fields', () => {
  const expected = {
    EXPENSE: ['sourceAccountId', 'categoryId'],
    INCOME: ['destinationAccountId', 'categoryId'],
    LEND: ['sourceAccountId', 'personAccountId', 'dueDate'],
    BORROW: ['destinationAccountId', 'personAccountId', 'dueDate'],
    TRANSFER: ['sourceAccountId', 'destinationAccountId'],
  }
  for (const [type, fields] of Object.entries(expected)) {
    const values = { ...base, type }
    assert.equal(transactionFormSchema.safeParse(values).success, true)
    assert.deepEqual(Object.keys(transactionPayload(values)).sort(), ['type', 'amount', 'transactionDate', 'description', ...fields].sort())
    assert.equal(fixedAccountField('MONEY', type), fields[0])
    if (fields.includes('personAccountId')) assert.equal(fixedAccountField('PERSON', type), 'personAccountId')
    assert.equal(transactionFormSchema.safeParse({ ...values, description: '  ' }).success, false)
  }
  assert.equal(transactionFormSchema.safeParse({ ...base, amount: '0.00' }).success, false)
  assert.equal(transactionFormSchema.safeParse({ ...base, amount: 'invalid' }).success, false)
  assert.equal(transactionFormSchema.safeParse({ ...base, amount: '1.001' }).success, false)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'TRANSFER', destinationAccountId: '1' }).success, false)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'LEND', personAccountId: '' }).success, false)
  assert.match(transactionBody({ type: 'EXPENSE', amount: '99999999999999999.99', sourceAccountId: '9007199254740993' }), /"amount":99999999999999999\.99,"sourceAccountId":9007199254740993/)
})

test('transaction reads preserve precision and pass server filters', async () => {
  const old = apiClient.defaults.adapter
  const seen = []
  apiClient.defaults.adapter = async (config) => {
    seen.push(config)
    const body = config.url === '/transactions/10' ? response : `{"items":[${response}],"page":0,"size":12,"totalElements":1,"totalPages":1}`
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${body}}` }
  }
  try {
    const filters = { type: 'EXPENSE', accountId: '1', categoryId: '4', fromDate: '2026-01-01', toDate: '2026-01-02', minAmount: '0.01', maxAmount: '99', search: 'food', page: 0, size: 12, sortBy: 'amount', sortDirection: 'asc' }
    assert.equal((await listTransactions({ params: filters })).items[0].amount, '12.30')
    assert.deepEqual(seen[0].params, filters)
    assert.equal((await getTransaction('10')).id, '10')
    assert.equal((await getRecentTransactions()).items[0].id, '10')
    assert.equal(seen[2].url, '/transactions/recent')
  } finally { apiClient.defaults.adapter = old }
})

test('ambiguous writes persist and retry exactly, including after reload', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 1 })
  let mode = 'timeout'
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, method: config.method, path: config.url })
    if (mode === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (mode === 'conflict') throw new axios.AxiosError('Conflict', 'ERR_BAD_REQUEST', config, null, {
      status: 409, data: '{"success":false,"message":"Conflict","errorCode":"TRANSACTION_HAS_DEPENDENCIES","errors":null}', config,
    })

    return { status: 200, config, headers: {}, data: `{"success":true,"data":${response}}` }
  }
  try {
    const input = { kind: 'create', payload: transactionPayload(base) }
    await assert.rejects(executeTransaction('1', input))
    const saved = readPendingOperation('1')
    assert.equal(saved.kind, 'create')
    await assert.rejects(executeTransaction('1', input), /previous financial operation is unresolved/)
    mode = 'conflict'
    await assert.rejects(executeTransaction('1'), /Conflict/)
    assert.equal(readPendingOperation('1').key, saved.key)
    mode = 'success'
    await executeTransaction('1')
    assert.equal(readPendingOperation('1'), null)
    assert.deepEqual(requests[0], requests[2])
    await executeTransaction('1', { kind: 'update', id: '10', payload: transactionPayload(base) })
    await executeTransaction('1', { kind: 'reverse', id: '10' })
    assert.notEqual(requests[2].key, requests[3].key)
    assert.notEqual(requests[3].key, requests[4].key)
    assert.deepEqual(requests.slice(3).map((r) => [r.method, r.path]), [['put', '/transactions/10'], ['post', '/transactions/10/reverse']])
    mode = 'conflict'
    await assert.rejects(executeTransaction('1', input))
    assert.equal(readPendingOperation('1').definitive, true)
    await assert.rejects(executeTransaction('1', input))
    assert.equal(requests[5].key, requests[6].key)
    await assert.rejects(executeTransaction('1', { ...input, payload: { ...input.payload, amount: '99.00' } }))
    assert.notEqual(requests[6].key, requests[7].key)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})

test('transaction writes invalidate financial data without invalidating unrelated queries', async () => {
  const client = createAppQueryClient()
  const affected = [
    ['transactions', 'list'], ['accounts', 'balance', '1'], ['accounts', 'statement', '1'],
    ['dashboard', 'summary'], ['dashboard', 'monthly', { year: 2026, month: 1 }],
    ['dashboard', 'loans'], ['reports', 'summary'], ['repayments', 'outstanding'], ['personal', 'debts', {}],
  ]
  const unaffected = [['categories', 'list'], ['accounts', 'list'], ['dashboard', 'custom-accounts', 0]]
  for (const key of [...affected, ...unaffected]) client.setQueryData(key, 'cached')
  await invalidateTransactionEffects(client)
  for (const key of affected) assert.equal(client.getQueryState(key).isInvalidated, true)
  for (const key of unaffected) assert.equal(client.getQueryState(key).isInvalidated, false)
  client.clear()
})
