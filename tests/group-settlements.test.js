import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { ApiError } from '../src/api/errors.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import { getGroupPosition, listPaymentDecisions, listPositionActivity } from '../src/api/groupExpense.api.js'
import { compensationBody, getGroupSettlement, listGroupSettlements, proposalBody, responseBody } from '../src/api/groupSettlement.api.js'
import {
  basisChanged, canCompensate, compensationFormSchema, compensationPayload, compensationResponseOperation, mapSettlementFieldErrors,
  paymentPhrase, proposalBasis, proposalFormSchema, proposalPayload, remainingAfter, responseOperation, responseOptions,
  settlementErrorMessage, settlementsEnabled, staleCodes, waitingText, whoIs,
} from '../src/features/groups/groupSettlementRules.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { invalidateOperationEffects } from '../src/features/transactions/transactionQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'
import { balancePhrase } from '../src/features/groups/groupExpenseFormat.js'

const member = (id, username) => ({ kind: 'MEMBER', membershipId: String(id), username, displayName: null, groupId: '1', businessEntityId: null, name: null })
const business = { kind: 'BUSINESS', membershipId: null, username: null, displayName: null, groupId: '2', businessEntityId: '5', name: 'Acme' }
const asha = member(11, 'asha')
const ravi = member(12, 'ravi')
const me = (id, role = 'MEMBER', status = 'ACTIVE') => ({ id, role, status })

const pending = (overrides) => ({ state: 'PENDING', direction: null, debtor: ravi, creditor: asha, proposer: { membershipId: '12', representedParty: 'MEMBER' }, ...overrides })
const claim = (overrides) => pending({ direction: 'BUSINESS_TO_EMPLOYEE', debtor: business, creditor: member(21, 'emp'), ...overrides })

const partyJson = (id, username) => `{"kind":"MEMBER","membershipId":${id},"username":"${username}","displayName":null,"groupId":1,"businessEntityId":null,"name":null}`
const transitionJson = '{"id":40,"fromState":null,"toState":"PENDING","revision":0,"actorMembershipId":12,"cause":null,"createdAt":"2026-01-12T10:00:00Z"}'
const head = (state, extra = '') => `"id":5,"groupId":1,"positionId":3,"positionKind":"SHARED_PAIR","revision":${state === 'PENDING' ? 0 : 1},"positionRevision":2,`
  + `"state":"${state}","direction":null,"proposer":{"membershipId":12,"representedParty":"MEMBER"},"debtor":${partyJson(12, 'ravi')},`
  + `"creditor":${partyJson(11, 'asha')},"amount":12345678901234567.89,"transactionDate":"2026-01-12","description":"UPI",`
  + `"respondedByMembershipId":${state === 'PENDING' ? 'null' : 11},"respondedAt":${state === 'PENDING' ? 'null' : '"2026-01-13T10:00:00Z"'},`
  + `"invalidationCause":null,${extra}"createdAt":"2026-01-12T10:00:00Z","updatedAt":"2026-01-12T10:00:00Z"`
const receiptJson = `{"id":7,"groupId":1,"positionId":3,"settlementId":5,"direction":null,"debtor":${partyJson(12, 'ravi')},"creditor":${partyJson(11, 'asha')},`
  + '"amount":12345678901234567.89,"transactionDate":"2026-01-12","positionRevision":3,"confirmedByMembershipId":11,"confirmedAt":"2026-01-13T10:00:00Z",'
  + '"allocations":[{"line":0,"kind":"SETTLED_LOT","sourceEventId":9,"sourceEventType":"EXPENSE_SHARE","lotEventId":9,"expenseId":70,"expenseRevision":0,"amount":12345678901234567.89}]}'
const compHead = '"compensationHead":{"revision":0,"compensatedAmount":0.00,"uncompensatedAmount":12345678901234567.89},'
const ok = (config, data) => ({ status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` })

test('balance workspace reads exact position, activity and decision IDs without scanning', async () => {
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    if (config.url.endsWith('/activity')) return ok(config, '{"items":[{"id":9007199254740993,"type":"SETTLEMENT","expenseId":null,"expenseRevision":null,"settlementId":9223372036854775807,"debtorMembershipId":11,"creditorMembershipId":12,"amount":200.00,"createdAt":"2026-01-12T10:00:00Z"}],"page":0,"size":20,"totalElements":1,"totalPages":1}')
    if (config.url.endsWith('/payment-decisions')) return ok(config, '{"items":[{"id":9007199254740993,"kind":"COMPENSATION","settlementId":9223372036854775807,"positionId":3,"amount":50.00,"createdAt":"2026-01-12T10:00:00Z"}],"page":0,"size":20,"totalElements":1,"totalPages":1}')
    return ok(config, `{"positionId":3,"kind":"SHARED_PAIR","revision":2,"parties":[${partyJson(11, 'asha')},${partyJson(12, 'ravi')}],"debtor":${partyJson(12, 'ravi')},"creditor":${partyJson(11, 'asha')},"amount":450.00}`)
  }
  try {
    const position = await getGroupPosition('1', '3')
    assert.equal(position.amount, '450.00')
    assert.equal(balancePhrase(position, me(12)), 'You owe @asha')
    assert.equal(balancePhrase(position, me(11)), '@ravi owes you')
    assert.equal(balancePhrase({ debtor: business, creditor: member(21, 'emp') }, me(21)), 'Business owes you')
    const activity = await listPositionActivity('1', '3')
    assert.equal(activity.items[0].id, '9007199254740993')
    assert.equal(activity.items[0].settlementId, '9223372036854775807')
    assert.equal(activity.items[0].amount, '200.00')
    const decisions = await listPaymentDecisions('1')
    assert.equal(decisions.items[0].kind, 'COMPENSATION')
    assert.equal(decisions.items[0].settlementId, '9223372036854775807')
    assert.deepEqual(requests.map((request) => request.url), ['/groups/1/positions/3',
      '/groups/1/positions/3/activity', '/groups/1/payment-decisions'])
  } finally { apiClient.defaults.adapter = old }
})

test('settlement responses are parsed exactly and strictly; a confirmed record must carry its receipt', async () => {
  const old = apiClient.defaults.adapter
  let body = null
  apiClient.defaults.adapter = async (config) => ok(config, body)
  try {
    body = `{${head('CONFIRMED', compHead)},"receipt":${receiptJson},"compensations":[],"history":[${transitionJson}]}`
    const detail = await getGroupSettlement(1, 5)
    assert.equal(detail.amount, '12345678901234567.89')
    assert.equal(detail.receipt.allocations[0].expenseId, '70')
    assert.equal(detail.compensationHead.uncompensatedAmount, '12345678901234567.89')
    assert.equal(detail.revision, 1)

    body = `{${head('CONFIRMED', '"compensationHead":null,')},"receipt":null,"compensations":[],"history":[]}`
    await assert.rejects(getGroupSettlement(1, 5))
    body = `{${head('PENDING', '"compensationHead":null,')},"receipt":null,"compensations":[],"history":[],"paid":true}`
    await assert.rejects(getGroupSettlement(1, 5))
    body = `{"items":[{${head('PENDING', '"compensationHead":null,')},"receiptId":null}],"page":0,"size":20,"totalElements":1,"totalPages":1}`
    const page = await listGroupSettlements(1, { params: { state: 'PENDING' } })
    assert.equal(page.items[0].state, 'PENDING')
    body = `{"items":[{${head('PENDING', '"compensationHead":null,')},"receiptId":7}],"page":0,"size":20,"totalElements":1,"totalPages":1}`
    await assert.rejects(listGroupSettlements(1))
    assert.throws(() => getGroupSettlement('1/../2', 5), /Invalid group/)
  } finally { apiClient.defaults.adapter = old }

  assert.equal(capabilitiesSchema.parse({ financialContract: '1', personalExpenseOperations: true, personalDebtPayments: true, groupSettlements: true }).groupSettlements, true)
  assert.equal(settlementsEnabled({ groupSettlements: true }), true)
  assert.equal(settlementsEnabled({ groupSharedExpenses: true }), false)
})

test('request bodies keep money and IDs as exact JSON numbers and never mix shared and business shapes', () => {
  const shared = proposalBody({ positionId: '3', expectedPositionRevision: 2, debtorMembershipId: '12', creditorMembershipId: '11',
    amount: '12345678901234567.89', transactionDate: '2026-01-12' })
  assert.equal(shared, '{"positionId":3,"expectedPositionRevision":2,"debtorMembershipId":12,"creditorMembershipId":11,"amount":12345678901234567.89,"transactionDate":"2026-01-12"}')
  const businessBody = JSON.parse(proposalBody({ positionId: '8', expectedPositionRevision: 1, employeeMembershipId: '21',
    direction: 'BUSINESS_TO_EMPLOYEE', amount: '0.10', transactionDate: '2026-01-12', description: 'Cash' }))
  assert.deepEqual(Object.keys(businessBody), ['positionId', 'expectedPositionRevision', 'employeeMembershipId', 'direction', 'amount', 'transactionDate', 'description'])
  assert.equal(compensationBody({ expectedReceiptRevision: 0, amount: '100.00', transactionDate: '2026-01-15', reason: 'Bounced' }),
    '{"expectedReceiptRevision":0,"amount":100.00,"transactionDate":"2026-01-15","reason":"Bounced"}')
  assert.equal(responseBody({ expectedRevision: 0, expectedPositionRevision: 2 }), '{"expectedRevision":0,"expectedPositionRevision":2}')
  assert.equal(responseBody({ expectedRevision: 1, expectedReceiptRevision: 0 }), '{"expectedRevision":1,"expectedReceiptRevision":0}')
})

test('shared repayments: either party proposes, only the other confirms, and outsiders get no controls', () => {
  const item = pending()
  assert.deepEqual(responseOptions(item, 'SHARED_PAIR', me(11)), { canCancel: false, canRespond: true, waitingFor: 'you', ownReimbursement: false, actingFor: null })
  assert.deepEqual(responseOptions(item, 'SHARED_PAIR', me(12)), { canCancel: true, canRespond: false, waitingFor: '@asha', ownReimbursement: false, actingFor: null })
  const outsider = responseOptions(item, 'SHARED_PAIR', me(13, 'OWNER'))
  assert.equal(outsider.canRespond || outsider.canCancel, false)
  assert.equal(waitingText(outsider), 'Waiting for @asha to confirm')
  // The creditor may propose too; then the debtor (the payer) confirms.
  const byCreditor = pending({ proposer: { membershipId: '11', representedParty: 'MEMBER' } })
  assert.equal(responseOptions(byCreditor, 'SHARED_PAIR', me(12)).canRespond, true)
  assert.equal(responseOptions(byCreditor, 'SHARED_PAIR', me(11)).canRespond, false)
  // A removed member keeps their own settlement controls.
  assert.equal(responseOptions(item, 'SHARED_PAIR', me(11, 'MEMBER', 'REMOVED')).canRespond, true)
  for (const state of ['CONFIRMED', 'REJECTED', 'CANCELLED', 'INVALIDATED']) {
    const done = responseOptions(pending({ state }), 'SHARED_PAIR', me(11))
    assert.equal(done.canRespond || done.canCancel, false)
  }
  assert.equal(paymentPhrase(item, me(11)), '@ravi paid you')
  assert.equal(paymentPhrase(item, me(12)), 'You paid @asha')
})

test('business reimbursements: representatives act for the business and nobody confirms their own reimbursement', () => {
  const byEmployee = claim({ proposer: { membershipId: '21', representedParty: 'MEMBER' } })
  const employee = responseOptions(byEmployee, 'BUSINESS_CLAIM', me(21, 'ADMIN'))
  assert.equal(employee.canRespond, false)
  assert.equal(employee.ownReimbursement, true)
  assert.equal(employee.canCancel, true)
  assert.equal(waitingText(employee), 'Waiting for another owner or admin (for the business) to confirm')
  const admin = responseOptions(byEmployee, 'BUSINESS_CLAIM', me(30, 'ADMIN'))
  assert.equal(admin.canRespond, true)
  assert.equal(admin.actingFor, business)
  assert.equal(responseOptions(byEmployee, 'BUSINESS_CLAIM', me(31, 'MEMBER')).canRespond, false)
  assert.equal(responseOptions(byEmployee, 'BUSINESS_CLAIM', me(30, 'ADMIN', 'REMOVED')).canRespond, false)

  const byRepresentative = claim({ proposer: { membershipId: '30', representedParty: 'BUSINESS' } })
  assert.equal(responseOptions(byRepresentative, 'BUSINESS_CLAIM', me(21)).canRespond, true)
  // A former employee still confirms or rejects payments to them.
  assert.equal(responseOptions(byRepresentative, 'BUSINESS_CLAIM', me(21, 'MEMBER', 'LEFT')).canRespond, true)
  const otherAdmin = responseOptions(byRepresentative, 'BUSINESS_CLAIM', me(40, 'OWNER'))
  assert.equal(otherAdmin.canRespond, false)
  assert.equal(otherAdmin.waitingFor, '@emp')
  assert.equal(responseOptions(byRepresentative, 'BUSINESS_CLAIM', me(30, 'ADMIN')).canCancel, true)
  assert.equal(paymentPhrase(byEmployee, me(21)), 'Acme (business) reimbursed you')
  assert.equal(whoIs('30', byRepresentative, me(21)), 'An owner or admin (for the business)')
  assert.equal(whoIs(null, byRepresentative, me(21)), 'The system')
})

test('proposal basis follows the position direction, including reverse credits, and detects stale balances', () => {
  const pair = { positionId: '3', kind: 'SHARED_PAIR', revision: 2, parties: [asha, ravi], debtor: ravi, creditor: asha, amount: '1000.00' }
  const basis = proposalBasis(pair, me(12))
  assert.deepEqual(proposalPayload({ amount: ' 300 ', transactionDate: '2026-01-12', description: '  ' }, basis),
    { positionId: '3', expectedPositionRevision: 2, debtorMembershipId: '12', creditorMembershipId: '11', amount: '300', transactionDate: '2026-01-12' })
  assert.equal(proposalBasis(pair, me(13, 'OWNER')), null)
  assert.equal(proposalBasis({ ...pair, debtor: null, creditor: null, amount: '0.00' }, me(12)), null)
  assert.equal(basisChanged(basis, proposalBasis(pair, me(12))), false)
  assert.equal(basisChanged(basis, proposalBasis({ ...pair, revision: 3 }, me(12))), true)
  assert.equal(basisChanged(basis, proposalBasis({ ...pair, amount: '700.00' }, me(12))), true)
  // After a correction the pair can flip: the earlier creditor now owes money back.
  assert.equal(basisChanged(basis, proposalBasis({ ...pair, revision: 3, debtor: asha, creditor: ravi, amount: '200.00' }, me(12))), true)
  assert.equal(basisChanged(basis, null), true)

  const owed = { positionId: '8', kind: 'BUSINESS_CLAIM', revision: 1, parties: [business, member(21, 'emp')], debtor: business, creditor: member(21, 'emp'), amount: '1000.00' }
  assert.deepEqual(proposalPayload({ amount: '1000.00', transactionDate: '2026-01-12', description: '' }, proposalBasis(owed, me(30, 'ADMIN'))),
    { positionId: '8', expectedPositionRevision: 1, employeeMembershipId: '21', direction: 'BUSINESS_TO_EMPLOYEE', amount: '1000.00', transactionDate: '2026-01-12' })
  assert.equal(proposalBasis(owed, me(21)).representedParty, 'MEMBER')
  assert.equal(proposalBasis(owed, me(30, 'ADMIN')).representedParty, 'BUSINESS')
  assert.equal(proposalBasis(owed, me(31)), null)
  assert.equal(proposalBasis(owed, me(30, 'ADMIN', 'REMOVED')), null)
  const credit = { ...owed, debtor: member(21, 'emp'), creditor: business, amount: '200.00' }
  assert.equal(proposalBasis(credit, me(21)).direction, 'EMPLOYEE_TO_BUSINESS')
})

test('amounts are validated and previewed in exact minor units for partial and full payments', () => {
  const schema = proposalFormSchema('1000.00')
  const valid = (amount) => schema.safeParse({ amount, transactionDate: '2026-01-12', description: '' }).success
  assert.equal(valid('300'), true)
  assert.equal(valid('1000'), true)
  assert.equal(valid('1000.01'), false)
  assert.equal(valid('0.00'), false)
  assert.equal(valid('1.001'), false)
  assert.equal(valid('1e3'), false)
  assert.equal(remainingAfter('1000.00', '300'), '700.00')
  assert.equal(remainingAfter('1000.00', '1000'), '0.00')
  assert.equal(remainingAfter('0.30', '0.10'), '0.20')
  assert.equal(remainingAfter('99999999999999999.99', '0.01'), '99999999999999999.98')
  assert.equal(remainingAfter('1000.00', '1000.01'), null)
  assert.equal(remainingAfter('1000.00', ''), null)

  const comp = compensationFormSchema('300.00')
  assert.equal(comp.safeParse({ amount: '300.00', transactionDate: '2026-01-15', reason: 'Bounced' }).success, true)
  assert.equal(comp.safeParse({ amount: '300.01', transactionDate: '2026-01-15', reason: 'Bounced' }).success, false)
  assert.equal(comp.safeParse({ amount: '10', transactionDate: '2026-01-15', reason: '   ' }).success, false)
  const confirmed = { state: 'CONFIRMED', positionKind: 'SHARED_PAIR', debtor: ravi, creditor: asha, compensationHead: { revision: 1, compensatedAmount: '100.00', uncompensatedAmount: '200.00' } }
  assert.deepEqual(compensationPayload({ amount: '50', transactionDate: '2026-01-15', reason: ' Bounced ' }, confirmed),
    { expectedReceiptRevision: 1, amount: '50', transactionDate: '2026-01-15', reason: 'Bounced' })
  assert.equal(canCompensate(confirmed, me(11)), true)
  assert.equal(canCompensate(confirmed, me(13, 'OWNER')), false)
  assert.equal(canCompensate({ ...confirmed, compensationHead: { ...confirmed.compensationHead, uncompensatedAmount: '0.00' } }, me(11)), false)
  assert.equal(canCompensate({ ...confirmed, state: 'PENDING', compensationHead: null }, me(11)), false)
})

test('settlement writes share the recovery slot: same key on retry, definitive stale rejections, routed paths', async () => {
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
  let failure = null
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, path: config.url })
    if (failure === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (failure) {
      throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, {
        status: 409, data: `{"success":false,"message":"Rejected","errorCode":"${failure}","errors":null}`, config,
      })
    }
    const type = config.url.includes('compensation') ? 'SETTLEMENT_COMPENSATION' : 'GROUP_SETTLEMENT'
    return { status: 200, config, headers: {}, data: `{"success":true,"data":{"operationId":40,"resourceType":"${type}","resourceId":5,"revision":1,"receiptId":${config.url.endsWith('/settlements/5/confirm') ? 7 : null}}}` }
  }
  const basis = proposalBasis({ positionId: '3', kind: 'SHARED_PAIR', revision: 2, parties: [asha, ravi], debtor: ravi, creditor: asha, amount: '1000.00' }, me(12))
  const propose = { kind: 'group-settlement-propose', groupId: '1', positionKind: 'SHARED_PAIR', payload: proposalPayload({ amount: '300', transactionDate: '2026-01-12', description: '' }, basis) }
  try {
    failure = 'timeout'
    await assert.rejects(executeTransaction('1', propose), (error) => settlementErrorMessage(error).startsWith('The result is unknown'))
    assert.equal(readPendingOperation('1').definitive, false)
    await assert.rejects(executeTransaction('1', { ...propose, payload: { ...propose.payload, amount: '301' } }), /unresolved/)
    failure = null
    const ack = await executeTransaction('1')
    assert.equal(ack.resourceType, 'GROUP_SETTLEMENT')
    assert.equal(requests.length, 2)
    assert.equal(requests[0].key, requests[1].key)
    assert.equal(requests[0].body, requests[1].body)
    assert.equal(requests[0].path, '/groups/1/settlements')
    assert.match(requests[0].body, /"amount":300,/)

    // A stale position is a definitive rejection; the reviewed proposal (new revision) is a new operation with a new key.
    failure = 'POSITION_STALE'
    await assert.rejects(executeTransaction('1', propose), (error) => staleCodes.has(error.errorCode))
    assert.equal(readPendingOperation('1').definitive, true)
    const staleKey = requests.at(-1).key
    failure = null
    await executeTransaction('1', { ...propose, payload: { ...propose.payload, expectedPositionRevision: 3 } })
    assert.notEqual(requests.at(-1).key, staleKey)

    const settlement = { id: '5', revision: 0, positionRevision: 2 }
    failure = 'REVISION_CONFLICT'
    await assert.rejects(executeTransaction('1', responseOperation({ id: 1 }, settlement, 'confirm')))
    assert.equal(readPendingOperation('1').definitive, true)
    const confirmKey = requests.at(-1).key
    failure = null
    // Rejecting instead of confirming is a different operation, so it never reuses the confirmation's key.
    await executeTransaction('1', responseOperation({ id: 1 }, settlement, 'reject'))
    assert.notEqual(requests.at(-1).key, confirmKey)
    assert.equal(requests.at(-1).path, '/groups/1/settlements/5/reject')
    assert.equal(requests.at(-1).body, '{"expectedRevision":0,"expectedPositionRevision":2}')
    const confirmAck = await executeTransaction('1', responseOperation({ id: 1 }, settlement, 'confirm'))
    assert.equal(confirmAck.receiptId, '7')

    await executeTransaction('1', { kind: 'group-compensation-propose', groupId: '1', settlementId: '5',
      payload: { expectedReceiptRevision: 0, amount: '100.00', transactionDate: '2026-01-15', reason: 'Bounced' } })
    assert.equal(requests.at(-1).path, '/groups/1/settlements/5/compensations')
    await executeTransaction('1', compensationResponseOperation({ id: 1 }, { id: '2', settlementId: '5', revision: 0, receiptRevision: 0 }, 'cancel'))
    assert.equal(requests.at(-1).path, '/groups/1/settlement-compensations/2/cancel')
    assert.equal(requests.at(-1).body, '{"expectedRevision":0,"expectedReceiptRevision":0}')

    const sent = requests.length
    await assert.rejects(executeTransaction('1', { ...propose, positionKind: 'BUSINESS_CLAIM' }), /Invalid transaction request/)
    await assert.rejects(executeTransaction('1', { ...responseOperation({ id: 1 }, settlement, 'confirm'), action: 'delete' }), /Invalid transaction request/)
    await assert.rejects(executeTransaction('1', { ...propose, payload: { ...propose.payload, employeeMembershipId: '21' } }), /Invalid transaction request/)
    assert.equal(requests.length, sent)
    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:1',
      JSON.stringify({ ...propose, key: '00000000-0000-4000-8000-000000000009', definitive: false, payload: { ...propose.payload, paid: true } }))
    assert.throws(() => readPendingOperation('1'), /recovery record is invalid/)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})

test('settlement errors distinguish unknown outcomes, local refusals and stale records; writes refresh only the group', async () => {
  assert.match(settlementErrorMessage(new ApiError('Unable to reach the service. Please try again.')), /result is unknown/)
  assert.match(settlementErrorMessage(new ApiError('Failed', { status: 503 })), /result is unknown/)
  assert.equal(settlementErrorMessage(new ApiError('Safe transaction recovery is unavailable in this browser. No transaction was sent.')),
    'Safe transaction recovery is unavailable in this browser. No transaction was sent.')
  assert.match(settlementErrorMessage(new ApiError('x', { status: 409, errorCode: 'SELF_CONFIRMATION_FORBIDDEN' })), /cannot answer your own/)
  assert.match(settlementErrorMessage(new ApiError('x', { status: 409, errorCode: 'BUSINESS_REPRESENTATIVE_REQUIRED' })), /Make admin/)
  assert.match(settlementErrorMessage(new ApiError('x', { status: 409, errorCode: 'POSITION_STALE' })), /review it before trying again/)
  assert.deepEqual(mapSettlementFieldErrors({ amount: 'Too big', expectedRevision: 'x', reason: 'Required' }), [['amount', 'Too big'], ['reason', 'Required']])

  const keys = []
  await invalidateOperationEffects({ invalidateQueries: async ({ queryKey }) => keys.push(queryKey) }, 1,
    { kind: 'group-settlement-respond', groupId: '4', settlementId: '5', action: 'confirm' })
  assert.deepEqual(keys, [['groups', '1', 'group', '4'], ['dashboard', 'group-activity']])
})
