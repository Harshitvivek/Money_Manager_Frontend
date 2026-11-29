import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { repaymentListOptions } from './repaymentQueries.js'

function RepaymentHistory({ originalId }) {
  const [page, setPage] = useState(0)
  const query = useQuery(repaymentListOptions(page, originalId))
  return <DashboardResult query={query} label="repayment history">{(data) => <div className="space-y-4">
    {data.page > 0 && data.page >= data.totalPages ? <Card className="space-y-3 p-6"><p>This page is no longer available.</p>
      <Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available repayments</Button></Card>
      : data.items.length === 0 ? <Card><EmptyState title="No repayments found" description="Repayments will appear here when recorded." /></Card>
        : <Card className="divide-y divide-line">{data.items.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0"><Link to={`/repayments/${item.id}`} className="font-semibold hover:text-brand">Repayment #{item.id}</Link>
            <p className="mt-1 text-sm text-muted">Loan #{item.originalTransactionId} · <DateDisplay value={item.transactionDate} /></p></div>
          <div className="flex flex-wrap items-center gap-3"><Badge>{item.type === 'REPAYMENT_RECEIVED' ? 'Received' : 'Paid'}</Badge>
            <DashboardAmount amount={item.amount} tone="neutral" className="break-all font-semibold" /></div>
        </div>)}</Card>}
    {data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(value) => setPage(value - 1)} />}
  </div>}</DashboardResult>
}

export default RepaymentHistory
