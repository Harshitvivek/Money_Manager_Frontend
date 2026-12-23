import { getCustomAccounts } from '../../api/account.api.js'
import {
  getDashboardAccounts, getDashboardSummary, getMonthlySummary, getOutstandingSummary, getRecentTransactions,
} from '../../api/dashboard.api.js'
import { getOutstandingLoans } from '../../api/repayment.api.js'
import { dashboardKeys } from './dashboardKeys.js'

const options = (queryKey, queryFn) => ({ queryKey, queryFn, staleTime: 60_000, retry: 1 })

export const dashboardQueries = {
  summary: () => options(dashboardKeys.summary(), ({ signal }) => getDashboardSummary({ signal })),
  accounts: () => options(dashboardKeys.accounts(), ({ signal }) => getDashboardAccounts({ signal })),
  customAccounts: (page) => options(dashboardKeys.customAccounts(page), ({ signal }) => getCustomAccounts({ page, signal })),
  recent: () => options(dashboardKeys.recent(), ({ signal }) => getRecentTransactions({ signal })),
  monthly: (period) => options(dashboardKeys.monthly(period), ({ signal }) => getMonthlySummary({ signal, params: period ?? undefined })),
  outstanding: () => options(dashboardKeys.outstanding(), ({ signal }) => getOutstandingSummary({ signal })),
  loans: (status, page) => options(dashboardKeys.loans(status, page), ({ signal }) => getOutstandingLoans({ status, page, signal })),
}
