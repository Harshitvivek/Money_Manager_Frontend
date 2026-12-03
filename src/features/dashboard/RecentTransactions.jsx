import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getRecentTransactions } from '../../api/dashboard.api.js'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import TransactionRow from '../transactions/TransactionRow.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

function RecentTransactions() {
  const query = useQuery({
    queryKey: dashboardKeys.recent(),
    queryFn: ({ signal }) => getRecentTransactions({ signal }),
    staleTime: 60_000,
    retry: 1,
  })

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
        <div><h2 className="text-lg font-semibold">Recent transactions</h2><p className="mt-1 text-sm text-muted">Your latest activity, including reversed entries.</p></div>
        <Link to="/transactions" className="shrink-0 rounded-lg text-sm font-semibold text-brand hover:text-brand-dark">View all</Link>
      </div>
      <DashboardResult query={query} label="recent transactions">
        {(items) => items.length === 0 ? <EmptyState title="No transactions yet" description="Your recent transactions will appear here." /> : (
          <ul className="divide-y divide-line">{items.map((item) => <TransactionRow key={item.id} item={item} />)}</ul>
        )}
      </DashboardResult>
    </Card>
  )
}

export default RecentTransactions
