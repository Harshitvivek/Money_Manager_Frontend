import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getOutstandingSummary } from '../../api/dashboard.api.js'
import { getOutstandingLoans } from '../../api/repayment.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import DashboardAmount from './DashboardAmount.jsx'
import DashboardResult from './DashboardResult.jsx'
import { dashboardKeys } from './dashboardKeys.js'

function LoanList({ status, title }) {
  const [page, setPage] = useState(0)
  const query = useQuery({
    queryKey: dashboardKeys.loans(status, page),
    queryFn: ({ signal }) => getOutstandingLoans({ status, page, signal }),
    staleTime: 60_000,
    retry: 1,
  })

  return (
    <section className="border-t border-line">
      <h3 className="px-6 pt-5 text-sm font-semibold">{title}</h3>
      <DashboardResult query={query} label={title.toLowerCase()}>
        {(data) => (
          <div className="px-6 pb-6">
            {data.page > 0 && data.page >= data.totalPages ? (
              <div className="mt-3 space-y-3"><p className="text-sm text-muted">This page is no longer available.</p><Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available loans</Button></div>
            ) : data.items.length === 0 ? <p className="mt-3 text-sm text-muted">No loans in this group.</p> : (
              <ul className="mt-2 divide-y divide-line">
                {data.items.map((loan) => (
                  <li key={loan.originalTransactionId} className="flex items-start justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{loan.personAccountName}</p>
                      <p className="mt-1 text-xs text-muted">{loan.type === 'LEND' ? 'Lent' : 'Borrowed'} · {loan.dueDate ? <>Due <DateDisplay value={loan.dueDate} locale="en-IN" /></> : 'No due date'}</p>
                      {loan.overdue && <span className="mt-2 inline-block"><Badge variant="negative">Overdue</Badge></span>}
                    </div>
                    <div className="max-w-[45%] text-right"><p className="break-all text-sm font-semibold"><DashboardAmount amount={loan.remainingAmount} tone={loan.type === 'LEND' ? 'positive' : 'negative'} /></p><p className="mt-1 text-xs text-muted">Remaining</p></div>
                  </li>
                ))}
              </ul>
            )}
            {data.totalPages > 1 && <div className="mt-4"><Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(next) => setPage(next - 1)} /></div>}
          </div>
        )}
      </DashboardResult>
    </section>
  )
}

function OutstandingSection() {
  const query = useQuery({
    queryKey: dashboardKeys.outstanding(),
    queryFn: ({ signal }) => getOutstandingSummary({ signal }),
    staleTime: 60_000,
    retry: 1,
  })

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
        <div><h2 className="text-lg font-semibold">Outstanding loans</h2><p className="mt-1 text-sm text-muted">Unpaid lending and borrowing balances.</p></div>
        <Link to="/repayments" className="shrink-0 rounded-lg text-sm font-semibold text-brand hover:text-brand-dark">Repayments</Link>
      </div>
      <DashboardResult query={query} label="outstanding totals">
        {(data) => (
          <div className="p-6">
            <div className="grid grid-cols-2 gap-4">
              <div><p className="text-sm text-muted">Loan receivable</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.currentReceivable} tone="positive" /></p></div>
              <div><p className="text-sm text-muted">Loan payable</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.currentPayable} tone="negative" /></p></div>
              {data.combinedReceivable && data.combinedPayable && <>
                <div><p className="text-sm text-muted">Paid on behalf, to receive</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.directPersonalReceivable} tone="positive" /></p></div>
                <div><p className="text-sm text-muted">Paid on behalf, to pay</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.directPersonalPayable} tone="negative" /></p></div>
                <div className="border-t border-line pt-3"><p className="text-sm text-muted">Total receivable</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.combinedReceivable} tone="positive" /></p></div>
                <div className="border-t border-line pt-3"><p className="text-sm text-muted">Total payable</p><p className="mt-1 break-all text-lg font-semibold"><DashboardAmount amount={data.combinedPayable} tone="negative" /></p></div>
              </>}
            </div>
            <p className="mt-4 text-xs leading-5 text-muted">Loan totals are not netted by person and exclude opening balances, so they may differ from the financial summary.</p>
          </div>
        )}
      </DashboardResult>
      <LoanList status="ACTIVE" title="Unpaid loans" />
      <LoanList status="PARTIALLY_REPAID" title="Partially repaid loans" />
    </Card>
  )
}

export default OutstandingSection
