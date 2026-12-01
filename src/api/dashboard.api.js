import { apiClient } from './client.js'
import { ApiError } from './errors.js'
import { financialData, parseFinancialResponse } from './financialResponse.js'
import { getDashboardGroupActivity } from './groupReport.api.js'
import {
  dashboardAccountsSchema, monthlySummarySchema, outstandingSummarySchema,
  recentTransactionsSchema, summarySchema,
} from './financialSchemas.js'

async function get(path, schema, { signal, params } = {}) {
  const response = await apiClient.get(path, { signal, params, transformResponse: [parseFinancialResponse] })
  return financialData(response, schema)
}

export const getDashboardSummary = (options) => get('/dashboard/summary', summarySchema, options)
export const getDashboardAccounts = (options) => get('/dashboard/accounts', dashboardAccountsSchema, options)
export const getRecentTransactions = (options) => get('/dashboard/recent-transactions', recentTransactionsSchema, options)
export async function getMonthlySummary(options) {
  const data = await get('/dashboard/monthly-summary', monthlySummarySchema, options)
  if ((options?.params?.year != null && data.year !== options.params.year) ||
      (options?.params?.month != null && data.month !== options.params.month)) {
    throw new ApiError('The service returned a different reporting period.')
  }
  return data
}
export const getOutstandingSummary = (options) => get('/dashboard/outstanding', outstandingSummarySchema, options)
export { getDashboardGroupActivity }
