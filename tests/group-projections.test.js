import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import {
  groupProjectionBody, listGroupProjections, previewGroupExpenseProjection, previewGroupSettlementProjection,
  writeGroupProjection,
} from '../src/api/groupProjection.api.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { invalidateOperationEffects } from '../src/features/transactions/transactionQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'

const preview = (sourceKind, sourceId, sourceRevision) => ({
  sourceKind, sourceId, sourceRevision, mode: sourceKind === 'EXPENSE' ? 'PAYER_LINKED' : 'SETTLEMENT',
  expenseAmount: sourceKind === 'EXPENSE' ? '400.00' : '0.00', moneyChange: '-1000.00',
  privateEffects: [{ accountId: 31, change: '600.00' }], notices: ['Private books only'],
})

const ok = (config, data) => ({ status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` })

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
})
