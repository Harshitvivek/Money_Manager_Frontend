import { apiClient } from './client.js'
import { LosslessNumber, stringify } from 'lossless-json'
import { accountBalanceSchema, accountPageSchema, accountSchema, accountStatementSchema, customAccountsSchema } from './financialSchemas.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'

const financialConfig = { transformResponse: [parseFinancialResponse] }

export async function listAccounts({ params, signal }) {
  const response = await apiClient.get('/accounts', { ...financialConfig, params, signal })
  return financialData(response, accountPageSchema)
}

export async function getAccount(id, { signal } = {}) {
  const response = await apiClient.get(`/accounts/${id}`, { ...financialConfig, signal })
  return financialData(response, accountSchema)
}

export async function getAccountBalance(id, { signal } = {}) {
  const response = await apiClient.get(`/accounts/${id}/balance`, { ...financialConfig, signal })
  return financialData(response, accountBalanceSchema)
}

export async function getAccountStatement(id, { signal } = {}) {
  const response = await apiClient.get(`/accounts/${id}/statement`, { ...financialConfig, signal })
  return financialData(response, accountStatementSchema)
}

export async function createAccount(values) {
  const body = stringify({ ...values, openingBalance: new LosslessNumber(values.openingBalance) })
  const response = await apiClient.post('/accounts', body, financialConfig)
  return financialData(response, accountSchema)
}

export async function updateAccount(id, values) {
  const response = await apiClient.put(`/accounts/${id}`, values, financialConfig)
  return financialData(response, accountSchema)
}

export async function changeAccountStatus(id, action) {
  if (!['archive', 'restore'].includes(action)) throw new Error('Invalid account status action.')
  const response = await apiClient.patch(`/accounts/${id}/${action}`, undefined, financialConfig)
  return financialData(response, accountSchema)
}

export async function getCustomAccounts({ page, signal }) {
  const response = await apiClient.get('/accounts', {
    signal,
    params: { accountGroup: 'CUSTOM', page, size: 5 },
    transformResponse: [parseFinancialResponse],
  })
  return financialData(response, customAccountsSchema)
}
