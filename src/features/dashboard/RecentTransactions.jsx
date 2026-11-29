import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getRecentTransactions } from '../../api/dashboard.api.js'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

const types = {
  INCOME: { label: 'Income', tone: 'positive' },
  EXPENSE: { label: 'Expense', tone: 'negative' },
  LEND: { label: 'Lent', tone: 'negative' },
  BORROW: { label: 'Borrowed', tone: 'positive' },
  TRANSFER: { label: 'Transfer', tone: 'neutral' },
  REPAYMENT_RECEIVED: { label: 'Repayment received', tone: 'positive' },
  REPAYMENT_MADE: { label: 'Repayment made', tone: 'negative' },
}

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
          <ul className="divide-y divide-line px-6">
            {items.map((item) => {
              const info = types[item.type] || { label: item.type.replaceAll('_', ' '), tone: 'neutral' }
              const account = item.type === 'TRANSFER' && item.sourceAccountName && item.destinationAccountName
                ? `${item.sourceAccountName} → ${item.destinationAccountName}`
                : [item.accountName, item.personName].filter(Boolean).join(' · ')
              return (
                <li key={item.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><p className="break-words text-sm font-semibold">{info.label}</p>{item.status === 'REVERSED' && <Badge>Reversed</Badge>}</div>
                    {item.description && <p className="mt-1 break-words text-sm text-muted">{item.description}</p>}
                    <p className="mt-1 break-words text-xs text-muted"><DateDisplay value={item.transactionDate} locale="en-IN" />{account && ` · ${account}`}</p>
                  </div>
                  <p className="max-w-[45%] break-all text-right text-sm font-semibold"><DashboardAmount amount={item.amount} tone={item.status === 'REVERSED' ? 'neutral' : info.tone} /></p>
                </li>
              )
            })}
          </ul>
        )}
      </DashboardResult>
    </Card>
  )
}

export default RecentTransactions
