import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { getRecentTransactions, getTransaction, listTransactions, transactionBody } from '../src/api/transaction.api.js'
import { fixedAccountField, transactionFormSchema, transactionPayload } from '../src/features/transactions/transactionForm.js'
import { executeTransaction, readPendingOperation, resolvePendingOperation } from '../src/features/transactions/pendingOperation.js'
import { useAuthStore } from '../src/store/auth.store.js'
import { createAppQueryClient } from '../src/app/queryClient.js'
import { invalidateTransactionEffects } from '../src/features/transactions/transactionQueries.js'
import { groupTransactionSourceHref, isOrdinaryTransactionType, transactionRowInfo } from '../src/features/transactions/transactionTypes.js'
import { isSelectableReference, referenceListOptions } from '../src/features/transactions/referenceQueries.js'

const base = { type: 'EXPENSE', amount: '12.30', transactionDate: '2026-01-01', sourceAccountId: '1', destinationAccountId: '2', personAccountId: '3', categoryId: '4', dueDate: '2026-02-01', description: 'Lunch', notes: '' }
const response = '{"id":10,"type":"EXPENSE","amount":12.30,"transactionDate":"2026-01-01","sourceAccountId":1,"destinationAccountId":null,"personAccountId":null,"categoryId":4,"dueDate":null,"description":null,"notes":null,"status":"POSTED","revision":0,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'

test('native reference selectors and picker searches share paging and account eligibility', async () => {
  const previousAdapter = apiClient.defaults.adapter
  let request
  const records = [
    { id: '9007199254740993', name: 'Wallet', accountGroup: 'MONEY', status: 'ACTIVE' },
    { id: '2', name: 'Archived wallet', accountGroup: 'MONEY', status: 'ARCHIVED' },
    { id: '3', name: 'Alex', accountGroup: 'PERSON', status: 'ACTIVE' },
    { id: '4', name: 'Destination wallet', accountGroup: 'MONEY', status: 'ACTIVE' },
  ].map((item) => ({ ...item, accountType: item.accountGroup === 'MONEY' ? 'WALLET' : null,
    openingBalance: '0.00', description: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }))
  apiClient.defaults.adapter = async (config) => {
    request = config
    return { status: 200, config, headers: {}, data: JSON.stringify({ success: true,
      data: { items: records, page: 1, size: 20, totalElements: 24, totalPages: 2 } }) }
  }
  try {
    const options = referenceListOptions({ group: 'MONEY', page: 1, search: ' Wallet ' })
    const result = await options.queryFn({})
    assert.deepEqual(request.params, { accountGroup: 'MONEY', status: 'ACTIVE', page: 1, size: 20,
      sortBy: 'name', sortDirection: 'asc', search: 'Wallet' })
    assert.equal(result.totalPages, 2)
    assert.deepEqual(result.items.filter((item) => isSelectableReference(item, { group: 'MONEY', exclude: '4' }))
      .map((item) => item.id), ['9007199254740993'])
    assert.deepEqual(result.items.filter((item) => isSelectableReference(item, { group: 'PERSON' })).map((item) => item.id), ['3'])
    await referenceListOptions({ group: 'MONEY' }).queryFn({})
    assert.equal(Object.hasOwn(request.params, 'search'), false)
  } finally { apiClient.defaults.adapter = previousAdapter }
})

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
  for (const field of ['sourceAccountId', 'destinationAccountId', 'description']) {
    const invalid = transactionFormSchema.safeParse({ ...base, type: 'TRANSFER', [field]: '' })
    assert.equal(invalid.success, false)
    assert.ok(invalid.error.issues.some((issue) => issue.path[0] === field))
  }
  const transferCorrection = transactionPayload({ ...base, type: 'TRANSFER', transactionDate: '2025-03-14' })
  assert.equal(transferCorrection.transactionDate, '2025-03-14')
  assert.equal(transferCorrection.categoryId, undefined)
  assert.equal(transferCorrection.personAccountId, undefined)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'LEND', personAccountId: '' }).success, false)
  assert.equal(transactionFormSchema.safeParse({ ...base, sourceAccountId: '' }).success, true)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'INCOME', destinationAccountId: '' }).success, true)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'LEND', sourceAccountId: '', personAccountId: '3' }).success, true)
  assert.equal(transactionFormSchema.safeParse({ ...base, type: 'BORROW', destinationAccountId: '', personAccountId: '3' }).success, true)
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

test('mixed group projections retain exact IDs, source links and managed transaction boundaries', async () => {
  const old = apiClient.defaults.adapter
  const groupExpense = response.replace('"type":"EXPENSE"', '"type":"GROUP_EXPENSE"')
    .replace('"categoryId":4', '"categoryId":null')
    .replace('"updatedAt":"2026-01-01T00:00:00Z"', '"updatedAt":"2026-01-01T00:00:00Z","groupSource":{"kind":"EXPENSE","groupId":9007199254740993,"sourceId":21}')
  const settlement = response.replace('"type":"EXPENSE"', '"type":"GROUP_SETTLEMENT"')
    .replace('"categoryId":4', '"categoryId":null')
    .replace('"updatedAt":"2026-01-01T00:00:00Z"', '"updatedAt":"2026-01-01T00:00:00Z","groupSource":{"kind":"SETTLEMENT","groupId":7,"sourceId":31,"settlementId":22}')
  let bad = false
  apiClient.defaults.adapter = async (config) => {
    const body = bad ? response.replace('"type":"EXPENSE"', '"type":"ON_BEHALF"')
      : config.url === '/transactions/10' ? groupExpense
        : config.url === '/transactions/11' ? settlement
          : `{"items":[${response},${groupExpense},${settlement}],"page":0,"size":12,"totalElements":3,"totalPages":1}`
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${body}}` }
  }
  try {
    const page = await listTransactions()
    assert.deepEqual(page.items.map((row) => row.type), ['EXPENSE', 'GROUP_EXPENSE', 'GROUP_SETTLEMENT'])
    const expense = await getTransaction('10')
    const payment = await getTransaction('11')
    assert.equal(groupTransactionSourceHref(expense), '/groups/9007199254740993/expenses/21')
    assert.equal(groupTransactionSourceHref(payment), '/groups/7/settlements/22')
    assert.equal(transactionRowInfo(expense).label, 'Group expense projection')
    assert.equal(transactionRowInfo(payment).label, 'Group settlement projection')
    assert.equal(isOrdinaryTransactionType(expense.type), false)
    assert.equal(isOrdinaryTransactionType(payment.type), false)
    assert.equal(isOrdinaryTransactionType('EXPENSE'), true)
    bad = true
    await assert.rejects(getTransaction('10'), /unexpected transaction response/)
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

test('a transfer applied before a lost response retries its original key, date and exact account IDs', async () => {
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
  const requests = []
  const confirmed = new Map()
  const result = response.replace('"type":"EXPENSE"', '"type":"TRANSFER"').replace('"amount":12.30', '"amount":2000.00')
    .replace('"sourceAccountId":1', '"sourceAccountId":9007199254740993').replace('"destinationAccountId":null', '"destinationAccountId":2')
    .replace('"categoryId":4', '"categoryId":null').replace('"transactionDate":"2026-01-01"', '"transactionDate":"2025-03-14"')
  apiClient.defaults.adapter = async (config) => {
    const key = config.headers.get('Idempotency-Key')
    requests.push({ key, body: config.data, path: config.url })
    if (!confirmed.has(key)) {
      confirmed.set(key, result)
      throw new axios.AxiosError('Response lost after commit', 'ERR_NETWORK', config)
    }
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${confirmed.get(key)}}` }
  }
  try {
    const input = { kind: 'create', payload: transactionPayload({ ...base, type: 'TRANSFER', amount: '2000.00',
      sourceAccountId: '9007199254740993', transactionDate: '2025-03-14' }) }
    await assert.rejects(executeTransaction('1', input))
    const pending = readPendingOperation('1')
    assert.equal(pending.definitive, false)
    assert.deepEqual(pending.payload, input.payload)
    await assert.rejects(executeTransaction('1', input), /previous financial operation is unresolved/)
    assert.equal(requests.length, 1)
    const recovered = await executeTransaction('1')
    assert.deepEqual(requests[0], requests[1])
    assert.equal(confirmed.size, 1)
    assert.equal(recovered.type, 'TRANSFER')
    assert.equal(recovered.sourceAccountId, '9007199254740993')
    assert.equal(recovered.transactionDate, '2025-03-14')
    assert.equal(readPendingOperation('1'), null)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})

test('authoritative recovery preserves old pending requests until recorded or fenced', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  const slot = 'money-manager:pending-transaction:http://localhost:8080/api/v1:1'
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 1 })
  const legacy = { kind: 'create', key: '00000000-0000-4000-8000-000000000001',
    payload: { type: 'EXPENSE', amount: '12.30', transactionDate: '2026-01-01', sourceAccountId: '1', categoryId: '4' } }
  storage.set(slot, JSON.stringify({ ...legacy, definitive: true }))
  const requests = []
  let mode = 'permission'
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, path: config.url })
    if (mode === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (mode === 'permission') throw new axios.AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, null, {
      status: 403, data: '{"success":false,"message":"Forbidden","errorCode":"GROUP_PERMISSION_DENIED"}', config,
    })
    if (mode === 'lock') throw new axios.AxiosError('Busy', 'ERR_BAD_REQUEST', config, null, {
      status: 409, data: '{"success":false,"message":"Busy","errorCode":"GROUP_WRITE_CONFLICT"}', config,
    })
    if (config.url === '/financial-write-recovery/resolve') {
      return { status: 200, config, headers: {}, data: `{"success":true,"data":{"outcome":"${mode}"}}` }
    }
    return { status: 201, config, headers: {}, data: `{"success":true,"data":${response}}` }
  }
  try {
    assert.equal(readPendingOperation('1').definitive, false)
    await assert.rejects(executeTransaction('1'), /Forbidden/)
    assert.equal(readPendingOperation('1').definitive, false)
    mode = 'timeout'
    await assert.rejects(resolvePendingOperation('1'))
    assert.equal(readPendingOperation('1').key, legacy.key)
    mode = 'RECORDED'
    assert.equal(await resolvePendingOperation('1'), 'RECORDED')
    assert.equal(readPendingOperation('1').key, legacy.key)
    mode = 'success'
    await executeTransaction('1')
    assert.equal(readPendingOperation('1'), null)
    assert.deepEqual(requests[0], requests.at(-1))

    storage.set(slot, JSON.stringify({ ...legacy, definitive: false }))
    mode = 'NOT_APPLIED'
    assert.equal(await resolvePendingOperation('1'), 'NOT_APPLIED')
    assert.equal(readPendingOperation('1'), null)
    mode = 'success'
    await executeTransaction('1', { kind: legacy.kind, payload: legacy.payload })
    assert.notEqual(requests.at(-1).key, legacy.key)

    mode = 'lock'
    await assert.rejects(executeTransaction('1', {
      kind: 'group-settlement-respond', groupId: '1', settlementId: '5', action: 'confirm',
      payload: { expectedRevision: 0, expectedPositionRevision: 2 },
    }), /Busy/)
    assert.equal(readPendingOperation('1').definitive, false)
    mode = 'NOT_APPLIED'
    assert.equal(await resolvePendingOperation('1'), 'NOT_APPLIED')
    assert.equal(readPendingOperation('1'), null)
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
