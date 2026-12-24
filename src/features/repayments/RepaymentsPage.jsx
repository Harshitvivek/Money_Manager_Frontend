import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { getOutstandingSummary } from '../../api/dashboard.api.js'
import { isZeroCurrency } from '../../utils/currency.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import Select from '../../components/common/Select.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { dashboardKeys } from '../dashboard/dashboardKeys.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import PersonalDebtsSection from '../personal/PersonalDebtsSection.jsx'
import RepaymentForm from './RepaymentForm.jsx'
import { outstandingOptions } from './repaymentQueries.js'

const initial = { type: '', personAccountId: '', status: '', dueDate: '', overdue: '' }
const views = [['', 'Overview'], ['LEND', 'Money to receive'], ['BORROW', 'Money to pay']]

function RepaymentsPage() {
  const [filters, setFilters] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [page, setPage] = useState(0)
  const [form, setForm] = useState(null)
  const operation = useTransactionOperation()
  const params = { ...filters, page, size: 12 }
  for (const key of Object.keys(params)) if (params[key] === '') delete params[key]
  const query = useQuery(outstandingOptions(params))
  const summary = useQuery({ queryKey: dashboardKeys.outstanding(), queryFn: ({ signal }) => getOutstandingSummary({ signal }), staleTime: 60_000, retry: 1 })
  const disabled = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const field = (name) => ({ value: draft[name], onChange: (event) => setDraft((old) => ({ ...old, [name]: event.target.value })) })
  return <div className="space-y-6">
    <PageHeader title="Repayments" description="Track loans and record partial or full repayments without changing the original transaction."
      actions={<><Link to="/repayments/history" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold">Repayment history</Link>
        <Button disabled={disabled} onClick={() => setForm({})}><Plus size={18} /> Add repayment</Button></>} />
    <PendingTransaction operation={operation} />
    <Card>
      <DashboardResult query={summary} label="loan totals">{(data) => <div className="grid gap-5 p-6 sm:grid-cols-2">
        <div><p className="text-sm text-muted">{data.combinedReceivable ? 'Loans to receive' : 'Money to receive'}</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.currentReceivable} tone="positive" /></p></div>
        <div><p className="text-sm text-muted">{data.combinedPayable ? 'Loans to pay' : 'Money to pay'}</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.currentPayable} tone="negative" /></p></div>
        {data.combinedReceivable && data.combinedPayable && <>
          <div><p className="text-sm text-muted">Payments on behalf to receive</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.directPersonalReceivable} tone="positive" /></p></div>
          <div><p className="text-sm text-muted">Payments on behalf to pay</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.directPersonalPayable} tone="negative" /></p></div>
          <div className="border-t border-line pt-4"><p className="text-sm text-muted">Total to receive</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.combinedReceivable} tone="positive" /></p></div>
          <div className="border-t border-line pt-4"><p className="text-sm text-muted">Total to pay</p><p className="mt-1 break-all text-xl font-semibold"><DashboardAmount amount={data.combinedPayable} tone="negative" /></p></div>
        </>}
        <p className="text-xs text-muted sm:col-span-2">Totals are calculated by the server, exclude opening balances and are not netted by person.</p>
      </div>}</DashboardResult>
    </Card>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Loan types">{views.map(([type, label]) => <Button key={type}
      variant={filters.type === type ? 'primary' : 'secondary'} aria-pressed={filters.type === type}
      onClick={() => { setFilters((old) => ({ ...old, type })); setDraft((old) => ({ ...old, type })); setPage(0) }}>{label}</Button>)}</div>
    <Card className="p-5">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => { event.preventDefault(); setFilters(draft); setPage(0) }}>
        <Input label="Person account ID" inputMode="numeric" pattern="[0-9]*" {...field('personAccountId')} />
        <Select label="Status" {...field('status')}><option value="">All statuses</option><option value="ACTIVE">Unpaid</option><option value="PARTIALLY_REPAID">Partially repaid</option><option value="FULLY_REPAID">Fully repaid</option></Select>
        <Input label="Due on" type="date" {...field('dueDate')} />
        <Select label="Overdue" {...field('overdue')}><option value="">All loans</option><option value="true">Overdue</option><option value="false">Not overdue</option></Select>
        <div className="flex items-end gap-2"><Button type="submit">Apply filters</Button><Button variant="secondary" onClick={() => { setDraft(initial); setFilters(initial); setPage(0) }}>Clear</Button></div>
      </form>
    </Card>
    <DashboardResult query={query} label="outstanding loans">{(data) => <div className="space-y-4">
      {data.page > 0 && data.page >= data.totalPages ? <Card className="space-y-3 p-6"><p>This page is no longer available.</p><Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available loans</Button></Card>
        : data.items.length === 0 ? <Card><EmptyState title="No loans found" description="Adjust the filters or record a lending or borrowing transaction." /></Card>
          : <div className="grid gap-4 lg:grid-cols-2">{data.items.map((item) => <Card key={item.originalTransactionId} className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0">
              <h2 className="break-words font-semibold">{item.personAccountName}</h2><p className="mt-1 text-sm text-muted">{item.type === 'LEND' ? 'Money to receive' : 'Money to pay'} · Person #{item.personAccountId}</p>
            </div><div className="flex gap-2"><Badge>{item.status.replaceAll('_', ' ')}</Badge>{item.overdue && <Badge variant="negative">Overdue</Badge>}</div></div>
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div><p className="text-muted">Original amount</p><DashboardAmount amount={item.originalAmount} tone="neutral" className="break-all font-semibold" /></div>
              <div><p className="text-muted">Repaid</p><DashboardAmount amount={item.totalRepaid} tone="neutral" className="break-all font-semibold" /></div>
              <div><p className="text-muted">Outstanding</p><DashboardAmount amount={item.remainingAmount} tone={item.type === 'LEND' ? 'positive' : 'negative'} className="break-all font-semibold" /></div>
            </div>
            <p className="text-sm text-muted">Date <DateDisplay value={item.transactionDate} /> · {item.dueDate ? <>Due <DateDisplay value={item.dueDate} /></> : 'No due date'}</p>
            <div className="flex flex-wrap items-center gap-3 text-sm"><Link className="font-semibold text-brand" to={`/transactions/${item.originalTransactionId}`}>Original #{item.originalTransactionId}</Link>
              <Link className="font-semibold text-brand" to={`/repayments/loan/${item.originalTransactionId}`}>Repayment history</Link>
              {item.status !== 'FULLY_REPAID' && !isZeroCurrency(item.remainingAmount) && <Button variant="secondary" disabled={disabled} onClick={() => setForm(item)}>Add repayment</Button>}</div>
          </Card>)}</div>}
      {data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(value) => setPage(value - 1)} />}
    </div>}</DashboardResult>
    <PersonalDebtsSection operation={operation} />
    <AnimatePresence>{form && <RepaymentForm key="repayment" initialLoan={form.originalTransactionId ? form : null} onClose={() => setForm(null)} onSubmit={operation.run} />}</AnimatePresence>
  </div>
}

export default RepaymentsPage
