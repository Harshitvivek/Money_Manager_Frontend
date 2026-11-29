import { z } from 'zod'
import { writeTransaction } from '../../api/transaction.api.js'
import { writeRepayment } from '../../api/repayment.api.js'
import { ApiError } from '../../api/errors.js'
import { useAuthStore } from '../../store/auth.store.js'

const id = z.string().regex(/^\d+$/)
const payload = z.object({
  type: z.enum(['EXPENSE', 'INCOME', 'LEND', 'BORROW', 'TRANSFER']),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/),
  transactionDate: z.iso.date(),
  sourceAccountId: id.optional(), destinationAccountId: id.optional(), personAccountId: id.optional(),
  categoryId: id.optional(), dueDate: z.iso.date().optional(), description: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
}).strict()
const operationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create'), key: z.uuid(), definitive: z.boolean().default(false), payload }).strict(),
  z.object({ kind: z.literal('update'), key: z.uuid(), definitive: z.boolean().default(false), id, payload }).strict(),
  z.object({ kind: z.literal('reverse'), key: z.uuid(), definitive: z.boolean().default(false), id }).strict(),
  z.object({
    kind: z.literal('repayment'), key: z.uuid(), definitive: z.boolean().default(false),
    payload: z.object({
      originalTransactionId: id, accountId: id,
      amount: z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/),
      transactionDate: z.iso.date(), description: z.string().max(500).optional(),
    }).strict(),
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
])

function storageKey(userId) {
  const api = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'
  return `money-manager:pending-transaction:${api}:${userId}`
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
  const parsed = operationSchema.safeParse(value)
  if (!parsed.success) throw new ApiError('The saved transaction recovery record is invalid. Do not start another transaction until it is resolved.')
  return parsed.data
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
      const parsed = operationSchema.safeParse({ ...input, key: operation?.key || crypto.randomUUID(), definitive: false })
      if (!parsed.success) throw new ApiError('Invalid transaction request. No transaction was sent.')
      const candidate = parsed.data
      const signature = (value) => JSON.stringify([value.kind, value.id || null, value.payload || null])
      if (operation && signature(operation) !== signature(candidate)) candidate.key = crypto.randomUUID()
      operation = candidate
      canMarkDefinitive = true
      localStorage.setItem(key, JSON.stringify(operation))
    } else if (!operation) {
      throw new ApiError('There is no pending transaction to retry.')
    } else {
      canMarkDefinitive = operation.definitive
      operation = { ...operation, definitive: false }
      localStorage.setItem(key, JSON.stringify(operation))
    }
    try {
      const result = operation.kind === 'repayment' ? await writeRepayment(operation) : await writeTransaction(operation)
      localStorage.removeItem(key)
      return result
    } catch (error) {
      if (canMarkDefinitive && [400, 404, 409, 422].includes(error.status) && rejectedCodes.has(error.errorCode)) {
        localStorage.setItem(key, JSON.stringify({ ...operation, definitive: true }))
      } else {
        localStorage.setItem(key, JSON.stringify({ ...operation, definitive: false }))
      }
      throw error
    }
  })
}
