import { z } from 'zod'
import { writeTransaction } from '../../api/transaction.api.js'
import { writeRepayment } from '../../api/repayment.api.js'
import { writeDebtPayment, writePersonalOperation } from '../../api/personal.api.js'
import { writeGroupExpense } from '../../api/groupExpense.api.js'
import { writeGroupSettlement } from '../../api/groupSettlement.api.js'
import { writeGroupProjection } from '../../api/groupProjection.api.js'
import { apiClient } from '../../api/client.js'
import { ApiError, responseData } from '../../api/errors.js'
import { useAuthStore } from '../../store/auth.store.js'
import { positiveLongId, positiveLongIdSchema } from '../../utils/longId.js'

const id = z.string().regex(/^\d+$/)
const amount = z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/)
const payload = z.object({
  type: z.enum(['EXPENSE', 'INCOME', 'LEND', 'BORROW', 'TRANSFER']),
  amount,
  transactionDate: z.iso.date(),
  sourceAccountId: id.optional(), destinationAccountId: id.optional(), personAccountId: id.optional(),
  categoryId: id.optional(), dueDate: z.iso.date().optional(), description: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
}).strict()
const personalPayload = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('OTHER_PAID_FOR_ME'), attributableAmount: amount, payerPersonAccountId: id,
    expenseCategoryId: id, transactionDate: z.iso.date(), description: z.string().max(500).optional(),
  }).strict(),
  z.object({
    kind: z.literal('I_PAID_FOR_OTHERS'), paidAmount: amount, ownExpenseAmount: amount, moneyAccountId: id,
    expenseCategoryId: id.optional(),
    shares: z.array(z.object({ personAccountId: id, amount }).strict()).min(1).max(50),
    transactionDate: z.iso.date(), description: z.string().max(500).optional(),
  }).strict(),
])
const revisionChange = { expectedRevision: z.number().int().min(0).safe(), reason: z.string().trim().min(1).max(500) }
const percentage = z.string().regex(/^(?:100(?:\.0{1,4})?|\d{1,2}(?:\.\d{1,4})?)$/)
const participants = (item) => z.array(item).min(1).max(200)
  .refine((items) => new Set(items.map((entry) => entry.membershipId)).size === items.length)
const groupSplit = z.discriminatedUnion('method', [
  z.object({ method: z.literal('EQUAL'), participants: participants(z.object({ membershipId: positiveLongIdSchema }).strict()) }).strict(),
  z.object({ method: z.literal('EXACT'), participants: participants(z.object({ membershipId: positiveLongIdSchema, amount }).strict()) }).strict(),
  z.object({ method: z.literal('PERCENT'), participants: participants(z.object({ membershipId: positiveLongIdSchema, percentage }).strict()) }).strict(),
])
const revision = z.number().int().min(0).safe()
const groupVersion = {
  amount, transactionDate: z.iso.date(), description: z.string().trim().min(1).max(500), groupCategoryId: id.optional(),
  split: groupSplit.optional(),
}
// Shared groups send exactly one split shape; business groups send none (the claimant is always the signed-in author).
const groupChange = {
  expectedGroupRevision: z.number().int().min(0).safe(), expectedRevision: revisionChange.expectedRevision, reason: revisionChange.reason,
}
const groupRef = { groupId: positiveLongIdSchema, expenseKind: z.enum(['SHARED', 'BUSINESS']) }
const projectionMapping = z.object({
  partyKind: z.enum(['MEMBER', 'BUSINESS']), membershipId: positiveLongIdSchema.optional(), personAccountId: id,
}).strict()
const groupExpensePayload = z.object({
  expectedGroupRevision: z.number().int().min(0).safe(), ...groupVersion,
  myPersonalPosting: z.object({
    moneyAccountId: id, expenseCategoryId: id.optional(), partyMappings: z.array(projectionMapping).max(50),
  }).strict().optional(),
}).strict()
const projectionBase = {
  expectedSourceRevision: revision,
  expectedProjectionRevision: revision.nullable(),
  partyMappings: z.array(projectionMapping).max(50),
}
const expenseProjectionPayload = z.object({
  ...projectionBase, mode: z.enum(['PAYER_LINKED', 'PARTICIPANT_SHARE', 'BUSINESS_RECEIVABLE_ONLY']),
  expenseCategoryId: id.optional(), moneyAccountId: id.optional(),
}).strict()
const settlementProjectionPayload = z.object({
  ...projectionBase, expectedReceiptRevision: revision, moneyAccountId: id.optional(),
}).strict()
const splitMatchesKind = (operation, version) => (operation.expenseKind === 'SHARED') === Boolean(version.split)
const responseAction = z.enum(['confirm', 'reject', 'cancel'])
const proposalBase = {
  positionId: id, expectedPositionRevision: revision, amount, transactionDate: z.iso.date(),
  description: z.string().trim().min(1).max(500).optional(),
}
const base = { key: z.uuid(), definitive: z.boolean().default(false), recoveryVersion: z.literal(2).optional(), idEncoding: z.literal('long-string-v1').optional() }
const operationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create'), ...base, payload }).strict(),
  z.object({ kind: z.literal('update'), ...base, id, payload }).strict(),
  z.object({ kind: z.literal('reverse'), ...base, id }).strict(),
  z.object({
    kind: z.literal('repayment'), ...base,
    payload: z.object({
      originalTransactionId: id, accountId: id,
      amount,
      transactionDate: z.iso.date(), description: z.string().max(500).optional(),
    }).strict(),
  }).strict(),
  z.object({ kind: z.literal('personal-create'), ...base, payload: personalPayload }).strict(),
  z.object({
    kind: z.literal('personal-correct'), ...base, id,
    payload: z.object({ ...revisionChange, replacement: personalPayload }).strict(),
  }).strict(),
  z.object({ kind: z.literal('personal-reverse'), ...base, id, payload: z.object(revisionChange).strict() }).strict(),
  z.object({
    kind: z.literal('debt-payment'), ...base, debtRef: z.string().regex(/^origin:[1-9]\d{0,17}$/),
    payload: z.object({
      expectedRevision: revisionChange.expectedRevision, amount, moneyAccountId: id,
      transactionDate: z.iso.date(), description: z.string().max(500).optional(),
    }).strict(),
  }).strict(),
  z.object({ kind: z.literal('group-expense-create'), ...base, ...groupRef, payload: groupExpensePayload })
    .strict().refine((operation) => splitMatchesKind(operation, operation.payload)),
  z.object({
    kind: z.literal('group-expense-correct'), ...base, ...groupRef, expenseId: id,
    payload: z.object({ ...groupChange, replacement: z.object(groupVersion).strict() }).strict(),
  }).strict().refine((operation) => splitMatchesKind(operation, operation.payload.replacement)),
  z.object({
    kind: z.literal('group-expense-reverse'), ...base, ...groupRef, expenseId: id, payload: z.object(groupChange).strict(),
  }).strict(),
  z.object({
    kind: z.literal('group-settlement-propose'), ...base, groupId: groupRef.groupId, positionKind: z.enum(['SHARED_PAIR', 'BUSINESS_CLAIM']),
    payload: z.union([
      z.object({ ...proposalBase, debtorMembershipId: positiveLongIdSchema, creditorMembershipId: positiveLongIdSchema }).strict(),
      z.object({ ...proposalBase, employeeMembershipId: positiveLongIdSchema, direction: z.enum(['BUSINESS_TO_EMPLOYEE', 'EMPLOYEE_TO_BUSINESS']) }).strict(),
    ]),
  }).strict().refine((operation) => (operation.positionKind === 'BUSINESS_CLAIM') === ('employeeMembershipId' in operation.payload)),
  z.object({
    kind: z.literal('group-settlement-respond'), ...base, groupId: groupRef.groupId, settlementId: id, action: responseAction,
    payload: z.object({ expectedRevision: revision, expectedPositionRevision: revision }).strict(),
  }).strict(),
  z.object({
    kind: z.literal('group-compensation-propose'), ...base, groupId: groupRef.groupId, settlementId: id,
    payload: z.object({ expectedReceiptRevision: revision, amount, transactionDate: z.iso.date(), reason: revisionChange.reason }).strict(),
  }).strict(),
  z.object({
    kind: z.literal('group-compensation-respond'), ...base, groupId: groupRef.groupId, settlementId: id, compensationId: id,
    action: responseAction, payload: z.object({ expectedRevision: revision, expectedReceiptRevision: revision }).strict(),
  }).strict(),
  z.object({
    kind: z.literal('group-projection-expense'), ...base, groupId: groupRef.groupId, expenseId: id,
    payload: expenseProjectionPayload,
  }).strict(),
  z.object({
    kind: z.literal('group-projection-settlement'), ...base, groupId: groupRef.groupId, receiptId: id,
    payload: settlementProjectionPayload,
  }).strict(),
  z.object({
    kind: z.literal('group-projection-compensation'), ...base, groupId: groupRef.groupId, compensationId: id,
    payload: settlementProjectionPayload,
  }).strict(),
])
const rejectedCodes = new Set([
  'VALIDATION_ERROR', 'BAD_REQUEST', 'INVALID_TRANSACTION_AMOUNT', 'INVALID_TRANSACTION_TYPE',
  'INSUFFICIENT_BALANCE', 'INVALID_SOURCE_ACCOUNT', 'INVALID_DESTINATION_ACCOUNT', 'SAME_ACCOUNT_TRANSFER',
  'INVALID_CATEGORY', 'CATEGORY_TYPE_MISMATCH', 'PERSON_ACCOUNT_REQUIRED', 'MONEY_ACCOUNT_REQUIRED',
  'ACCOUNT_NOT_FOUND', 'ACCOUNT_ARCHIVED', 'TRANSACTION_NOT_FOUND', 'TRANSACTION_ALREADY_REVERSED',
  'TRANSACTION_HAS_DEPENDENCIES',
  'REPAYMENT_AMOUNT_INVALID', 'ORIGINAL_TRANSACTION_NOT_FOUND', 'INVALID_REPAYMENT_TRANSACTION',
  'REPAYMENT_EXCEEDS_OUTSTANDING', 'LOAN_ALREADY_SETTLED', 'LOAN_ALREADY_REVERSED', 'REPAYMENT_ACCOUNT_INVALID',
  'REVISION_CONFLICT', 'FEATURE_DISABLED', 'INVALID_AMOUNT', 'INVALID_SPLIT', 'INVALID_PERSONAL_COMPONENT',
  'PERSONAL_OPERATION_NOT_FOUND', 'PERSONAL_DEBT_NOT_FOUND', 'USE_LEGACY_REPAYMENT', 'USE_GROUP_SETTLEMENT',
  'INVALID_PERCENTAGE', 'GROUP_NOT_FOUND', 'GROUP_MEMBER_NOT_FOUND', 'GROUP_CATEGORY_NOT_FOUND', 'MEMBER_INACTIVE',
  'CATEGORY_INACTIVE', 'GROUP_ARCHIVED', 'GROUP_PERMISSION_DENIED', 'GROUP_IDENTITY_REQUIRED',
  'GROUP_EXPENSE_NOT_FOUND', 'GROUP_EXPENSE_REVERSED',
  'BUSINESS_REPRESENTATIVE_REQUIRED', 'GROUP_POSITION_NOT_FOUND', 'GROUP_SETTLEMENT_NOT_FOUND', 'SETTLEMENT_PARTY_REQUIRED',
  'POSITION_STALE', 'SETTLEMENT_STATE_INVALID', 'SETTLEMENT_EXCEEDS_BALANCE', 'SELF_CONFIRMATION_FORBIDDEN',
  'COMPENSATION_EXCEEDS_RECEIPT', 'PROJECTION_STALE', 'PROJECTION_SOURCE_REQUIRED',
  'PROJECTION_ALREADY_APPLIED', 'LINKED_PROJECTION_REQUIRED',
])
const rejectedStatuses = [400, 403, 404, 409, 422]

function dispatch(operation) {
  if (operation.kind.startsWith('group-expense-')) return writeGroupExpense(operation)
  if (operation.kind.startsWith('group-settlement-') || operation.kind.startsWith('group-compensation-')) return writeGroupSettlement(operation)
  if (operation.kind.startsWith('group-projection-')) return writeGroupProjection(operation)
  if (operation.kind === 'repayment') return writeRepayment(operation)
  if (operation.kind === 'debt-payment') return writeDebtPayment(operation)
  if (operation.kind.startsWith('personal-')) return writePersonalOperation(operation)
  return writeTransaction(operation)
}

function storageKey(userId) {
  const api = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'
  return `money-manager:pending-transaction:${api}:${userId}`
}

function normalizeLegacyGroupIds(value) {
  let ambiguous = false
  const visit = (item) => {
    if (!item || typeof item !== 'object') return
    for (const [field, entry] of Object.entries(item)) {
      if (field === 'groupId' || field === 'membershipId' || field.endsWith('MembershipId')) {
        if (typeof entry === 'number') {
          if (!Number.isSafeInteger(entry)) ambiguous = true
          else item[field] = String(entry)
        } else if (typeof entry === 'string' && positiveLongId(entry) && BigInt(entry) > BigInt(Number.MAX_SAFE_INTEGER)) {
          ambiguous = true
        }
      } else visit(entry)
    }
  }
  visit(value)
  return ambiguous
}

export function readPendingOperation(userId) {
  const raw = localStorage.getItem(storageKey(userId))
  if (raw === null) return null
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    throw new ApiError('The saved transaction recovery record is invalid. Do not start another transaction until it is resolved.')
  }
  if (typeof value?.kind === 'string' && value.kind.startsWith('group-') && value.idEncoding !== 'long-string-v1' && normalizeLegacyGroupIds(value)) {
    if (!z.uuid().safeParse(value.key).success) throw new ApiError('The saved transaction recovery record is invalid. Do not start another transaction until it is resolved.')
    return { kind: value.kind, key: value.key, definitive: false, ambiguousIdentifiers: true }
  }
  const parsed = operationSchema.safeParse(value)
  if (!parsed.success) throw new ApiError('The saved transaction recovery record is invalid. Do not start another transaction until it is resolved.')
  // Older clients could persist a rejection without proof of a prior uncertain attempt's outcome.
  return parsed.data.recoveryVersion === 2 ? parsed.data : { ...parsed.data, definitive: false }
}

function checkSession(userId, version) {
  const auth = useAuthStore.getState()
  if (!auth.isAuthenticated || String(auth.user?.id) !== String(userId) || auth.sessionVersion !== version) {
    throw new ApiError('Your session changed. Sign in again before retrying this transaction.')
  }
}

export async function executeTransaction(userId, input = null) {
  if (!navigator.locks || !crypto.randomUUID) {
    throw new ApiError('Safe transaction recovery is unavailable in this browser. No transaction was sent.')
  }
  const version = useAuthStore.getState().sessionVersion
  const key = storageKey(userId)
  return navigator.locks.request(key, async () => {
    checkSession(userId, version)
    let operation = readPendingOperation(userId)
    let canMarkDefinitive
    if (input) {
      if (operation && !operation.definitive) throw new ApiError('A previous financial operation is unresolved. Retry it before starting another.')
      const parsed = operationSchema.safeParse({ ...input, key: operation?.key || crypto.randomUUID(), definitive: false, recoveryVersion: 2,
        ...(input.kind?.startsWith('group-') && { idEncoding: 'long-string-v1' }) })
      if (!parsed.success) throw new ApiError('Invalid transaction request. No transaction was sent.')
      const candidate = parsed.data
      const signature = (value) => JSON.stringify([value.kind, value.id || null, value.debtRef || null, value.groupId || null,
        value.expenseId || null, value.settlementId || null, value.receiptId || null, value.compensationId || null,
        value.action || null, value.payload || null])
      if (operation && signature(operation) !== signature(candidate)) candidate.key = crypto.randomUUID()
      operation = candidate
      canMarkDefinitive = true
      localStorage.setItem(key, JSON.stringify(operation))
    } else if (!operation) {
      throw new ApiError('There is no pending transaction to retry.')
    } else if (operation.ambiguousIdentifiers) {
      throw new ApiError('This older saved operation has an ambiguous identifier. Check its result or contact support; do not retry it as a new transaction.')
    } else {
      canMarkDefinitive = operation.definitive
      operation = { ...operation, definitive: false }
      localStorage.setItem(key, JSON.stringify(operation))
    }
    try {
      const result = await dispatch(operation)
      localStorage.removeItem(key)
      return result
    } catch (error) {
      if (canMarkDefinitive && rejectedStatuses.includes(error.status) && rejectedCodes.has(error.errorCode)) {
        localStorage.setItem(key, JSON.stringify({ ...operation, definitive: true }))
      } else {
        localStorage.setItem(key, JSON.stringify({ ...operation, definitive: false }))
      }
      throw error
    }
  })
}

export async function resolvePendingOperation(userId) {
  if (!navigator.locks) {
    throw new ApiError('Safe transaction recovery is unavailable in this browser.')
  }
  const version = useAuthStore.getState().sessionVersion
  const key = storageKey(userId)
  return navigator.locks.request(key, async () => {
    checkSession(userId, version)
    const operation = readPendingOperation(userId)
    if (!operation || operation.definitive) throw new ApiError('There is no unresolved operation to check.')
    const response = await apiClient.post('/financial-write-recovery/resolve', null, {
      timeout: 20000, headers: { 'Idempotency-Key': operation.key },
    })
    const result = z.strictObject({ outcome: z.enum(['NOT_APPLIED', 'RECORDED']) }).safeParse(responseData(response))
    if (!result.success) throw new ApiError('The service returned an invalid recovery response.')
    checkSession(userId, version)
    if (result.data.outcome === 'NOT_APPLIED') localStorage.removeItem(key)
    return result.data.outcome
  })
}
