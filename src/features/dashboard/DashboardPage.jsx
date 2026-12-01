import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { getDashboardSummary } from '../../api/dashboard.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import AccountOverview from './AccountOverview.jsx'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import MonthlyActivity from './MonthlyActivity.jsx'
import OutstandingSection from './OutstandingSection.jsx'
import RecentTransactions from './RecentTransactions.jsx'
import GroupActivitySection from './GroupActivitySection.jsx'
import { dashboardKeys } from './dashboardKeys.js'

const summaryCards = [
  { field: 'totalAvailableMoney', label: 'Available balance', tone: 'neutral' },
  { field: 'totalReceivable', label: 'Total receivable', tone: 'positive' },
  { field: 'totalPayable', label: 'Total payable', tone: 'negative' },
  { field: 'netFinancialPosition', label: 'Net financial position', tone: 'auto' },
]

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
        actions={<Button variant="secondary" disabled={fetching > 0} onClick={() => void client.invalidateQueries({ queryKey: dashboardKeys.all })}><RefreshCw size={17} aria-hidden="true" />{fetching > 0 ? 'Refreshing…' : 'Refresh'}</Button>}
      />
      <section aria-label="Financial summary">
        <DashboardResult query={summary} label="financial summary">
          {(data) => (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {summaryCards.map(({ field, label, tone }) => (
                <Card key={field} className="min-w-0 p-5">
                  <h2 className="text-sm font-medium text-muted">{label}</h2>
                  <p className="mt-3 break-all text-2xl font-semibold tracking-tight"><DashboardAmount amount={data[field]} tone={tone} /></p>
                </Card>
              ))}
            </div>
          )}
        </DashboardResult>
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <MonthlyActivity />
        <AccountOverview />
        <RecentTransactions />
        <OutstandingSection />
      </div>
      <GroupActivitySection />
    </div>
  )
}

export default DashboardPage
