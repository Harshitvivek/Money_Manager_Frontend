import { z } from 'zod'
import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'
import { parseFinancialResponse } from './financialResponse.js'
import { financialComponentsSchema, hasDocumentedComposition } from './financialSchemas.js'
import { isCurrencyAmount } from '../utils/currency.js'

const id = z.string().regex(/^\d+$/)
const count = id.transform(Number).pipe(z.number().int().nonnegative().safe())
const money = z.string().refine(isCurrencyAmount)
const groupSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('EXPENSE'), groupId: id, sourceId: id }),
  z.strictObject({ kind: z.literal('SETTLEMENT'), groupId: id, sourceId: id, settlementId: id }),
])
const transactionSchema = z.object({
  id, type: z.enum(['EXPENSE', 'INCOME', 'LEND', 'BORROW', 'TRANSFER', 'REPAYMENT_RECEIVED', 'REPAYMENT_MADE',
    'ON_BEHALF', 'DEBT_PAYMENT', 'GROUP_EXPENSE', 'GROUP_SETTLEMENT']),
  amount: money, transactionDate: z.iso.date(),
  sourceAccountId: id.nullable(), destinationAccountId: id.nullable(), personAccountId: id.nullable(),
  categoryId: id.nullable(), dueDate: z.iso.date().nullable(), description: z.string().nullable(),
  notes: z.string().nullable(), status: z.enum(['POSTED', 'REVERSED']), revision: count,
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  operationId: id.optional(), ownExpenseAmount: money.optional(), components: financialComponentsSchema.optional(),
  groupSource: groupSourceSchema.optional(),
}).refine(hasDocumentedComposition)
  .refine((row) => row.groupSource === undefined
    || (row.type === 'GROUP_EXPENSE' && row.groupSource.kind === 'EXPENSE')
    || (row.type === 'GROUP_SETTLEMENT' && row.groupSource.kind === 'SETTLEMENT'))
const pageSchema = z.object({ items: z.array(transactionSchema), page: count, size: count, totalElements: count, totalPages: count })
const config = { transformResponse: [parseFinancialResponse] }

function data(response, schema) {
  const parsed = schema.safeParse(responseData(response))
  if (!parsed.success) throw new ApiError('The service returned an unexpected transaction response.')
  return parsed.data
}

export async function listTransactions({ params, signal } = {}) {
  return data(await apiClient.get('/transactions', { ...config, params, signal }), pageSchema)
}

export async function getRecentTransactions({ size = 10, signal } = {}) {
  return data(await apiClient.get('/transactions/recent', { ...config, params: { size }, signal }), pageSchema)
}

export async function getTransaction(id, { signal } = {}) {
  return data(await apiClient.get(`/transactions/${id}`, { ...config, signal }), transactionSchema)
}

export function transactionBody(values) {
  const body = { ...values, amount: new LosslessNumber(values.amount) }
  for (const field of ['sourceAccountId', 'destinationAccountId', 'personAccountId', 'categoryId']) {
    if (body[field] != null) body[field] = new LosslessNumber(body[field])
  }
  return stringify(body)
}

export async function writeTransaction(operation) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(operation.key)) throw new Error('Invalid idempotency key.')
  const options = { ...config, timeout: 20000, headers: { 'Idempotency-Key': operation.key } }
  let response
  if (operation.kind === 'create') response = await apiClient.post('/transactions', transactionBody(operation.payload), options)
  else if (operation.kind === 'update' && /^\d+$/.test(operation.id)) response = await apiClient.put(`/transactions/${operation.id}`, transactionBody(operation.payload), options)
  else if (operation.kind === 'reverse' && /^\d+$/.test(operation.id)) response = await apiClient.post(`/transactions/${operation.id}/reverse`, null, options)
  else throw new Error('Invalid transaction operation.')
  return data(response, transactionSchema)
}
