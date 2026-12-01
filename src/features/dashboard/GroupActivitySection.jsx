import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { UsersRound } from 'lucide-react'
import { getDashboardGroupActivity } from '../../api/dashboard.api.js'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import { groupReportsEnabled } from '../groups/groupReportQueries.js'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

function GroupActivitySection() {
  const [page, setPage] = useState(0)
  const userId = useAuthStore((state) => state.user?.id)
  const capabilities = useQuery(capabilitiesOptions())
  const enabled = groupReportsEnabled(capabilities.data)
  const activity = useQuery({
    queryKey: dashboardKeys.groupActivity(page),
    queryFn: ({ signal }) => getDashboardGroupActivity({ page, size: 10, signal }),
    enabled: Boolean(userId) && enabled,
    staleTime: 60_000,
    retry: 1,
  })
  if (!enabled) return null
  return <Card className="overflow-hidden">
    <div className="border-b border-line px-6 py-5">
      <h2 className="text-lg font-semibold">Group-only activity</h2>
      <p className="mt-1 text-sm text-muted">Separate from personal income, expenses and net financial position. Group-only records do not move a personal account.</p>
    </div>
    <DashboardResult query={activity} label="group activity">{(data) => data.activity.items.length === 0
      ? <div className="p-5"><EmptyState icon={UsersRound} title="No group expense activity"
        description="Expenses recorded in groups you belong to will appear here." /></div>
      : <>
        <ul className="divide-y divide-line">{data.activity.items.map((item) => <li key={`${item.groupId}-${item.id}`}>
          <Link to={`/groups/${item.groupId}/expenses/${item.id}`}
            className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 hover:bg-canvas sm:px-6">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium text-ink">{item.description}</span>
              <span className="mt-1 block text-sm text-muted">{item.groupName} · {item.transactionDate} · {item.groupType === 'BUSINESS_EXPENSES' ? 'Business claim' : 'Shared expense'}</span>
              {item.visibility === 'PERSONAL_SLICE' && <span className="mt-1 block text-xs text-muted">Your entitled history only.</span>}
              {item.status === 'REVERSED' && <Badge variant="negative" className="mt-2">Reversed</Badge>}
            </span>
            <span className="shrink-0 text-right">
              {item.amount == null ? <span className="text-sm text-muted">Your part only</span>
                : <span className="block font-semibold"><DashboardAmount amount={item.amount} tone="neutral" /></span>}
              <span className="mt-1 block text-xs text-muted">Recorded <DateDisplay value={item.recordedAt}
                options={{ year: 'numeric', month: 'short', day: 'numeric' }} /></span>
            </span>
          </Link>
        </li>)}</ul>
        {data.activity.totalPages > 1 && <div className="border-t border-line px-5 py-4 sm:px-6">
          <Pagination page={data.activity.page + 1} pageCount={data.activity.totalPages} onPageChange={(next) => setPage(next - 1)} />
        </div>}
      </>}
    </DashboardResult>
  </Card>
}

export default GroupActivitySection
