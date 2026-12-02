import { z } from 'zod'
import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { isCurrencyAmount } from '../utils/currency.js'
import { groupExpenseBody } from './groupExpense.api.js'
import { positiveLongId, positiveLongIdSchema } from '../utils/longId.js'

const config = { transformResponse: [parseFinancialResponse] }
const id = positiveLongIdSchema
const count = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe())
const money = z.string().refine(isCurrencyAmount)
const signedMoney = z.string().regex(/^-?(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/)
const itemState = z.enum(['NOT_TRACKING', 'CURRENT', 'REVIEW_REQUIRED', 'AWAITING_ACCOUNT'])

const pendingItemSchema = z.strictObject({
  kind: z.string(), sourceId: id, sourceRevision: count, status: z.string(), privateError: z.string().nullable(),
})

export const groupProjectionItemSchema = z.strictObject({
  sourceKind: z.enum(['EXPENSE', 'SETTLEMENT', 'COMPENSATION']), sourceId: id, groupId: id,
  acceptedSourceRevision: count.nullable(), latestSourceRevision: count.nullable(), projectionRevision: count.nullable(),
  state: itemState, transactionIds: z.array(id), pendingItems: z.array(pendingItemSchema),
  groupName: z.string().optional(), sourceLabel: z.string().optional(),
})

export const groupProjectionPageSchema = z.strictObject({
  items: z.array(groupProjectionItemSchema), page: count, size: count, totalElements: count, totalPages: count,
})

export const groupProjectionPreviewSchema = z.strictObject({
  sourceKind: z.enum(['EXPENSE', 'SETTLEMENT', 'COMPENSATION']), sourceId: id, sourceRevision: count, mode: z.string(),
  expenseAmount: money, moneyChange: signedMoney,
  privateEffects: z.array(z.strictObject({ accountId: id, change: signedMoney })), notices: z.array(z.string()),
})

export const draftProjectionPreviewSchema = z.strictObject({
  groupRevision: count, expenseAmount: money, moneyChange: signedMoney,
  privateEffects: z.array(z.strictObject({ accountId: id, change: signedMoney })), notices: z.array(z.string()),
})

export const groupProjectionAckSchema = z.strictObject({
  operationId: id, resourceType: z.literal('PERSONAL_GROUP_PROJECTION'), resourceId: id,
  revision: count, receiptId: id.nullable(),
})

function requireId(value) {
  const id = positiveLongId(value)
  if (!id) throw new Error('Invalid identifier.')
  return id
}

const exact = (value) => new LosslessNumber(String(value))

/** Serializes revisions and private account identifiers as exact JSON numbers. */
export function groupProjectionBody(payload) {
  const body = {
    expectedSourceRevision: exact(payload.expectedSourceRevision),
    expectedProjectionRevision: payload.expectedProjectionRevision == null ? null : exact(payload.expectedProjectionRevision),
    partyMappings: (payload.partyMappings ?? []).map((mapping) => ({
      partyKind: mapping.partyKind,
      ...(mapping.membershipId == null ? {} : { membershipId: exact(requireId(mapping.membershipId)) }),
      personAccountId: exact(mapping.personAccountId),
    })),
  }
  if (payload.expectedReceiptRevision != null) body.expectedReceiptRevision = exact(payload.expectedReceiptRevision)
  if (payload.mode != null) body.mode = payload.mode
  if (payload.expenseCategoryId != null) body.expenseCategoryId = exact(payload.expenseCategoryId)
  if (payload.moneyAccountId != null) body.moneyAccountId = exact(payload.moneyAccountId)
  return stringify(body)
}

export async function listGroupProjections({ params, signal } = {}) {
  const response = await apiClient.get('/users/me/group-projections', { ...config, params, signal })
  return financialData(response, groupProjectionPageSchema)
}

export async function getExpenseProjection(expenseId, { signal } = {}) {
  const response = await apiClient.get(`/users/me/group-projections/expenses/${requireId(expenseId)}`, { ...config, signal })
  return financialData(response, groupProjectionItemSchema.nullable())
}

export async function getProjectionSettlementSource(receiptId, { signal } = {}) {
  const response = await apiClient.get(`/users/me/group-projections/settlements/${requireId(receiptId)}/source`,
    { ...config, signal })
  return financialData(response, z.strictObject({ groupId: id, settlementId: id }))
}

export async function previewGroupExpenseProjection(expenseId, payload, { signal } = {}) {
  const response = await apiClient.post(`/users/me/group-projections/expenses/${requireId(expenseId)}/preview`,
    groupProjectionBody(payload), { ...config, signal })
  return financialData(response, groupProjectionPreviewSchema)
}

export async function previewGroupSettlementProjection(receiptId, payload, { signal } = {}) {
  const response = await apiClient.post(`/users/me/group-projections/settlements/${requireId(receiptId)}/preview`,
    groupProjectionBody(payload), { ...config, signal })
  return financialData(response, groupProjectionPreviewSchema)
}

export async function previewGroupDraftProjection(groupId, payload, { signal } = {}) {
  const response = await apiClient.post(`/users/me/group-projections/draft-expenses/${requireId(groupId)}/preview`,
    groupExpenseBody(payload), { ...config, signal })
  return financialData(response, draftProjectionPreviewSchema)
}

export async function previewGroupCompensationProjection(compensationId, payload, { signal } = {}) {
  const response = await apiClient.post(`/users/me/group-projections/settlement-compensations/${requireId(compensationId)}/preview`,
    groupProjectionBody(payload), { ...config, signal })
  return financialData(response, groupProjectionPreviewSchema)
}

function writeOptions(key) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw new Error('Invalid idempotency key.')
  return { ...config, timeout: 20000, headers: { 'Idempotency-Key': key } }
}

/** Called through the existing durable, cross-tab coordinated financial-operation slot. */
export async function writeGroupProjection(operation) {
  let path
  if (operation.kind === 'group-projection-expense') {
    path = `/users/me/group-projections/expenses/${requireId(operation.expenseId)}/accept`
  } else if (operation.kind === 'group-projection-settlement') {
    path = `/users/me/group-projections/settlements/${requireId(operation.receiptId)}/accept`
  } else if (operation.kind === 'group-projection-compensation') {
    path = `/users/me/group-projections/settlement-compensations/${requireId(operation.compensationId)}/accept`
  } else {
    throw new Error('Invalid group projection operation.')
  }
  const response = await apiClient.post(path, groupProjectionBody(operation.payload), writeOptions(operation.key))
  return financialData(response, groupProjectionAckSchema)
}
