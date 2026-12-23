import { useQueries } from '@tanstack/react-query'
import { dashboardQueries } from './dashboardQueries.js'

function DashboardPrefetch() {
  useQueries({ queries: [
    dashboardQueries.summary(), dashboardQueries.accounts(), dashboardQueries.customAccounts(0),
    dashboardQueries.recent(), dashboardQueries.monthly(null), dashboardQueries.outstanding(),
    dashboardQueries.loans('ACTIVE', 0), dashboardQueries.loans('PARTIALLY_REPAID', 0),
  ] })
  return null
}

export default DashboardPrefetch
