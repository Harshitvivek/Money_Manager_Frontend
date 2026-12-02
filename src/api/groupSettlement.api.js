import { z } from 'zod'
import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { positionParty } from './groupExpense.api.js'
import { isCurrencyAmount } from '../utils/currency.js'
import { positiveLongId, positiveLongIdSchema } from '../utils/longId.js'

// Settlement reads and writes use the lossless parser: every JSON number (amount, ID, revision) arrives as a string.
const config = { transformResponse: [parseFinancialResponse] }
const money = z.string().refine(isCurrencyAmount)
const id = positiveLongIdSchema
const count = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe())
const instant = z.iso.datetime({ offset: true })

export const settlementStates = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'INVALIDATED']
const state = z.enum(settlementStates)
const direction = z.enum(['BUSINESS_TO_EMPLOYEE', 'EMPLOYEE_TO_BUSINESS']).nullable()
const cause = z.enum(['SETTLEMENT_CONFIRMED', 'COMPENSATION_CONFIRMED', 'EXPENSE_CHANGED']).nullable()
const proposer = z.strictObject({ membershipId: id, representedParty: z.enum(['MEMBER', 'BUSINESS']) })
const transition = z.strictObject({
  id, fromState: z.literal('PENDING').nullable(), toState: state, revision: count, actorMembershipId: id.nullable(),
  cause, createdAt: instant,
})
const compensationHead = z.strictObject({ revision: count, compensatedAmount: money, uncompensatedAmount: money })

export const receiptSchema = z.strictObject({
  id, groupId: id, positionId: id, settlementId: id, direction, debtor: positionParty, creditor: positionParty,
  amount: money, transactionDate: z.iso.date(), positionRevision: count, confirmedByMembershipId: id, confirmedAt: instant,
  allocations: z.array(z.strictObject({
    line: count, kind: z.enum(['SETTLED_LOT', 'NETTING_OFFSET']), sourceEventId: id, sourceEventType: z.string(),
    lotEventId: id, expenseId: id.nullable(), expenseRevision: count.nullable(), amount: money,
  })),
})

export const compensationSchema = z.strictObject({
  id, groupId: id, positionId: id, settlementId: id, originalReceiptId: id, revision: count, receiptRevision: count,
  positionRevision: count, state, direction, proposer, debtor: positionParty, creditor: positionParty, amount: money,
  transactionDate: z.iso.date(), reason: z.string(), respondedByMembershipId: id.nullable(), respondedAt: instant.nullable(),
  invalidationCause: cause, confirmedPositionRevision: count.nullable(), createdAt: instant, updatedAt: instant,
  history: z.array(transition),
})

const settlementHead = {
  id, groupId: id, positionId: id, positionKind: z.enum(['SHARED_PAIR', 'BUSINESS_CLAIM']), revision: count,
  positionRevision: count, state, direction, proposer, debtor: positionParty, creditor: positionParty, amount: money,
  transactionDate: z.iso.date(), description: z.string().nullable(), respondedByMembershipId: id.nullable(),
  respondedAt: instant.nullable(), invalidationCause: cause, compensationHead: compensationHead.nullable(),
  createdAt: instant, updatedAt: instant,
}
// A receipt and its compensation head exist exactly when the proposal was confirmed, and never otherwise.
const confirmedHasReceipt = (value, receipt) => (value.state === 'CONFIRMED'
  ? receipt !== null && value.compensationHead !== null
  : receipt === null && value.compensationHead === null)

export const settlementSummarySchema = z.strictObject({ ...settlementHead, receiptId: id.nullable() })
  .refine((value) => confirmedHasReceipt(value, value.receiptId))
export const settlementPageSchema = z.strictObject({
  items: z.array(settlementSummarySchema), page: count, size: count, totalElements: count, totalPages: count,
})
export const settlementSchema = z.strictObject({
  ...settlementHead, receipt: receiptSchema.nullable(), compensations: z.array(compensationSchema), history: z.array(transition),
}).refine((value) => confirmedHasReceipt(value, value.receipt))

export const settlementAckSchema = z.strictObject({
  operationId: id, resourceType: z.enum(['GROUP_SETTLEMENT', 'SETTLEMENT_COMPENSATION']), resourceId: id, revision: count,
  receiptId: id.nullable(),
})

function groupPath(groupId) {
  const id = positiveLongId(groupId)
  if (!id) throw new Error('Invalid group.')
  return `/groups/${id}`
}

function requireId(value) {
  const id = positiveLongId(value)
  if (!id) throw new Error('Invalid identifier.')
  return id
}

const exact = (value) => new LosslessNumber(String(value))

/** Shared bodies name debtor/creditor; business bodies name the employee and direction. Never both. */
export function proposalBody(payload) {
  const body = { positionId: exact(payload.positionId), expectedPositionRevision: exact(payload.expectedPositionRevision) }
  if (payload.employeeMembershipId != null) {
    Object.assign(body, { employeeMembershipId: exact(requireId(payload.employeeMembershipId)), direction: payload.direction })
  } else {
    Object.assign(body, { debtorMembershipId: exact(requireId(payload.debtorMembershipId)), creditorMembershipId: exact(requireId(payload.creditorMembershipId)) })
  }
  Object.assign(body, { amount: exact(payload.amount), transactionDate: payload.transactionDate })
  if (payload.description) body.description = payload.description
  return stringify(body)
}

export function compensationBody(payload) {
  return stringify({
    expectedReceiptRevision: exact(payload.expectedReceiptRevision), amount: exact(payload.amount),
    transactionDate: payload.transactionDate, reason: payload.reason,
  })
}

/** Body of a confirm/reject/cancel; settlements carry the position revision, compensations the receipt revision. */
export function responseBody(payload) {
  const body = { expectedRevision: exact(payload.expectedRevision) }
  if (payload.expectedPositionRevision != null) body.expectedPositionRevision = exact(payload.expectedPositionRevision)
  if (payload.expectedReceiptRevision != null) body.expectedReceiptRevision = exact(payload.expectedReceiptRevision)
  return stringify(body)
}

const get = async (schema, path, params, signal) => financialData(await apiClient.get(path, { ...config, params, signal }), schema)

export const listGroupSettlements = (groupId, { params, signal } = {}) =>
  get(settlementPageSchema, `${groupPath(groupId)}/settlements`, params, signal)
export const getGroupSettlement = (groupId, settlementId, { signal } = {}) =>
  get(settlementSchema, `${groupPath(groupId)}/settlements/${requireId(settlementId)}`, undefined, signal)
export const getGroupSettlementCompensation = (groupId, compensationId, { signal } = {}) =>
  get(compensationSchema, `${groupPath(groupId)}/settlement-compensations/${requireId(compensationId)}`, undefined, signal)

const actions = new Set(['confirm', 'reject', 'cancel'])
const action = (value) => {
  if (!actions.has(value)) throw new Error('Invalid settlement action.')
  return value
}

const writeRoutes = {
  'group-settlement-propose': (operation) => [`${groupPath(operation.groupId)}/settlements`, proposalBody(operation.payload)],
  'group-settlement-respond': (operation) => [
    `${groupPath(operation.groupId)}/settlements/${requireId(operation.settlementId)}/${action(operation.action)}`, responseBody(operation.payload),
  ],
  'group-compensation-propose': (operation) => [
    `${groupPath(operation.groupId)}/settlements/${requireId(operation.settlementId)}/compensations`, compensationBody(operation.payload),
  ],
  'group-compensation-respond': (operation) => [
    `${groupPath(operation.groupId)}/settlement-compensations/${requireId(operation.compensationId)}/${action(operation.action)}`,
    responseBody(operation.payload),
  ],
}

/** Dispatched only through the durable financial-operation recovery slot, with the saved key. */
export async function writeGroupSettlement(operation) {
  const route = Object.hasOwn(writeRoutes, operation.kind) ? writeRoutes[operation.kind] : null
  if (!route) throw new Error('Invalid group settlement operation.')
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(operation.key)) throw new Error('Invalid idempotency key.')
  const [path, body] = route(operation)
  const response = await apiClient.post(path, body, { ...config, timeout: 20000, headers: { 'Idempotency-Key': operation.key } })
  return financialData(response, settlementAckSchema)
}
