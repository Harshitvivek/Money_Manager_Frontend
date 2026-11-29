import { apiClient } from './client.js'
import { ApiError } from './errors.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { reportCategorySchema, reportLendingSchema, reportMonthlySchema, reportStatementSchema } from './financialSchemas.js'

async function report(path, params, schema, signal) {
  const response = await apiClient.get(path, { params, signal, transformResponse: [parseFinancialResponse] })
  return financialData(response, schema)
}

export async function getMonthlyReport(params, { signal } = {}) {
  const data = await report('/reports/monthly-summary', params, reportMonthlySchema, signal)
  if (data.year !== Number(params.year) || data.month !== Number(params.month)) throw new ApiError('The service returned a different report period.')
  return data
}

export async function getCategoryReport(params, { signal } = {}) {
  const data = await report('/reports/category-summary', params, reportCategorySchema, signal)
  if (data.type !== params.type || data.fromDate !== params.fromDate || data.toDate !== params.toDate) throw new ApiError('The service returned different report filters.')
  return data
}

export async function getStatementReport(params, { signal } = {}) {
  const data = await report('/reports/account-statement', params, reportStatementSchema, signal)
  if (data.accountId !== params.accountId || data.fromDate !== params.fromDate || data.toDate !== params.toDate || data.transactions.page !== params.page) {
    throw new ApiError('The service returned different report filters.')
  }
  return data
}

export async function getLendingReport(params, { signal } = {}) {
  const data = await report('/reports/lending-borrowing', params, reportLendingSchema, signal)
  if (data.outstanding.page !== params.page) throw new ApiError('The service returned an unexpected report page.')
  return data
}
