import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getDashboardSummary } from '../../api/dashboard.api.js'
import Button from '../../components/common/Button.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import AccountOverview from './AccountOverview.jsx'
import DashboardResult from './DashboardResult.jsx'
import FinancialSummary from './FinancialSummary.jsx'
import MonthlyActivity from './MonthlyActivity.jsx'
import OutstandingSection from './OutstandingSection.jsx'
import RecentTransactions from './RecentTransactions.jsx'
import GroupActivitySection from './GroupActivitySection.jsx'
import { dashboardKeys } from './dashboardKeys.js'

function DashboardPage() {
  const client = useQueryClient()
  const fetching = useIsFetching({ queryKey: dashboardKeys.all })
  const summary = useQuery({
    queryKey: dashboardKeys.summary(),
    queryFn: ({ signal }) => getDashboardSummary({ signal }),
    staleTime: 60_000,
    retry: 1,
  })

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Your overview"
        title="A clearer view of your money"
        description="A snapshot of your accounts, activity, and outstanding loans."
        actions={<><Link to="/transactions" state={{ addTransaction: true }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus size={18} aria-hidden="true" />Add transaction</Link>
          <Button variant="secondary" disabled={fetching > 0} onClick={() => void client.invalidateQueries({ queryKey: dashboardKeys.all })}><RefreshCw size={17} aria-hidden="true" />{fetching > 0 ? 'Refreshing…' : 'Refresh'}</Button></>}
      />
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
    </div>
  )
}

export default DashboardPage
