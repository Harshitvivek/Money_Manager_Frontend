import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import {
  expenseChangePreviewSchema, expensePreviewSchema, expenseRevisionPageSchema, groupExpenseBody, groupExpenseChangeBody, groupExpensePageSchema,
  getMyGroupBalance, listFinancialActivity, listGroupExpenseRevisions, listGroupExpenses, previewGroupExpense, previewGroupExpenseChange,
} from '../src/api/groupExpense.api.js'
import {
  correctionMembers, correctionPayload, emptyExpenseForm, expenseFormSchema, expensePayload, formFromExpense, mapExpenseFieldErrors,
  mergeParticipants, previewPayload, reasonSchema, reversalPayload, splitProgress,
} from '../src/features/groups/groupExpenseForm.js'
import { activityDayKey, activityTitle, balanceLabel, relativeActivityDay } from '../src/features/groups/groupActivityFormat.js'
import { netDirection, owesBack, owesPhrase, partyLabel } from '../src/features/groups/groupExpenseFormat.js'
import { rememberExpenseFocus, restoreExpenseFocus } from '../src/features/groups/groupExpenseNavigation.js'
import { canChangeExpense, expenseKindOf, expensePostingEnabled, groupExpenseQueries } from '../src/features/groups/groupExpenseQueries.js'
import { privateOptionPage } from '../src/features/groups/groupPrivateOptions.js'
import { groupErrorMessage } from '../src/features/groups/groupRules.js'
import { executeTransaction, readPendingOperation, resolvePendingOperation } from '../src/features/transactions/pendingOperation.js'
import { invalidateOperationEffects } from '../src/features/transactions/transactionQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('activity dates use the local calendar across midnight and daylight saving', () => {
  const previous = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    const now = new Date('2026-03-08T06:30:00Z')
    assert.equal(activityDayKey('2026-03-08T04:30:00Z'), '2026-03-07')
    assert.equal(relativeActivityDay('2026-03-08T04:30:00Z', now), 'Yesterday')
    assert.equal(relativeActivityDay('2026-03-08T05:30:00Z', now), 'Today')
    assert.equal(relativeActivityDay('2026-03-06T15:00:00Z', now), null)
    assert.equal(relativeActivityDay('2026-03-08T04:30:00Z', new Date('2026-03-09T03:30:00Z')), 'Yesterday')
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('activity titles distinguish expense changes and settlement states', () => {
  assert.equal(activityTitle({ kind: 'CREATED', expenseKind: 'SHARED', description: 'Dinner' }), 'Dinner')
  assert.equal(activityTitle({ kind: 'CORRECTED', expenseKind: 'SHARED' }), 'Expense corrected')
  assert.equal(activityTitle({ kind: 'REVERSED', expenseKind: 'BUSINESS' }), 'Work expense reversed')
  assert.equal(activityTitle({ kind: 'SETTLEMENT', status: 'PENDING' }), 'Settlement requested')
  assert.equal(activityTitle({ kind: 'SETTLEMENT', status: 'CONFIRMED' }), 'Settlement confirmed')
  assert.equal(activityTitle({ kind: 'SETTLEMENT', status: 'REJECTED' }), 'Settlement rejected')
  assert.equal(activityTitle({ kind: 'SETTLEMENT', status: 'NEW_STATE' }), 'Settlement updated')
})

test('overall balance labels distinguish shared and business direction', () => {
  assert.equal(balanceLabel('SHARED_EXPENSES', 1), 'You’re owed overall')
  assert.equal(balanceLabel('SHARED_EXPENSES', -1), 'You owe overall')
  assert.equal(balanceLabel('SHARED_EXPENSES', 0), 'Settled up overall')
  assert.equal(balanceLabel('BUSINESS_EXPENSES', 1), 'Business owes you')
  assert.equal(balanceLabel('BUSINESS_EXPENSES', -1), 'You owe the business')
})

const members = [{ id: 11, username: 'asha' }, { id: 12, username: 'ravi' }, { id: 13, username: 'meera' }]
const shared = (overrides = {}) => ({
  ...emptyExpenseForm('SHARED', members, '2026-03-01'), amount: '100', description: ' Dinner ', ...overrides,
})
const withShares = (field, values) => ({ participants: members.map((member, index) => ({
  membershipId: String(member.id), selected: values[index] !== null, amount: '', percentage: '', [field]: values[index] ?? '',
})) })
const issuesOf = (values) => {
  const result = expenseFormSchema.safeParse(values)
  return result.success ? [] : result.error.issues.map((issue) => [issue.path.join('.'), issue.message])
}

const ref = (id, username) => `{"membershipId":${id},"username":"${username}","displayName":null}`
const person = (username) => `{"username":"${username}","displayName":null}`
const allocation = (id, username, amount, awarded) =>
  `{"membershipId":${id},"member":${person(username)},"amount":${amount},"percentage":null,"baseAmount":33.33,"remainderAwarded":${awarded}}`
const sharedPreviewJson = `{"groupId":1,"groupRevision":3,"currency":"INR","amount":100.00,"transactionDate":"2026-03-01","description":"Dinner",`
  + `"groupCategory":null,"splitMethod":"EQUAL","payer":${ref(11, 'asha')},"payerShare":33.34,"allocations":[`
  + `${allocation(11, 'asha', '33.34', true)},${allocation(12, 'ravi', '33.33', false)},${allocation(13, 'meera', '33.33', false)}],`
  + '"rounding":{"unit":"0.01","rule":"LARGEST_REMAINDER","remainderPaise":1,"explanation":"100.00 split equally"},'
  + `"obligations":[{"debtor":${ref(12, 'ravi')},"creditor":${ref(11, 'asha')},"amount":33.33},{"debtor":${ref(13, 'meera')},"creditor":${ref(11, 'asha')},"amount":33.33}],`
  + '"expenseKind":"SHARED","businessClaim":null}'
const businessParty = '{"kind":"BUSINESS","membershipId":null,"username":null,"displayName":null,"groupId":2,"businessEntityId":5,"name":"Acme"}'
const businessPreviewJson = `{"groupId":2,"groupRevision":0,"currency":"INR","amount":1000.00,"transactionDate":"2026-03-01","description":"Taxi",`
  + `"groupCategory":null,"splitMethod":null,"payer":${ref(21, 'ravi')},"payerShare":null,"allocations":[],"rounding":null,"obligations":[],`
  + `"expenseKind":"BUSINESS","businessClaim":{"business":${businessParty},"claimantMembershipId":21,"claimant":${ref(21, 'ravi')},"amount":1000.00}}`
const ackJson = '{"operationId":7,"resourceType":"GROUP_EXPENSE","resourceId":70,"revision":0,"receiptId":null}'

test('returning to the originating list restores focus to the exact expense without scrolling', () => {
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const values = new Map()
  let selected
  let options
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (key, value) => values.set(key, value), getItem: (key) => values.get(key) ?? null,
    removeItem: (key) => values.delete(key),
  } })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    querySelector: (selector) => { selected = selector; return { focus: (value) => { options = value } } },
  } })
  try {
    rememberExpenseFocus('1', '3', 'expenses', '9007199254740993')
    restoreExpenseFocus('2', '3', 'expenses')
    assert.equal(selected, undefined)
    restoreExpenseFocus('1', '3', 'expenses')
    assert.equal(selected, 'a[href="/groups/3/expenses/9007199254740993"]')
    assert.deepEqual(options, { preventScroll: true })
    selected = undefined
    rememberExpenseFocus('1', '3', 'expenses', '9223372036854775808')
    restoreExpenseFocus('1', '3', 'expenses')
    assert.equal(selected, undefined)
  } finally {
    if (oldStorage) Object.defineProperty(globalThis, 'sessionStorage', oldStorage); else delete globalThis.sessionStorage
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document
  }
})

test('workspace activity and balance keep exact identifiers and cursor values', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    const data = config.url.endsWith('/balances/mine')
      ? '{"netOutstanding":-700.00}'
      : '{"items":[{"id":9007199254740993,"source":1,"resourceId":9223372036854775807,"kind":"CORRECTED",'
        + '"expenseKind":"SHARED","status":"POSTED","description":"Dinner","username":"asha","displayName":null,'
        + '"amount":null,"myShare":600.00,"createdAt":"2026-03-01T10:00:00Z"}],'
        + '"next":{"time":"2026-03-01T10:00:00Z","source":1,"id":9007199254740993}}'
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` }
  }
  try {
    const first = await listFinancialActivity('9007199254740992')
    assert.equal(first.items[0].resourceId, '9223372036854775807')
    assert.equal(first.items[0].myShare, '600.00')
    await listFinancialActivity('9007199254740992', { cursor: first.next })
    assert.deepEqual(requests[1].params, { beforeTime: '2026-03-01T10:00:00Z', beforeSource: 1,
      beforeId: '9007199254740993', size: 20 })
    assert.equal((await getMyGroupBalance('9007199254740992')).netOutstanding, '-700.00')
  } finally { apiClient.defaults.adapter = old }
})

test('option searches request one scoped page and reports explicitly include former members', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ url: config.url, params: config.params })
    return { status: 200, config, headers: {},
      data: '{"success":true,"data":{"items":[],"page":0,"size":100,"totalElements":0,"totalPages":0}}' }
  }
  try {
    await groupExpenseQueries.reportMembers('1', '2', { search: 'former', page: 0 }).queryFn({})
    assert.deepEqual(requests.at(-1).params, { search: 'former', page: 0, size: 100 })
    await groupExpenseQueries.activeMembers('1', '2', { search: 'former', page: 11 }).queryFn({})
    assert.deepEqual(requests.at(-1).params, { status: 'ACTIVE', search: 'former', page: 11, size: 100 })
    await groupExpenseQueries.reportCategories('1', '2', { search: 'historic', page: 6 }).queryFn({})
    assert.deepEqual(requests.at(-1).params, { search: 'historic', page: 6, size: 100 })
    await privateOptionPage('1', 'MONEY', { search: 'late account', page: 21 }).queryFn({})
    assert.equal(requests.at(-1).params.search, 'late account')
    assert.equal(requests.at(-1).params.page, 21)
    assert.equal(requests.at(-1).params.accountGroup, 'MONEY')
    assert.equal(requests.length, 4)
  } finally { apiClient.defaults.adapter = old }
})

test('search finds later members, categories and private accounts without fetching earlier pages', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  const date = '2026-01-01T00:00:00Z'
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    let item
    if (config.url.endsWith('/members')) item = {
      id: 1001, username: 'former', displayName: null, role: 'MEMBER', status: 'REMOVED',
      exitReason: 'ADMIN_DEACTIVATED', revision: 1, firstJoinedAt: date, joinedAt: date, leftAt: date,
    }
    else if (config.url.endsWith('/categories')) item = {
      id: 501, groupId: 2, name: 'Historic', status: 'INACTIVE', revision: 0, createdAt: date, updatedAt: date,
    }
    else item = { id: 2001, name: 'Private', accountGroup: 'MONEY', accountType: 'BANK',
      openingBalance: 0, description: null, status: 'ACTIVE', createdAt: date, updatedAt: date }
    return { status: 200, config, headers: {},
      data: JSON.stringify({ success: true, data: { items: [item], page: 0, size: 100, totalElements: 1, totalPages: 1 } }) }
  }
  try {
    const members = await groupExpenseQueries.reportMembers('1', '2', { search: 'former' }).queryFn({})
    const categories = await groupExpenseQueries.reportCategories('1', '2', { search: 'historic' }).queryFn({})
    const accounts = await privateOptionPage('1', 'MONEY', { search: 'private' }).queryFn({})
    assert.equal(members.items[0].id, '1001')
    assert.equal(categories.items[0].id, '501')
    assert.equal(accounts.items[0].id, '2001')
    assert.deepEqual(requests.map((request) => request.params.page), [0, 0, 0])
    assert.equal(requests.length, 3)
  } finally { apiClient.defaults.adapter = old }
})

test('shared expense form validates exact splits and builds only documented fields', () => {
  assert.deepEqual(issuesOf(shared()), [])
  assert.deepEqual(expensePayload(shared(), 3), {
    expectedGroupRevision: 3, amount: '100', transactionDate: '2026-03-01', description: 'Dinner',
    split: { method: 'EQUAL', participants: [{ membershipId: '11' }, { membershipId: '12' }, { membershipId: '13' }] },
  })

  const exact = shared({ method: 'EXACT', ...withShares('amount', ['40.00', '30', '30.01']) })
  assert.deepEqual(issuesOf(exact), [['split', 'Exact shares must add up to the expense amount.']])
  assert.deepEqual(issuesOf({ ...exact, ...withShares('amount', ['40.00', '30', '30']) }), [])
  assert.deepEqual(issuesOf(shared({ amount: '0.00' })).map(([path]) => path), ['amount'])
  // A blank or malformed amount (the initial form) is reported, never thrown.
  assert.deepEqual(issuesOf(emptyExpenseForm('SHARED', members, '2026-03-01')).map(([path]) => path), ['amount', 'description'])
  assert.deepEqual(issuesOf(shared({ amount: '1e3', method: 'EXACT', ...withShares('amount', ['', 'x', '1']) })).map(([path]) => path),
    ['amount', 'participants.0.amount', 'participants.1.amount'])
  assert.equal(previewPayload(emptyExpenseForm('SHARED', members, '2026-03-01'), 0), null)
  assert.deepEqual(issuesOf(shared({ method: 'EXACT', ...withShares('amount', ['1.001', '0', '0']) })).map(([path]) => path), ['participants.0.amount'])

  const percent = shared({ method: 'PERCENT', ...withShares('percentage', ['33.3333', '33.3333', '33.3334']) })
  assert.deepEqual(issuesOf(percent), [])
  assert.match(issuesOf({ ...percent, ...withShares('percentage', ['33.3333', '33.3333', '33.3333']) })[0][1], /exactly 100\.0000 \(now 99\.9999\)/)
  assert.deepEqual(issuesOf({ ...percent, ...withShares('percentage', ['33.33335', '33.3333', '33.3333']) }).map(([path]) => path), ['participants.0.percentage'])
  assert.deepEqual(expensePayload({ ...percent, ...withShares('percentage', ['50.5000', '49.50', '0']) }, 3).split.participants,
    [{ membershipId: '11', percentage: '50.5' }, { membershipId: '12', percentage: '49.5' }, { membershipId: '13', percentage: '0' }])

  // The payer (membership 11) can be left out: they paid only for others.
  const payerExcluded = shared({ ...withShares('amount', [null, '', '']) })
  assert.deepEqual(issuesOf(payerExcluded), [])
  assert.deepEqual(expensePayload(payerExcluded, 3).split.participants.map((item) => item.membershipId), ['12', '13'])
  assert.deepEqual(issuesOf(shared({ ...withShares('amount', [null, null, null]) })), [['split', 'Select at least one participant.']])
})

test('business claims never carry a split, payer or claimant and previews wait for valid input', () => {
  const business = { ...emptyExpenseForm('BUSINESS', members, '2026-03-01'), amount: '1000', description: 'Taxi', groupCategoryId: '9' }
  assert.deepEqual(business.participants, [])
  assert.deepEqual(issuesOf(business), [])
  assert.deepEqual(expensePayload(business, 0),
    { expectedGroupRevision: 0, amount: '1000', transactionDate: '2026-03-01', description: 'Taxi', groupCategoryId: '9' })
  assert.equal(previewPayload({ ...business, description: ' ' }, 0), null)
  assert.equal(previewPayload(business, null), null)
  assert.deepEqual(previewPayload(business, 0), expensePayload(business, 0))
})

test('split progress uses exact decimal arithmetic and stale members are dropped visibly', () => {
  assert.deepEqual(splitProgress(shared({ amount: '0.30', method: 'EXACT', ...withShares('amount', ['0.10', '0.20', null]) })),
    { allocated: '0.30', remaining: '0.00', target: '0.30' })
  assert.equal(splitProgress(shared({ method: 'EXACT', ...withShares('amount', ['abc', '1', '1']) })), null)
  assert.deepEqual(splitProgress(shared({ method: 'PERCENT', ...withShares('percentage', ['33.3333', '33.3333', '33.3333']) })),
    { allocated: '99.9999', remaining: '0.0001', target: '100.0000' })
  assert.equal(splitProgress(shared()), null)
  assert.deepEqual(splitProgress(shared({ amount: '1800', method: 'EXACT', ...withShares('amount', ['450', '', null]) })),
    { allocated: '450.00', remaining: '1350.00', target: '1800.00' })
  assert.deepEqual(splitProgress(shared({ method: 'PERCENT', ...withShares('percentage', ['25', '', null]) })),
    { allocated: '25.0000', remaining: '75.0000', target: '100.0000' })
  assert.ok(issuesOf(shared({ method: 'EXACT', ...withShares('amount', ['100', '', null]) }))
    .some(([path]) => path === 'participants.1.amount'))

  const current = shared({ method: 'EXACT', ...withShares('amount', ['60', '40', null]) }).participants
  const { participants, dropped } = mergeParticipants(current, [members[0], members[2], { id: 14, username: 'new' }])
  assert.deepEqual(dropped, ['12'])
  assert.deepEqual(participants.map((item) => [item.membershipId, item.selected, item.amount]),
    [['11', true, '60'], ['13', false, ''], ['14', false, '']])
})

test('request bodies send money, percentages and ids as exact JSON numbers', () => {
  const body = groupExpenseBody(expensePayload(shared({ amount: '12345678901234567.89', method: 'PERCENT', groupCategoryId: '9',
    ...withShares('percentage', ['33.3333', '33.3333', '33.3334']) }), 3))
  assert.equal(body, '{"expectedGroupRevision":3,"amount":12345678901234567.89,"transactionDate":"2026-03-01","description":"Dinner",'
    + '"groupCategoryId":9,"split":{"method":"PERCENT","participants":[{"membershipId":11,"percentage":33.3333},'
    + '{"membershipId":12,"percentage":33.3333},{"membershipId":13,"percentage":33.3334}]}}')
  assert.equal(groupExpenseBody({ expectedGroupRevision: 0, amount: '1000', transactionDate: '2026-03-01', description: 'Taxi' }),
    '{"expectedGroupRevision":0,"amount":1000,"transactionDate":"2026-03-01","description":"Taxi"}')
})

test('previews and lists are parsed losslessly and strictly; undocumented fields are rejected', async () => {
  const old = apiClient.defaults.adapter
  let response = sharedPreviewJson
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ url: config.url, key: config.headers.get('Idempotency-Key'), body: config.data, params: config.params })
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${response}}` }
  }
  try {
    const preview = await previewGroupExpense(1, expensePayload(shared(), 3))
    assert.equal(requests[0].url, '/groups/1/expenses/preview')
    assert.equal(requests[0].key, undefined)
    assert.deepEqual(preview.allocations.map((item) => [item.amount, item.remainderAwarded]), [['33.34', true], ['33.33', false], ['33.33', false]])
    assert.equal(preview.groupRevision, 3)
    assert.equal(preview.amount, '100.00')

    response = businessPreviewJson
    const business = await previewGroupExpense(2, { expectedGroupRevision: 0, amount: '1000', transactionDate: '2026-03-01', description: 'Taxi' })
    assert.equal(business.businessClaim.amount, '1000.00')
    assert.equal(business.businessClaim.business.name, 'Acme')

    response = sharedPreviewJson.replace('"groupId":1,', '"groupId":1,"userId":5,')
    await assert.rejects(previewGroupExpense(1, expensePayload(shared(), 3)))
    response = businessPreviewJson.replace('"allocations":[]', `"allocations":[${allocation(21, 'ravi', '1000.00', false)}]`)
    await assert.rejects(previewGroupExpense(2, { expectedGroupRevision: 0, amount: '1000', transactionDate: '2026-03-01', description: 'Taxi' }))

    response = '{"items":[],"page":0,"size":20,"totalElements":0,"totalPages":0}'
    await listGroupExpenses(1, { params: { participantMembershipId: 11, status: 'POSTED', page: 0, size: 20 } })
    assert.deepEqual(requests.at(-1).params, { participantMembershipId: 11, status: 'POSTED', page: 0, size: 20 })
    assert.throws(() => groupExpensePageSchema.parse({ items: [], page: '0', size: '20', totalElements: '0', totalPages: '0', extra: 1 }))
    assert.equal(expensePreviewSchema.safeParse({}).success, false)
  } finally { apiClient.defaults.adapter = old }
})

test('group expense posts share the single recovery slot, retry with the same key and keep legacy records', async () => {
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
  let failure = 'timeout'
  const requests = []
  const reject = (config, status, errorCode) => new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, {
    status, data: `{"success":false,"message":"Rejected","errorCode":"${errorCode}","errors":null}`, config,
  })
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, path: config.url })
    if (failure === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (failure === 'stale') throw reject(config, 409, 'MEMBER_INACTIVE')
    if (failure === 'former') throw reject(config, 403, 'GROUP_PERMISSION_DENIED')
    if (failure === 'server') throw reject(config, 500, 'INTERNAL_ERROR')
    if (config.url === '/financial-write-recovery/resolve') {
      return { status: 200, config, headers: {}, data: '{"success":true,"data":{"outcome":"NOT_APPLIED"}}' }
    }
    return { status: 201, config, headers: {}, data: `{"success":true,"data":${config.url === '/transactions' ? '{"id":10,"type":"EXPENSE","amount":12.30,"transactionDate":"2026-01-01","sourceAccountId":1,"destinationAccountId":null,"personAccountId":null,"categoryId":4,"dueDate":null,"description":null,"notes":null,"status":"POSTED","revision":0,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}' : ackJson}}` }
  }
  const input = { kind: 'group-expense-create', groupId: '1', expenseKind: 'SHARED', payload: expensePayload(shared(), 3) }
  try {
    await assert.rejects(executeTransaction('1', input))
    assert.equal(readPendingOperation('1').kind, 'group-expense-create')
    assert.equal(readPendingOperation('1').definitive, false)
    await assert.rejects(executeTransaction('1', { kind: 'create', payload: { type: 'EXPENSE', amount: '1', transactionDate: '2026-01-01', sourceAccountId: '1', categoryId: '4' } }),
      /previous financial operation is unresolved/)
    failure = 'server'
    await assert.rejects(executeTransaction('1'))
    assert.equal(readPendingOperation('1').definitive, false)
    failure = null
    const ack = await executeTransaction('1')
    assert.equal(ack.resourceId, '70')
    assert.equal(readPendingOperation('1'), null)
    assert.equal(new Set(requests.map((request) => request.key)).size, 1)
    assert.equal(new Set(requests.map((request) => request.body)).size, 1)
    assert.equal(requests[0].path, '/groups/1/expenses')

    for (const [mode, status] of [['stale', 409], ['former', 403]]) {
      failure = mode
      await assert.rejects(executeTransaction('1', input), (error) => error.status === status)
      assert.equal(readPendingOperation('1').definitive, true)
    }
    // A definitive rejection allows a new (corrected) operation with a fresh key.
    failure = null
    await executeTransaction('1', { ...input, payload: { ...input.payload, expectedGroupRevision: 4 } })
    assert.notEqual(requests.at(-1).key, requests[0].key)

    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:1',
      JSON.stringify({ ...input, key: 'k1', definitive: false, expenseKind: 'BUSINESS' }))
    assert.throws(() => readPendingOperation('1'), /recovery record is invalid/)
    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:1',
      JSON.stringify({ ...input, key: 'k1', definitive: false, groupId: '../1' }))
    assert.throws(() => readPendingOperation('1'), /recovery record is invalid/)

    const legacyKey = '00000000-0000-4000-8000-000000000001'
    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:1', JSON.stringify({ kind: 'create', key: legacyKey,
      payload: { type: 'EXPENSE', amount: '12.30', transactionDate: '2026-01-01', sourceAccountId: '1', categoryId: '4' } }))
    await executeTransaction('1')
    assert.equal(requests.at(-1).key, legacyKey)
    assert.equal(requests.at(-1).path, '/transactions')

    const slot = 'money-manager:pending-transaction:http://localhost:8080/api/v1:1'
    const legacy = { ...input, key: legacyKey, groupId: 1,
      payload: { ...input.payload, split: { method: 'EQUAL', participants: [{ membershipId: 11 }, { membershipId: 12 }] } } }
    storage.set(slot, JSON.stringify(legacy))
    await executeTransaction('1')
    assert.equal(requests.at(-1).key, legacyKey)
    assert.match(requests.at(-1).body, /"membershipId":11/)
    assert.match(requests.at(-1).body, /"membershipId":12/)

    for (const ambiguous of [9007199254740992, '9007199254740992']) {
      const raw = JSON.stringify({ ...legacy, groupId: ambiguous })
      storage.set(slot, raw)
      assert.equal(readPendingOperation('1').ambiguousIdentifiers, true)
      const before = requests.length
      await assert.rejects(executeTransaction('1'), /ambiguous identifier/)
      assert.equal(requests.length, before)
      assert.equal(storage.get(slot), raw)
      assert.equal(await resolvePendingOperation('1'), 'NOT_APPLIED')
      assert.equal(requests.at(-1).key, legacyKey)
      assert.equal(storage.has(slot), false)
    }

    const high = { ...input, groupId: '9007199254740993', payload: { ...input.payload,
      split: { method: 'EQUAL', participants: [{ membershipId: '9223372036854775807' }] } } }
    failure = 'timeout'
    await assert.rejects(executeTransaction('1', high))
    const first = requests.at(-1)
    assert.equal(readPendingOperation('1').groupId, high.groupId)
    failure = null
    await executeTransaction('1')
    assert.deepEqual(requests.at(-1), first)
    assert.equal(first.path, '/groups/9007199254740993/expenses')
    assert.match(first.body, /"membershipId":9223372036854775807/)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})

test('group expense results refresh only that group, not personal totals', async () => {
  const keys = []
  const client = { invalidateQueries: async ({ queryKey }) => { keys.push(queryKey) } }
  await invalidateOperationEffects(client, 1, { kind: 'group-expense-create', groupId: '7' })
  assert.deepEqual(keys, [['groups', '1', 'group', '7'], ['dashboard', 'group-activity'], ['group-projections', '1']])
  keys.length = 0
  await invalidateOperationEffects(client, 1, { kind: 'create' })
  assert.ok(keys.some((key) => key[0] === 'transactions'))
  assert.ok(!keys.some((key) => key[0] === 'groups'))
})

test('posting follows the capability of the group type and errors are explained', () => {
  const base = { financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true }
  const capabilities = capabilitiesSchema.parse({ ...base, groupSharedExpenses: true, groupBusinessExpenses: false })
  assert.equal(expensePostingEnabled(capabilities, { type: 'SHARED_EXPENSES' }), true)
  assert.equal(expensePostingEnabled(capabilities, { type: 'BUSINESS_EXPENSES' }), false)
  assert.equal(expensePostingEnabled({ groupSharedExpenses: 'true' }, { type: 'SHARED_EXPENSES' }), false)
  assert.equal(expensePostingEnabled(capabilitiesSchema.parse(base), { type: 'SHARED_EXPENSES' }), false)
  assert.equal(expenseKindOf({ type: 'BUSINESS_EXPENSES' }), 'BUSINESS')

  for (const errorCode of ['MEMBER_INACTIVE', 'INVALID_SPLIT', 'INVALID_PERCENTAGE', 'GROUP_CATEGORY_NOT_FOUND', 'CATEGORY_INACTIVE', 'BUSINESS_REPRESENTATIVE_REQUIRED']) {
    assert.notEqual(groupErrorMessage({ status: 409, errorCode }), 'The request failed. Please try again.', errorCode)
  }
  assert.deepEqual(mapExpenseFieldErrors({ amount: 'Bad amount', 'split.participants[1].amount': 'Bad share', 'split.method': 'Bad method', payer: 'x', other: 1 }),
    [['amount', 'Bad amount'], ['split', 'Bad share'], ['split', 'Bad method']])
  assert.deepEqual(netDirection('-12.50'), { sign: -1, amount: '12.50' })
  assert.equal(partyLabel(JSON.parse(businessParty), '11'), 'Acme (business)')
  assert.equal(partyLabel({ kind: 'MEMBER', membershipId: '11', username: 'asha', displayName: null }, 11), 'You')
})

// ---- Chunk 13: author corrections, reversals and history ----

const currentExpense = () => ({
  id: '70', groupId: '1', revision: 2, status: 'POSTED', visibility: 'FULL', authorMembershipId: '11', amount: '100.00',
  transactionDate: '2026-03-01', description: 'Dinner', groupCategory: { id: '9', name: 'Food' }, splitMethod: 'EXACT',
  expenseKind: 'SHARED', businessClaim: null,
  allocations: [{ membershipId: '11', member: { username: 'asha', displayName: null }, amount: '40.00', percentage: null },
    { membershipId: '14', member: { username: 'old', displayName: 'Old' }, amount: '60.00', percentage: null }],
})
const party = (id, username) => `{"kind":"MEMBER","membershipId":${id},"username":"${username}","displayName":null,"groupId":1,"businessEntityId":null,"name":null}`
const versionJson = (revision, amount, shares) => `{"revision":${revision},"status":"POSTED","amount":${amount},"transactionDate":"2026-03-01",`
  + `"description":"Dinner","groupCategory":null,"splitMethod":"EXACT","allocations":[${shares.map(([id, username, share]) =>
    `{"membershipId":${id},"member":${person(username)},"amount":${share},"percentage":null}`).join(',')}],"businessClaim":null}`
const correctionPreviewJson = '{"groupId":1,"groupRevision":3,"currency":"INR","expenseId":70,"expectedRevision":2,"changeKind":"CORRECTED",'
  + `"expenseKind":"SHARED","before":${versionJson(2, '100.00', [[11, 'asha', '40.00'], [12, 'ravi', '60.00']])},`
  + `"after":${versionJson(2, '40.00', [[11, 'asha', '40.00'], [12, 'ravi', '0.00']])},`
  + '"rounding":{"unit":"0.01","rule":"EXACT","remainderPaise":0,"explanation":"Exact amounts"},'
  + `"adjustments":[{"eventId":null,"eventType":"SHARE_ADJUSTMENT","positionId":5,"debtor":${party(11, 'asha')},"creditor":${party(12, 'ravi')},"amount":60.00}],`
  + `"positions":[{"positionId":5,"kind":"SHARED_PAIR","parties":[${party(11, 'asha')},${party(12, 'ravi')}],`
  + `"before":{"debtor":null,"creditor":null,"amount":0.00},"after":{"debtor":${party(11, 'asha')},"creditor":${party(12, 'ravi')},"amount":60.00}}]}`

test('corrections start from the current version, keep former participants and send exact replacement bodies', () => {
  const expense = currentExpense()
  const all = correctionMembers(members, expense)
  assert.deepEqual(all.at(-1), { id: '14', username: 'old', displayName: 'Old', former: true })
  assert.equal(all.length, 4)
  const form = formFromExpense(expense, all)
  assert.deepEqual(form.participants.map((item) => [item.membershipId, item.selected, item.amount]),
    [['11', true, '40.00'], ['12', false, ''], ['13', false, ''], ['14', true, '60.00']])
  assert.equal(form.groupCategoryId, '9')
  assert.deepEqual(issuesOf(form), [])

  const values = { ...form, amount: '120', participants: form.participants.map((item) => (item.membershipId === '14' ? { ...item, amount: '80.00' } : item)) }
  assert.equal(groupExpenseChangeBody(correctionPayload(values, { groupRevision: 3, expenseRevision: 2, reason: '  Late fee  ' })),
    '{"expectedGroupRevision":3,"expectedRevision":2,"reason":"Late fee","replacement":{"amount":120,"transactionDate":"2026-03-01",'
    + '"description":"Dinner","groupCategoryId":9,"split":{"method":"EXACT","participants":[{"membershipId":11,"amount":40.00},{"membershipId":14,"amount":80.00}]}}}')
  // Previews omit a blank reason; reversals never carry a replacement.
  assert.equal(correctionPayload(values, { groupRevision: 3, expenseRevision: 2, reason: '   ' }).reason, undefined)
  assert.equal(groupExpenseChangeBody(reversalPayload({ groupRevision: 3, expenseRevision: 2, reason: 'Duplicate' })),
    '{"expectedGroupRevision":3,"expectedRevision":2,"reason":"Duplicate"}')
  assert.equal(reasonSchema.safeParse('   ').success, false)
  assert.equal(reasonSchema.safeParse('x'.repeat(501)).success, false)
  assert.deepEqual(mapExpenseFieldErrors({ replacement: 'Nothing changed', 'replacement.amount': 'Bad', 'replacement.split.participants[0].amount': 'Bad share', reason: 'Required' }),
    [['root', 'Nothing changed'], ['amount', 'Bad'], ['split', 'Bad share'], ['reason', 'Required']])
})

test('only the active author of a posted expense in an active group may change it', () => {
  const capabilities = { groupSharedExpenses: true, groupBusinessExpenses: true }
  const group = (membership = {}, status = 'ACTIVE') => ({ type: 'SHARED_EXPENSES', status, myMembership: { id: '11', role: 'MEMBER', status: 'ACTIVE', ...membership } })
  assert.equal(canChangeExpense(capabilities, group(), currentExpense()), true)
  assert.equal(canChangeExpense(capabilities, group({ id: '12', role: 'OWNER' }), currentExpense()), false)
  assert.equal(canChangeExpense(capabilities, group({ status: 'LEFT' }), currentExpense()), false)
  assert.equal(canChangeExpense(capabilities, group({}, 'ARCHIVED'), currentExpense()), false)
  assert.equal(canChangeExpense(capabilities, group(), { ...currentExpense(), status: 'REVERSED' }), false)
  assert.equal(canChangeExpense(capabilities, group(), { ...currentExpense(), visibility: 'PERSONAL_SLICE' }), false)
  assert.equal(canChangeExpense({ ...capabilities, groupSharedExpenses: false }, group(), currentExpense()), false)
  assert.notEqual(groupErrorMessage({ status: 409, errorCode: 'GROUP_EXPENSE_REVERSED' }), 'The request failed. Please try again.')
})

test('change previews and revision history are parsed strictly and show money owed back', async () => {
  const old = apiClient.defaults.adapter
  let response = correctionPreviewJson
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ url: config.url, key: config.headers.get('Idempotency-Key'), body: config.data, params: config.params })
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${response}}` }
  }
  try {
    const preview = await previewGroupExpenseChange(1, 70, { expectedGroupRevision: 3, expectedRevision: 2, replacement: { amount: '40', transactionDate: '2026-03-01', description: 'Dinner' } })
    assert.equal(requests[0].url, '/groups/1/expenses/70/corrections/preview')
    assert.equal(requests[0].key, undefined)
    assert.equal(preview.adjustments[0].amount, '60.00')
    // Ravi had already been made whole (for example by an offsetting expense), so the shrink leaves Asha owing him: a credit, not a clamp.
    assert.equal(owesBack(preview.positions[0], { id: '11' }), true)
    assert.equal(owesBack(preview.positions[0], { id: '12' }), false)
    assert.equal(owesPhrase(preview.adjustments[0].debtor, preview.adjustments[0].creditor, { id: '11' }), 'You owe @ravi')
    assert.equal(owesPhrase(preview.adjustments[0].debtor, preview.adjustments[0].creditor, { id: '12' }), '@asha owes you')

    response = correctionPreviewJson.replace('"changeKind":"CORRECTED"', '"changeKind":"REVERSED"')
    await assert.rejects(previewGroupExpenseChange(1, 70, { expectedGroupRevision: 3, expectedRevision: 2 }))
    assert.equal(requests.at(-1).url, '/groups/1/expenses/70/reverse/preview')
    response = correctionPreviewJson.replace('"expenseId":70,', '"expenseId":70,"userId":5,')
    await assert.rejects(previewGroupExpenseChange(1, 70, { expectedGroupRevision: 3, expectedRevision: 2, replacement: { amount: '40', transactionDate: '2026-03-01', description: 'Dinner' } }))
    assert.equal(expenseChangePreviewSchema.safeParse({}).success, false)

    response = `{"items":[{"id":8,"revision":3,"changeKind":"REVERSED","status":"REVERSED","visibility":"PERSONAL_SLICE","actorMembershipId":11,`
      + `"actor":${ref(11, 'asha')},"reason":"Duplicate","createdAt":"2026-03-02T10:00:00Z","version":${versionJson(3, 'null', [[12, 'ravi', '60.00']])},`
      + `"obligationChanges":[{"eventId":31,"eventType":"SHARE_ADJUSTMENT","positionId":5,"debtor":${party(11, 'asha')},"creditor":${party(12, 'ravi')},"amount":60.00}]}],`
      + '"page":0,"size":20,"totalElements":1,"totalPages":1}'
    const history = await listGroupExpenseRevisions(1, 70, { page: 0 })
    assert.equal(requests.at(-1).url, '/groups/1/expenses/70/revisions')
    assert.deepEqual(requests.at(-1).params, { page: 0, size: 20 })
    assert.equal(history.items[0].version.amount, null)
    assert.equal(history.items[0].obligationChanges[0].eventId, '31')
    assert.equal(expenseRevisionPageSchema.safeParse({ ...history, items: [{ ...history.items[0], changeKind: 'EDITED' }] }).success, false)
  } finally { apiClient.defaults.adapter = old }
})

test('corrections and reversals use the single recovery slot with one key per operation', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  const slot = 'money-manager:pending-transaction:http://localhost:8080/api/v1:1'
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 1 })
  let failure = 'timeout'
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, path: config.url })
    if (failure === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (failure === 'reversed') {
      throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, {
        status: 409, data: '{"success":false,"message":"Rejected","errorCode":"GROUP_EXPENSE_REVERSED","errors":null}', config,
      })
    }
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${ackJson.replace('"revision":0', '"revision":3')}}` }
  }
  const values = formFromExpense(currentExpense(), correctionMembers(members, currentExpense()))
  const correct = { kind: 'group-expense-correct', groupId: '1', expenseId: '70', expenseKind: 'SHARED',
    payload: correctionPayload(values, { groupRevision: 3, expenseRevision: 2, reason: 'Wrong split' }) }
  const reverse = { kind: 'group-expense-reverse', groupId: '1', expenseId: '70', expenseKind: 'SHARED',
    payload: reversalPayload({ groupRevision: 3, expenseRevision: 2, reason: 'Duplicate' }) }
  try {
    await assert.rejects(executeTransaction('1', correct))
    assert.equal(readPendingOperation('1').kind, 'group-expense-correct')
    await assert.rejects(executeTransaction('1', reverse), /previous financial operation is unresolved/)
    failure = null
    assert.equal((await executeTransaction('1')).revision, 3)
    assert.equal(readPendingOperation('1'), null)
    assert.deepEqual(new Set(requests.map((request) => request.path)), new Set(['/groups/1/expenses/70/corrections']))
    assert.equal(new Set(requests.map((request) => request.key)).size, 1)
    assert.equal(new Set(requests.map((request) => request.body)).size, 1)

    failure = 'reversed'
    await assert.rejects(executeTransaction('1', reverse), (error) => error.errorCode === 'GROUP_EXPENSE_REVERSED')
    assert.equal(readPendingOperation('1').definitive, true)
    assert.equal(requests.at(-1).path, '/groups/1/expenses/70/reverse')
    assert.equal(requests.at(-1).body, '{"expectedGroupRevision":3,"expectedRevision":2,"reason":"Duplicate"}')

    const invalid = [
      { ...correct, expenseId: undefined },
      { ...correct, payload: { ...correct.payload, reason: '  ' } },
      { ...correct, expenseKind: 'BUSINESS' },
      { ...reverse, payload: { ...reverse.payload, replacement: correct.payload.replacement } },
      { ...reverse, payload: { expectedGroupRevision: 3, expectedRevision: 2 } },
    ]
    for (const record of invalid) {
      storage.set(slot, JSON.stringify({ ...record, key: 'k1', definitive: false }))
      assert.throws(() => readPendingOperation('1'), /recovery record is invalid/)
    }

    const keys = []
    await invalidateOperationEffects({ invalidateQueries: async ({ queryKey }) => { keys.push(queryKey) } }, 1, correct)
    assert.deepEqual(keys, [['groups', '1', 'group', '1'], ['dashboard', 'group-activity']])
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})
