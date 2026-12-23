import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import AccountOverview from './AccountOverview.jsx'
import DashboardResult from './DashboardResult.jsx'
import FinancialSummary from './FinancialSummary.jsx'
import MonthlyActivity from './MonthlyActivity.jsx'
import OutstandingSection from './OutstandingSection.jsx'
import RecentTransactions from './RecentTransactions.jsx'
import GroupActivitySection from './GroupActivitySection.jsx'
import { dashboardQueries } from './dashboardQueries.js'

function DashboardPage({ onReady }) {
  const summary = useQuery(dashboardQueries.summary())

  useEffect(() => { onReady(true) }, [onReady])

  return (
    <>
      <section aria-label="Financial summary">
        <DashboardResult query={summary} label="financial summary">
          {(data) => <FinancialSummary data={data} />}
        </DashboardResult>
        <p className="mt-2 text-xs text-muted">Personal account balances, including archived accounts; group balances are separate.</p>
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <RecentTransactions />
        <MonthlyActivity />
        <AccountOverview />
        <OutstandingSection />
      </div>
      <GroupActivitySection />
    </>
  )
}

export default DashboardPage
