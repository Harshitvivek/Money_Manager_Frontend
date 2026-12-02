import { z } from 'zod'
import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { isCurrencyAmount } from '../utils/currency.js'
import { positiveLongId, positiveLongIdSchema } from '../utils/longId.js'

// Group expense reads and writes use the lossless parser: every JSON number (amount, ID, revision) arrives as a string.
const config = { transformResponse: [parseFinancialResponse] }
const money = z.string().refine(isCurrencyAmount)
const percentage = z.string().regex(/^\d{1,3}(?:\.\d{1,4})?$/)
const id = positiveLongIdSchema
const count = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe())
const instant = z.iso.datetime({ offset: true })
const text = z.string()

// Strict objects: an undocumented field (for example a user ID or personal account) rejects the whole response.
const personRef = z.strictObject({ username: text, displayName: text.nullable() })
const memberRef = z.strictObject({ membershipId: id, username: text, displayName: text.nullable() })
const categoryRef = z.strictObject({ id, name: text })
export const positionParty = z.strictObject({
  kind: z.enum(['MEMBER', 'BUSINESS']), membershipId: id.nullable(), username: text.nullable(),
  displayName: text.nullable(), groupId: id.nullable(), businessEntityId: id.nullable(), name: text.nullable(),
})
const businessClaim = z.strictObject({ business: positionParty, claimantMembershipId: id, claimant: memberRef, amount: money })
const expenseKind = z.enum(['SHARED', 'BUSINESS'])
const splitMethod = z.enum(['EQUAL', 'EXACT', 'PERCENT'])
const head = {
  id, groupId: id, revision: count, status: z.enum(['POSTED', 'REVERSED']), visibility: z.enum(['FULL', 'PERSONAL_SLICE']),
  authorMembershipId: id, author: memberRef, amount: money.nullable(), transactionDate: z.iso.date(), description: text,
  groupCategory: categoryRef.nullable(), splitMethod: splitMethod.nullable(), createdAt: instant, updatedAt: instant,
  expenseKind, businessClaim: businessClaim.nullable(),
}
const pageOf = (item) => z.strictObject({ items: z.array(item), page: count, size: count, totalElements: count, totalPages: count })

export const groupExpenseSummarySchema = z.strictObject({ ...head, participantCount: count.nullable(), myShare: money.nullable() })
export const groupExpensePageSchema = pageOf(groupExpenseSummarySchema)
export const groupExpenseSchema = z.strictObject({
  ...head,
  allocations: z.array(z.strictObject({ membershipId: id, member: personRef, amount: money, percentage: percentage.nullable() })),
})

export const groupWriteAckSchema = z.strictObject({
  operationId: id, resourceType: z.literal('GROUP_EXPENSE'), resourceId: id, revision: count, receiptId: id.nullable(),
})

export const expensePreviewSchema = z.strictObject({
  groupId: id, groupRevision: count, currency: z.literal('INR'), amount: money, transactionDate: z.iso.date(),
  description: text, groupCategory: categoryRef.nullable(), splitMethod: splitMethod.nullable(), payer: memberRef,
  payerShare: money.nullable(),
  allocations: z.array(z.strictObject({
    membershipId: id, member: personRef, amount: money, percentage: percentage.nullable(), baseAmount: money,
    remainderAwarded: z.boolean(),
  })),
  rounding: z.strictObject({ unit: text, rule: text, remainderPaise: count, explanation: text }).nullable(),
  obligations: z.array(z.strictObject({ debtor: memberRef, creditor: memberRef, amount: money })),
  expenseKind, businessClaim: businessClaim.nullable(),
}).refine((preview) => preview.expenseKind === 'BUSINESS'
  ? preview.businessClaim !== null && preview.splitMethod === null && preview.allocations.length === 0
  : preview.businessClaim === null && preview.splitMethod !== null && preview.rounding !== null)

export const positionSchema = z.strictObject({
  positionId: id, kind: z.enum(['SHARED_PAIR', 'BUSINESS_CLAIM']), revision: count, parties: z.array(positionParty),
  debtor: positionParty.nullable(), creditor: positionParty.nullable(), amount: money,
})
export const positionPageSchema = pageOf(positionSchema)

export const positionActivitySchema = pageOf(z.strictObject({
  id, type: z.enum(['EXPENSE_SHARE', 'BUSINESS_CLAIM', 'SHARE_ADJUSTMENT', 'CLAIM_ADJUSTMENT', 'SETTLEMENT', 'COMPENSATION']),
  expenseId: id.nullable(), expenseRevision: count.nullable(), settlementId: id.nullable(),
  debtorMembershipId: id.nullable(), creditorMembershipId: id.nullable(), amount: money, createdAt: instant,
}))

export const paymentDecisionSchema = pageOf(z.strictObject({
  id, kind: z.enum(['SETTLEMENT', 'COMPENSATION']), settlementId: id, positionId: id, amount: money, createdAt: instant,
}))

export const balancesSchema = z.strictObject({
  groupId: id, currency: z.literal('INR'), visibility: z.enum(['FULL', 'PERSONAL_SLICE']), totalExpense: money.nullable(),
  expenseCount: count.nullable(),
  members: pageOf(z.strictObject({
    membershipId: id, member: personRef, status: z.enum(['ACTIVE', 'LEFT', 'REMOVED']), lifetimePaid: money,
    lifetimeShare: money.nullable(), netOutstanding: money,
  })),
  groupType: z.enum(['SHARED_EXPENSES', 'BUSINESS_EXPENSES']),
  business: z.strictObject({
    business: positionParty, netOutstanding: money, totalLiability: money, totalReceivable: money,
    offsetsMemberBalances: z.boolean(),
  }).nullable(),
})

const rounding = z.strictObject({ unit: text, rule: text, remainderPaise: count, explanation: text })
const allocation = z.strictObject({ membershipId: id, member: personRef, amount: money, percentage: percentage.nullable() })
const expenseVersion = z.strictObject({
  revision: count, status: z.enum(['POSTED', 'REVERSED']), amount: money.nullable(), transactionDate: z.iso.date(),
  description: text, groupCategory: categoryRef.nullable(), splitMethod: splitMethod.nullable(),
  allocations: z.array(allocation), businessClaim: businessClaim.nullable(),
})
// The debtor owes the creditor `amount` more; IDs are null in a preview for rows that do not exist yet.
const obligationChange = z.strictObject({
  eventId: id.nullable(), eventType: z.enum(['EXPENSE_SHARE', 'BUSINESS_CLAIM', 'SHARE_ADJUSTMENT', 'CLAIM_ADJUSTMENT']),
  positionId: id.nullable(), debtor: positionParty, creditor: positionParty, amount: money,
})
const directedBalance = z.strictObject({ debtor: positionParty.nullable(), creditor: positionParty.nullable(), amount: money })
const changeKind = z.enum(['CREATED', 'CORRECTED', 'REVERSED'])

const workspaceEvent = z.strictObject({
  id, source: count, resourceId: id, kind: z.enum(['CREATED', 'CORRECTED', 'REVERSED', 'SETTLEMENT']),
  expenseKind: expenseKind.nullable(), status: text, description: text.nullable(), username: text.nullable(),
  displayName: text.nullable(), amount: money.nullable(), myShare: money.nullable(), createdAt: instant,
})
const workspaceCursor = z.strictObject({ time: instant, source: count, id })
export const workspaceActivitySchema = z.strictObject({ items: z.array(workspaceEvent), next: workspaceCursor.nullable() })
export const workspaceBalanceSchema = z.strictObject({ netOutstanding: money })

export const expenseChangePreviewSchema = z.strictObject({
  groupId: id, groupRevision: count, currency: z.literal('INR'), expenseId: id, expectedRevision: count,
  changeKind: z.enum(['CORRECTED', 'REVERSED']), expenseKind, before: expenseVersion, after: expenseVersion.nullable(),
  rounding: rounding.nullable(), adjustments: z.array(obligationChange),
  positions: z.array(z.strictObject({
    positionId: id.nullable(), kind: z.enum(['SHARED_PAIR', 'BUSINESS_CLAIM']), parties: z.array(positionParty),
    before: directedBalance, after: directedBalance,
  })),
}).refine((preview) => (preview.changeKind === 'REVERSED') === (preview.after === null))

export const expenseRevisionPageSchema = pageOf(z.strictObject({
  id, revision: count, changeKind, status: z.enum(['POSTED', 'REVERSED']), visibility: z.enum(['FULL', 'PERSONAL_SLICE']),
  actorMembershipId: id, actor: memberRef, reason: text.nullable(), createdAt: instant, version: expenseVersion,
  obligationChanges: z.array(obligationChange),
}))

export const groupCategorySchema = z.strictObject({
  id, groupId: id, name: text, status: z.enum(['ACTIVE', 'INACTIVE']), revision: count, createdAt: instant, updatedAt: instant,
})
export const groupCategoryPageSchema = pageOf(groupCategorySchema)
const categoryChangeSchema = z.strictObject({ category: groupCategorySchema, groupRevision: count })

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

function writeOptions(key) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw new Error('Invalid idempotency key.')
  return { ...config, timeout: 20000, headers: { 'Idempotency-Key': key } }
}

const exact = (value) => new LosslessNumber(String(value))

/**
 * Serializes a create/preview body with money, percentages and identifiers as exact JSON numbers (the backend rejects
 * strings). Only documented fields are sent; business bodies never carry a split.
 */
export function groupExpenseBody(payload) {
  const body = versionBody(payload, { expectedGroupRevision: exact(payload.expectedGroupRevision) })
  if (payload.myPersonalPosting) {
    const posting = payload.myPersonalPosting
    body.myPersonalPosting = {
      ...(posting.moneyAccountId != null && { moneyAccountId: exact(posting.moneyAccountId) }),
      ...(posting.expenseCategoryId != null && { expenseCategoryId: exact(posting.expenseCategoryId) }),
      partyMappings: posting.partyMappings.map((mapping) => ({
        partyKind: mapping.partyKind,
        ...(mapping.membershipId != null && { membershipId: exact(requireId(mapping.membershipId)) }),
        personAccountId: exact(mapping.personAccountId),
      })),
    }
  }
  return stringify(body)
}

function versionBody(payload, body) {
  Object.assign(body, { amount: exact(payload.amount), transactionDate: payload.transactionDate, description: payload.description })
  if (payload.groupCategoryId != null) body.groupCategoryId = exact(payload.groupCategoryId)
  if (payload.split) {
    body.split = {
      method: payload.split.method,
      participants: payload.split.participants.map((item) => ({
        membershipId: exact(requireId(item.membershipId)),
        ...(item.amount != null && { amount: exact(item.amount) }),
        ...(item.percentage != null && { percentage: exact(item.percentage) }),
      })),
    }
  }
  return body
}

/**
 * Correction/reversal body. The replacement is a complete new version (no `expectedGroupRevision` of its own); a
 * reversal has none. A blank reason is left out of previews, where it is optional.
 */
export function groupExpenseChangeBody(payload) {
  const body = { expectedGroupRevision: exact(payload.expectedGroupRevision), expectedRevision: exact(payload.expectedRevision) }
  if (payload.reason) body.reason = payload.reason
  if (payload.replacement) body.replacement = versionBody(payload.replacement, {})
  return stringify(body)
}

const get = async (schema, path, params, signal) => financialData(await apiClient.get(path, { ...config, params, signal }), schema)

export const listFinancialActivity = (groupId, { cursor, size = 20, signal } = {}) => get(workspaceActivitySchema,
  `${groupPath(groupId)}/financial-activity`, cursor ? { beforeTime: cursor.time, beforeSource: cursor.source, beforeId: cursor.id, size } : { size }, signal)
export const getMyGroupBalance = (groupId, { signal } = {}) =>
  get(workspaceBalanceSchema, `${groupPath(groupId)}/balances/mine`, undefined, signal)

export const listGroupExpenses = (groupId, { params, signal } = {}) => get(groupExpensePageSchema, `${groupPath(groupId)}/expenses`, params, signal)
export const getGroupExpense = (groupId, expenseId, { signal } = {}) =>
  get(groupExpenseSchema, `${groupPath(groupId)}/expenses/${requireId(expenseId)}`, undefined, signal)
export const getGroupBalances = (groupId, { page = 0, size = 20, signal } = {}) =>
  get(balancesSchema, `${groupPath(groupId)}/balances`, { page, size }, signal)
export const listGroupPositions = (groupId, { params, signal } = {}) => get(positionPageSchema, `${groupPath(groupId)}/positions`, params, signal)
export const getGroupPosition = (groupId, positionId, { signal } = {}) =>
  get(positionSchema, `${groupPath(groupId)}/positions/${requireId(positionId)}`, undefined, signal)
export const listPositionActivity = (groupId, positionId, { page = 0, size = 20, signal } = {}) =>
  get(positionActivitySchema, `${groupPath(groupId)}/positions/${requireId(positionId)}/activity`, { page, size }, signal)
export const listPaymentDecisions = (groupId, { page = 0, size = 20, signal } = {}) =>
  get(paymentDecisionSchema, `${groupPath(groupId)}/payment-decisions`, { page, size }, signal)
export const listGroupCategories = (groupId, { status = 'ACTIVE', search, page = 0, size = 100, signal } = {}) =>
  get(groupCategoryPageSchema, `${groupPath(groupId)}/categories`, { ...(status && { status }), ...(search && { search }), page, size }, signal)

/** Owner/admin only. Bumps the group revision, which the response reports. */
export async function createGroupCategory(groupId, { expectedGroupRevision, name }) {
  const response = await apiClient.post(`${groupPath(groupId)}/categories`,
    stringify({ expectedGroupRevision: exact(expectedGroupRevision), name }), config)
  return financialData(response, categoryChangeSchema)
}

/** Backend-authoritative, keyless preview. It writes, reserves and authorizes nothing; create revalidates everything. */
export async function previewGroupExpense(groupId, payload, { signal } = {}) {
  const response = await apiClient.post(`${groupPath(groupId)}/expenses/preview`, groupExpenseBody(payload), { ...config, signal })
  return financialData(response, expensePreviewSchema)
}

const expensePath = (groupId, expenseId) => `${groupPath(groupId)}/expenses/${requireId(expenseId)}`

export const listGroupExpenseRevisions = (groupId, expenseId, { page = 0, size = 20, signal } = {}) =>
  get(expenseRevisionPageSchema, `${expensePath(groupId, expenseId)}/revisions`, { page, size }, signal)

/** Author-only, keyless before/after preview of a correction (with `replacement`) or reversal (without). Writes nothing. */
export async function previewGroupExpenseChange(groupId, expenseId, payload, { signal } = {}) {
  const action = payload.replacement ? 'corrections' : 'reverse'
  const response = await apiClient.post(`${expensePath(groupId, expenseId)}/${action}/preview`, groupExpenseChangeBody(payload), { ...config, signal })
  return financialData(response, expenseChangePreviewSchema)
}

const writeRoutes = {
  'group-expense-create': (operation) => [`${groupPath(operation.groupId)}/expenses`, groupExpenseBody(operation.payload)],
  'group-expense-correct': (operation) => [`${expensePath(operation.groupId, operation.expenseId)}/corrections`, groupExpenseChangeBody(operation.payload)],
  'group-expense-reverse': (operation) => [`${expensePath(operation.groupId, operation.expenseId)}/reverse`, groupExpenseChangeBody(operation.payload)],
}

/** Dispatched only through the durable financial-operation recovery slot. */
export async function writeGroupExpense(operation) {
  const route = Object.hasOwn(writeRoutes, operation.kind) ? writeRoutes[operation.kind] : null
  if (!route) throw new Error('Invalid group expense operation.')
  const [path, body] = route(operation)
  const response = await apiClient.post(path, body, writeOptions(operation.key))
  return financialData(response, groupWriteAckSchema)
}
