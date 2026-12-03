import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { ApiError } from './errors.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import {
  capabilitiesSchema, debtPaymentSchema, operationPreviewSchema, operationRevisionsSchema, personalDebtDetailSchema,
  personalDebtPageSchema, personalDebtSchema, personalDebtHistoryPageSchema, personalOperationSchema,
} from './financialSchemas.js'

const config = { transformResponse: [parseFinancialResponse] }
const idPattern = /^[1-9]\d{0,17}$/
export const debtRefPattern = /^(origin|loan):[1-9]\d{0,17}$/

function requireId(value) {
  if (!idPattern.test(String(value))) throw new Error('Invalid identifier.')
  return value
}

function requireDebtRef(value) {
  if (!debtRefPattern.test(String(value))) throw new Error('Invalid debt reference.')
  return value
}

function writeOptions(key) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw new Error('Invalid idempotency key.')
  return { ...config, timeout: 20000, headers: { 'Idempotency-Key': key } }
}

export async function getCapabilities({ signal } = {}) {
  const response = await apiClient.get('/capabilities', { ...config, signal })
  try {
    return financialData(response, capabilitiesSchema)
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    throw new ApiError('The service returned an invalid feature availability response.',
      { status: response.status, errorCode: 'INVALID_CAPABILITIES_RESPONSE' })
  }
}

export async function getPersonalOperation(id, { signal } = {}) {
  const response = await apiClient.get(`/personal-expense-operations/${requireId(id)}`, { ...config, signal })
  return financialData(response, personalOperationSchema)
}

export async function getOperationRevisions(id, { signal } = {}) {
  const response = await apiClient.get(`/personal-expense-operations/${requireId(id)}/revisions`, { ...config, signal })
  return financialData(response, operationRevisionsSchema)
}

export async function listPersonalDebts({ params, signal } = {}) {
  const response = await apiClient.get('/personal-debts', { ...config, params, signal })
  return financialData(response, personalDebtPageSchema)
}

export async function getPersonalDebt(ref, { signal } = {}) {
  const response = await apiClient.get(`/personal-debts/${requireDebtRef(ref)}`, { ...config, signal })
  return financialData(response, personalDebtDetailSchema)
}

export async function getPersonalDebtSummary(ref, { signal } = {}) {
  const response = await apiClient.get(`/personal-debts/${requireDebtRef(ref)}/summary`, { ...config, signal })
  return financialData(response, personalDebtSchema)
}

export async function getPersonalDebtHistory(ref, { page = 0, size = 20, signal } = {}) {
  const response = await apiClient.get(`/personal-debts/${requireDebtRef(ref)}/history`, { ...config, params: { page, size }, signal })
  return financialData(response, personalDebtHistoryPageSchema)
}

const exact = (value) => new LosslessNumber(String(value))

/** Serializes a create/replacement body with every amount and identifier as an exact JSON number. */
export function operationBody(payload) {
  const body = { ...payload }
  for (const field of ['attributableAmount', 'paidAmount', 'ownExpenseAmount', 'payerPersonAccountId',
    'moneyAccountId', 'expenseCategoryId']) {
    if (body[field] != null) body[field] = exact(body[field])
  }
  if (body.shares) body.shares = body.shares.map((share) => ({ personAccountId: exact(share.personAccountId), amount: exact(share.amount) }))
  return body
}

/**
 * Read-only, backend-authoritative effects of a create, correction or reversal. Takes the same `{kind, id, payload}`
 * shape as the matching write but sends no idempotency key; the server writes and locks nothing.
 */
export async function previewPersonalOperation(operation, { signal } = {}) {
  const options = { ...config, signal }
  let response
  if (operation.kind === 'personal-create') {
    response = await apiClient.post('/personal-expense-operations/preview', stringify(operationBody(operation.payload)), options)
  } else if (operation.kind === 'personal-correct') {
    const { expectedRevision, reason, replacement } = operation.payload
    response = await apiClient.post(`/personal-expense-operations/${requireId(operation.id)}/corrections/preview`,
      stringify({ expectedRevision: exact(expectedRevision), ...(reason && { reason }), replacement: operationBody(replacement) }), options)
  } else if (operation.kind === 'personal-reverse') {
    response = await apiClient.post(`/personal-expense-operations/${requireId(operation.id)}/reverse/preview`,
      stringify({ expectedRevision: exact(operation.payload.expectedRevision) }), options)
  } else {
    throw new Error('Invalid personal operation.')
  }
  return financialData(response, operationPreviewSchema)
}

export async function writePersonalOperation(operation) {
  const options = writeOptions(operation.key)
  let response
  if (operation.kind === 'personal-create') {
    response = await apiClient.post('/personal-expense-operations', stringify(operationBody(operation.payload)), options)
  } else if (operation.kind === 'personal-correct') {
    const { expectedRevision, reason, replacement } = operation.payload
    response = await apiClient.post(`/personal-expense-operations/${requireId(operation.id)}/corrections`,
      stringify({ expectedRevision: exact(expectedRevision), reason, replacement: operationBody(replacement) }), options)
  } else if (operation.kind === 'personal-reverse') {
    const { expectedRevision, reason } = operation.payload
    response = await apiClient.post(`/personal-expense-operations/${requireId(operation.id)}/reverse`,
      stringify({ expectedRevision: exact(expectedRevision), reason }), options)
  } else {
    throw new Error('Invalid personal operation.')
  }
  return financialData(response, personalOperationSchema)
}

export async function writeDebtPayment(operation) {
  if (operation.kind !== 'debt-payment' || !operation.debtRef.startsWith('origin:')) throw new Error('Invalid debt payment.')
  const options = writeOptions(operation.key)
  const { expectedRevision, amount, moneyAccountId, ...rest } = operation.payload
  const body = stringify({ ...rest, expectedRevision: exact(expectedRevision), amount: exact(amount), moneyAccountId: exact(moneyAccountId) })
  const response = await apiClient.post(`/personal-debts/${requireDebtRef(operation.debtRef)}/payments`, body, options)
  return financialData(response, debtPaymentSchema)
}
