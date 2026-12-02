import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import {
  groupProjectionBody, listGroupProjections, previewGroupExpenseProjection, previewGroupSettlementProjection,
  previewGroupDraftProjection, previewGroupCompensationProjection, writeGroupProjection, getProjectionSettlementSource, getExpenseProjection,
} from '../src/api/groupProjection.api.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { invalidateOperationEffects } from '../src/features/transactions/transactionQueries.js'
import { groupProjectionQueries } from '../src/features/groups/groupProjectionQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'

const preview = (sourceKind, sourceId, sourceRevision) => ({
  sourceKind, sourceId, sourceRevision, mode: sourceKind === 'EXPENSE' ? 'PAYER_LINKED' : 'SETTLEMENT',
  expenseAmount: sourceKind === 'EXPENSE' ? '400.00' : '0.00', moneyChange: '-1000.00',
  privateEffects: [{ accountId: 31, change: '600.00' }], notices: ['Private books only'],
})

test('old receipt source lookup is owner-scoped and direct, with exact identifiers', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    return ok(config, '{"groupId":3,"settlementId":9007199254740991}')
  }
  try {
    assert.deepEqual(await getProjectionSettlementSource('9007199254740990'),
      { groupId: '3', settlementId: '9007199254740991' })
    assert.deepEqual(requests.map((request) => request.url),
      ['/users/me/group-projections/settlements/9007199254740990/source'])
    await assert.rejects(getProjectionSettlementSource('9/other'), /Invalid identifier/)
    apiClient.defaults.adapter = async (config) => ok(config, '{"groupId":3,"settlementId":4,"privateAccountId":7}')
    await assert.rejects(getProjectionSettlementSource('9'), /unexpected|response/i)
  } finally { apiClient.defaults.adapter = old }
})

test('backlog requests opt into labels while accepting older backend responses', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    return ok(config, '{"items":[{"sourceKind":"EXPENSE","sourceId":9,"groupId":3,"acceptedSourceRevision":null,"latestSourceRevision":1,"projectionRevision":null,"state":"NOT_TRACKING","transactionIds":[],"pendingItems":[]}],"page":0,"size":20,"totalElements":1,"totalPages":1}')
  }
  try {
    const result = await groupProjectionQueries.list('8', { page: 0, size: 20 }).queryFn({})
    assert.equal(requests[0].params.includeSourceLabels, true)
    assert.equal(result.items[0].groupName, undefined)
    apiClient.defaults.adapter = async (config) => ok(config,
      '{"items":[{"sourceKind":"EXPENSE","sourceId":9,"groupId":3,"acceptedSourceRevision":null,"latestSourceRevision":1,"projectionRevision":null,"state":"NOT_TRACKING","transactionIds":[],"pendingItems":[],"groupName":"Trip","sourceLabel":"Shared expense: Lunch"}],"page":0,"size":20,"totalElements":1,"totalPages":1}')
    const labelled = await groupProjectionQueries.list('8', { page: 0, size: 20 }).queryFn({})
    assert.equal(labelled.items[0].groupName, 'Trip')
    assert.equal(labelled.items[0].sourceLabel, 'Shared expense: Lunch')
  } finally { apiClient.defaults.adapter = old }
})

const ok = (config, data) => ({ status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` })

test('expense reconciliation lookup is direct, owner-scoped and lossless', async () => {
  const old = apiClient.defaults.adapter
  const calls = []
  apiClient.defaults.adapter = async (config) => {
    calls.push(config.url)
    return ok(config, '{"sourceKind":"EXPENSE","sourceId":9007199254740993,"groupId":3,"acceptedSourceRevision":1,"latestSourceRevision":2,"projectionRevision":1,"state":"REVIEW_REQUIRED","transactionIds":[9223372036854775807],"pendingItems":[]}')
  }
  try {
    const item = await getExpenseProjection('9007199254740993')
    assert.equal(item.transactionIds[0], '9223372036854775807')
    assert.equal(item.state, 'REVIEW_REQUIRED')
    assert.deepEqual(calls, ['/users/me/group-projections/expenses/9007199254740993'])
    apiClient.defaults.adapter = async (config) => ok(config, 'null')
    assert.equal(await getExpenseProjection('9'), null)
    apiClient.defaults.adapter = async (config) => ok(config, '{"sourceKind":"EXPENSE","privateAccountId":7}')
    await assert.rejects(getExpenseProjection('9'), /unexpected|response/i)
  } finally { apiClient.defaults.adapter = old }
})

test('projection bodies preserve exact IDs and revisions and omit unselected private fields', () => {
  assert.equal(groupProjectionBody({
    expectedSourceRevision: 7, expectedProjectionRevision: null, mode: 'PAYER_LINKED',
    moneyAccountId: '9007199254740991', expenseCategoryId: '17',
    partyMappings: [{ partyKind: 'MEMBER', membershipId: '9007199254740990', personAccountId: '18' }],
  }), '{"expectedSourceRevision":7,"expectedProjectionRevision":null,"partyMappings":[{"partyKind":"MEMBER","membershipId":9007199254740990,"personAccountId":18}],"mode":"PAYER_LINKED","expenseCategoryId":17,"moneyAccountId":9007199254740991}')

  assert.equal(groupProjectionBody({
    expectedSourceRevision: 0, expectedProjectionRevision: 2, expectedReceiptRevision: 4,
    moneyAccountId: '21', partyMappings: [{ partyKind: 'BUSINESS', personAccountId: '22' }],
  }), '{"expectedSourceRevision":0,"expectedProjectionRevision":2,"partyMappings":[{"partyKind":"BUSINESS","personAccountId":22}],"expectedReceiptRevision":4,"moneyAccountId":21}')
})

test('private projection APIs validate exact preview/list/ack shapes and use only documented routes', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    if (config.url.endsWith('/group-projections')) {
      return ok(config, '{"items":[{"sourceKind":"EXPENSE","sourceId":9,"groupId":3,"acceptedSourceRevision":null,"latestSourceRevision":1,"projectionRevision":null,"state":"NOT_TRACKING","transactionIds":[],"pendingItems":[]}],"page":0,"size":20,"totalElements":1,"totalPages":1}')
    }
    if (config.url.endsWith('/expenses/9/preview')) return ok(config, JSON.stringify(preview('EXPENSE', 9, 1)))
    if (config.url.endsWith('/settlements/12/preview')) return ok(config, JSON.stringify(preview('SETTLEMENT', 12, 0)))
    return ok(config, '{"operationId":40,"resourceType":"PERSONAL_GROUP_PROJECTION","resourceId":30,"revision":1,"receiptId":12}')
  }
  try {
    const page = await listGroupProjections({ params: { page: 0, size: 20 } })
    assert.equal(page.items[0].sourceId, '9')
    assert.equal((await previewGroupExpenseProjection('9', {
      expectedSourceRevision: 1, expectedProjectionRevision: null, mode: 'PAYER_LINKED',
      moneyAccountId: '20', expenseCategoryId: '6', partyMappings: [],
    })).moneyChange, '-1000.00')
    assert.equal((await previewGroupSettlementProjection('12', {
      expectedSourceRevision: 0, expectedProjectionRevision: 0, expectedReceiptRevision: 1,
      moneyAccountId: '20', partyMappings: [],
    })).sourceKind, 'SETTLEMENT')
    const ack = await writeGroupProjection({
      kind: 'group-projection-settlement', receiptId: '12', key: 'projection-retry-key',
      payload: { expectedSourceRevision: 0, expectedProjectionRevision: 0, expectedReceiptRevision: 1,
        moneyAccountId: '20', partyMappings: [] },
    })
    assert.equal(ack.resourceType, 'PERSONAL_GROUP_PROJECTION')
    assert.deepEqual(requests.map((request) => request.url), [
      '/users/me/group-projections',
      '/users/me/group-projections/expenses/9/preview',
      '/users/me/group-projections/settlements/12/preview',
      '/users/me/group-projections/settlements/12/accept',
    ])
    assert.equal(requests[3].headers.get('Idempotency-Key'), 'projection-retry-key')

    apiClient.defaults.adapter = async (config) => ok(config,
      '{"sourceKind":"EXPENSE","sourceId":9,"sourceRevision":1,"mode":"PAYER_LINKED","expenseAmount":"400.00","moneyChange":"-1000.00","privateEffects":[],"notices":[],"privateAccountId":55}')
    await assert.rejects(previewGroupExpenseProjection('9', {
      expectedSourceRevision: 1, expectedProjectionRevision: null, mode: 'PAYER_LINKED',
      moneyAccountId: '20', expenseCategoryId: '6', partyMappings: [],
    }), /unexpected|response/i)
    await assert.rejects(previewGroupExpenseProjection('9/other', {}), /Invalid identifier/)
  } finally { apiClient.defaults.adapter = old }

  assert.equal(capabilitiesSchema.parse({
    financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true, groupPersonalProjection: true,
  }).groupPersonalProjection, true)
})

test('projection acceptance shares durable recovery, reuses its key after uncertainty, and preserves old pending operations', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 8 })
  let uncertain = true
  let stale = false
  const sent = []
  apiClient.defaults.adapter = async (config) => {
    sent.push({ key: config.headers.get('Idempotency-Key'), path: config.url, body: config.data })
    if (uncertain) throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (stale) throw new axios.AxiosError('Stale projection', 'ERR_BAD_REQUEST', config, null, {
      status: 409, data: '{"success":false,"message":"Stale projection","errorCode":"PROJECTION_STALE","errors":null}', config,
    })
    return ok(config, '{"operationId":40,"resourceType":"PERSONAL_GROUP_PROJECTION","resourceId":30,"revision":1,"receiptId":null}')
  }
  const operation = {
    kind: 'group-projection-expense', groupId: '3', expenseId: '9',
    payload: { expectedSourceRevision: 1, expectedProjectionRevision: null, mode: 'PARTICIPANT_SHARE',
      expenseCategoryId: '7', partyMappings: [{ partyKind: 'MEMBER', membershipId: '11', personAccountId: '18' }] },
  }
  try {
    await assert.rejects(executeTransaction('8', operation), /Unable to reach the service/i)
    assert.equal(readPendingOperation('8').definitive, false)
    await assert.rejects(executeTransaction('8', { ...operation, payload: { ...operation.payload, expenseCategoryId: '8' } }), /unresolved/)
    uncertain = false
    const ack = await executeTransaction('8')
    assert.equal(ack.resourceId, '30')
    assert.equal(sent.length, 2)
    assert.equal(sent[0].key, sent[1].key)
    assert.equal(sent[0].body, sent[1].body)
    assert.equal(sent[0].path, '/users/me/group-projections/expenses/9/accept')

    const settlementOperation = {
      kind: 'group-projection-settlement', groupId: '3', receiptId: '12',
      payload: { expectedSourceRevision: 0, expectedProjectionRevision: null, expectedReceiptRevision: 0,
        moneyAccountId: '20', partyMappings: [] },
    }
    stale = true
    await assert.rejects(executeTransaction('8', settlementOperation), /Stale projection/)
    const staleKey = sent.at(-1).key
    stale = false
    await executeTransaction('8', { ...settlementOperation, receiptId: '13' })
    assert.notEqual(sent.at(-1).key, staleKey)
    assert.equal(sent.at(-1).path, '/users/me/group-projections/settlements/13/accept')

    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:8', JSON.stringify({
      kind: 'create', key: '00000000-0000-4000-8000-000000000009', definitive: false,
      payload: { type: 'EXPENSE', amount: '10', transactionDate: '2026-01-01' },
    }))
    assert.equal(readPendingOperation('8').kind, 'create')
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})

test('private projection invalidation refreshes personal data only after confirmed local success', async () => {
  const calls = []
  const client = { invalidateQueries: ({ queryKey }) => { calls.push(queryKey); return Promise.resolve() } }
  const operation = { kind: 'group-projection-expense', groupId: '3' }
  await invalidateOperationEffects(client, 8, operation)
  assert.deepEqual(calls, [['groups', '8', 'group', '3']])
  calls.length = 0
  await invalidateOperationEffects(client, 8, operation, { projectionSucceeded: true })
  assert.ok(calls.some((key) => key[0] === 'group-projections'))
  assert.ok(calls.some((key) => key[0] === 'transactions'))
  assert.ok(calls.some((key) => key[0] === 'reports'))
  assert.ok(calls.some((key) => key[0] === 'personal'))

  calls.length = 0
  const linked = { kind: 'group-expense-create', groupId: '3', payload: { myPersonalPosting: {} } }
  await invalidateOperationEffects(client, 8, linked)
  assert.ok(!calls.some((key) => key[0] === 'transactions'))
  assert.ok(calls.some((key) => key[0] === 'group-projections'))
  calls.length = 0
  await invalidateOperationEffects(client, 8, linked, { projectionSucceeded: true })
  assert.ok(calls.some((key) => key[0] === 'transactions'))
  assert.ok(calls.some((key) => key[0] === 'group-projections'))
})

test('draft and compensation previews use strict private contracts and exact numbers', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    if (config.url.includes('/draft-expenses/')) return ok(config,
      '{"groupRevision":4,"expenseAmount":400.00,"moneyChange":-1000.00,"privateEffects":[{"accountId":9007199254740991,"change":600.00}],"notices":[]}')
    return ok(config, '{"sourceKind":"COMPENSATION","sourceId":12,"sourceRevision":1,"mode":"COMPENSATION","expenseAmount":0.00,"moneyChange":-100.00,"privateEffects":[{"accountId":20,"change":100.00}],"notices":[]}')
  }
  try {
    const draft = { expectedGroupRevision: 4, amount: '1000.00', transactionDate: '2026-01-01', description: 'Trip',
      split: { method: 'EXACT', participants: [{ membershipId: '10', amount: '400.00' }, { membershipId: '11', amount: '600.00' }] },
      myPersonalPosting: { moneyAccountId: '19', expenseCategoryId: '21',
        partyMappings: [{ partyKind: 'MEMBER', membershipId: '11', personAccountId: '9007199254740991' }] } }
    const result = await previewGroupDraftProjection('3', draft)
    assert.equal(result.expenseAmount, '400.00')
    assert.equal(result.privateEffects[0].accountId, '9007199254740991')
    assert.match(requests[0].data, /"personAccountId":9007199254740991/)
    const payload = { expectedSourceRevision: 1, expectedProjectionRevision: 0, expectedReceiptRevision: 1,
      moneyAccountId: '19', partyMappings: [{ partyKind: 'MEMBER', membershipId: '11', personAccountId: '20' }] }
    assert.equal((await previewGroupCompensationProjection('12', payload)).moneyChange, '-100.00')
    assert.equal(requests[1].url, '/users/me/group-projections/settlement-compensations/12/preview')
  } finally { apiClient.defaults.adapter = old }
})

test('linked expense and compensation retries retain original private choices in the shared recovery slot', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 8 })
  let fail = true
  const sent = []
  apiClient.defaults.adapter = async (config) => {
    sent.push({ key: config.headers.get('Idempotency-Key'), path: config.url, body: config.data })
    if (fail) throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    const ack = config.url.includes('group-projections')
      ? '{"operationId":40,"resourceType":"PERSONAL_GROUP_PROJECTION","resourceId":30,"revision":1,"receiptId":12}'
      : '{"operationId":40,"resourceType":"GROUP_EXPENSE","resourceId":30,"revision":0,"receiptId":null}'
    return ok(config, ack)
  }
  const expense = { kind: 'group-expense-create', groupId: '3', expenseKind: 'SHARED',
    payload: { expectedGroupRevision: 4, amount: '1000.00', transactionDate: '2026-01-01', description: 'Trip',
      split: { method: 'EXACT', participants: [{ membershipId: '10', amount: '400.00' }, { membershipId: '11', amount: '600.00' }] },
      myPersonalPosting: { moneyAccountId: '19', expenseCategoryId: '21',
        partyMappings: [{ partyKind: 'MEMBER', membershipId: '11', personAccountId: '20' }] } } }
  const compensation = { kind: 'group-projection-compensation', groupId: '3', compensationId: '12',
    payload: { expectedSourceRevision: 1, expectedProjectionRevision: 0, expectedReceiptRevision: 1,
      moneyAccountId: '19', partyMappings: [{ partyKind: 'MEMBER', membershipId: '11', personAccountId: '20' }] } }
  try {
    for (const operation of [expense, compensation]) {
      fail = true
      await assert.rejects(executeTransaction('8', operation))
      assert.deepEqual(readPendingOperation('8').payload, operation.payload)
      await assert.rejects(executeTransaction('8', operation), /unresolved/)
      fail = false
      await executeTransaction('8')
      assert.deepEqual(sent.at(-1), sent.at(-2))
    }
    assert.equal(sent.at(-1).path, '/users/me/group-projections/settlement-compensations/12/accept')
    const legacyPayload = { ...expense.payload }
    delete legacyPayload.myPersonalPosting
    const legacyKey = '00000000-0000-4000-8000-000000000008'
    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:8', JSON.stringify({
      ...expense, key: legacyKey, definitive: true, payload: legacyPayload,
    }))
    assert.equal(readPendingOperation('8').definitive, false)
    await executeTransaction('8')
    assert.equal(sent.at(-1).key, legacyKey)
    assert.doesNotMatch(sent.at(-1).body, /myPersonalPosting/)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})
