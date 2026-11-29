import { apiClient } from './client.js'
import { LosslessNumber, stringify } from 'lossless-json'
import { outstandingLoansSchema, outstandingPageSchema, repaymentPageSchema, repaymentSchema } from './financialSchemas.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'

const config = { transformResponse: [parseFinancialResponse] }

export async function listOutstanding({ params, signal } = {}) {
  const response = await apiClient.get('/repayments/outstanding', { ...config, params, signal })
  return financialData(response, outstandingPageSchema)
}

export async function listRepayments({ page = 0, size = 12, signal, originalId } = {}) {
  const path = originalId ? `/transactions/${originalId}/repayments` : '/repayments'
  const response = await apiClient.get(path, { ...config, params: { page, size }, signal })
  return financialData(response, repaymentPageSchema)
}

export async function getRepayment(id, { signal } = {}) {
  const response = await apiClient.get(`/repayments/${id}`, { ...config, signal })
  return financialData(response, repaymentSchema)
}

export async function writeRepayment(operation) {
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(operation.key)) throw new Error('Invalid idempotency key.')
  const body = stringify({
    ...operation.payload,
    amount: new LosslessNumber(operation.payload.amount),
    originalTransactionId: new LosslessNumber(operation.payload.originalTransactionId),
    accountId: new LosslessNumber(operation.payload.accountId),
  })
  const response = await apiClient.post('/repayments', body, {
    ...config, timeout: 20000, headers: { 'Idempotency-Key': operation.key },
  })
  return financialData(response, repaymentSchema)
}

export async function getOutstandingLoans({ status, page, signal }) {
  const response = await apiClient.get('/repayments/outstanding', {
    signal,
    params: { status, page, size: 5 },
    transformResponse: [parseFinancialResponse],
  })
  return financialData(response, outstandingLoansSchema)
}
