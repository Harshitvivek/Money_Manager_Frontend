import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, ReceiptText } from 'lucide-react'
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
import PendingTransaction from './PendingTransaction.jsx'
import TransactionForm from './TransactionForm.jsx'
import { recentTransactionOptions, transactionListOptions } from './transactionQueries.js'
import useTransactionOperation from './useTransactionOperation.js'
import { transactionRowInfo } from './transactionTypes.js'
import PersonalOperationForm from '../personal/PersonalOperationForm.jsx'
import { useCapabilities } from '../personal/personalQueries.js'

const empty = { type: '', accountId: '', categoryId: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', search: '', sortBy: 'transactionDate', sortDirection: 'desc' }
const label = (type) => type.replaceAll('_', ' ').toLowerCase()
const typeOptions = [['EXPENSE'], ['INCOME'], ['LEND'], ['BORROW'], ['TRANSFER'], ['REPAYMENT_RECEIVED'], ['REPAYMENT_MADE'], ['ON_BEHALF', 'payment on behalf'], ['DEBT_PAYMENT', 'debt settlement'], ['GROUP_EXPENSE', 'group expense projection'], ['GROUP_SETTLEMENT', 'group settlement projection']]
const rowLabel = (item) => ['ON_BEHALF', 'DEBT_PAYMENT', 'GROUP_EXPENSE', 'GROUP_SETTLEMENT'].includes(item.type) ? transactionRowInfo(item).label.toLowerCase() : label(item.type)

function TransactionsPage() {
  const [draft, setDraft] = useState(empty)
  const [filters, setFilters] = useState(empty)
  const [page, setPage] = useState(0)
  const [recent, setRecent] = useState(false)
  const [creating, setCreating] = useState(false)
  const [onBehalf, setOnBehalf] = useState(null)
  const navigate = useNavigate()
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const params = { ...filters, page, size: 12 }
  for (const key of Object.keys(params)) if (params[key] === '') delete params[key]
  const list = useQuery({ ...transactionListOptions(params), enabled: !recent })
  const recentQuery = useQuery({ ...recentTransactionOptions(), enabled: recent })
  const query = recent ? recentQuery : list
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const field = (name) => ({ value: draft[name], onChange: (event) => setDraft((old) => ({ ...old, [name]: event.target.value })) })
  return <div className="space-y-6">
    <PageHeader title="Transactions" description="Review activity, make corrections, and reverse transactions without deleting history."
      actions={<>{capabilities.data?.personalExpenseOperations && <>
        <Button variant="secondary" disabled={blocked} onClick={() => setOnBehalf('OTHER_PAID_FOR_ME')}><ReceiptText size={18} /> Someone paid for me</Button>
        <Button variant="secondary" disabled={blocked} onClick={() => setOnBehalf('I_PAID_FOR_OTHERS')}><ReceiptText size={18} /> I paid for someone</Button></>}
        <Button disabled={blocked} onClick={() => setCreating(true)}><Plus size={18} /> New transaction</Button></>} />
    <PendingTransaction operation={operation} />
    <div className="flex flex-wrap gap-2"><Button variant={!recent ? 'primary' : 'secondary'} aria-pressed={!recent} onClick={() => setRecent(false)}>All transactions</Button>
      <Button variant={recent ? 'primary' : 'secondary'} aria-pressed={recent} onClick={() => setRecent(true)}>Recent transactions</Button></div>
    {!recent && <Card className="p-5">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => { event.preventDefault(); setFilters({ ...draft, search: draft.search.trim() }); setPage(0) }}>
        <Select label="Type" {...field('type')}><option value="">All types</option>{typeOptions.map(([type, text]) => <option key={type} value={type}>{text || label(type)}</option>)}</Select>
        <Input label="Account ID" inputMode="numeric" pattern="[0-9]*" {...field('accountId')} />
        <Input label="Category ID" inputMode="numeric" pattern="[0-9]*" {...field('categoryId')} />
        <Input label="Search descriptions or notes" maxLength={200} {...field('search')} />
        <Input label="From date" type="date" {...field('fromDate')} />
        <Input label="To date" type="date" {...field('toDate')} />
        <Input label="Minimum amount" inputMode="decimal" {...field('minAmount')} />
        <Input label="Maximum amount" inputMode="decimal" {...field('maxAmount')} />
        <Select label="Sort by" value={`${draft.sortBy}:${draft.sortDirection}`} onChange={(event) => {
          const [sortBy, sortDirection] = event.target.value.split(':'); setDraft((old) => ({ ...old, sortBy, sortDirection }))
        }}><option value="transactionDate:desc">Newest first</option><option value="transactionDate:asc">Oldest first</option><option value="amount:desc">Amount high to low</option><option value="amount:asc">Amount low to high</option></Select>
        <div className="flex items-end gap-2"><Button type="submit">Apply filters</Button><Button variant="secondary" onClick={() => { setDraft(empty); setFilters(empty); setPage(0) }}>Clear</Button></div>
      </form>
    </Card>}
    <DashboardResult query={query} label="transactions">{(data) => <div className="space-y-4">
      {data.page > 0 && data.page >= data.totalPages ? <Card className="space-y-3 p-6"><p>This page is no longer available.</p><Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available transactions</Button></Card>
        : data.items.length === 0 ? <Card><EmptyState title="No transactions found" description="Adjust the filters or add a transaction." /></Card> :
          <Card className="divide-y divide-line">{data.items.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0"><Link className="break-words font-semibold hover:text-brand" to={`/transactions/${item.id}`}>{item.description || `${rowLabel(item)} #${item.id}`}</Link>
              <p className="mt-1 text-sm text-muted capitalize">{rowLabel(item)} · <DateDisplay value={item.transactionDate} /></p></div>
            <div className="flex flex-wrap items-center gap-3"><Badge>{item.status === 'REVERSED' ? 'Reversed' : 'Posted'}</Badge>
              <DashboardAmount amount={item.amount} tone={item.type === 'INCOME' ? 'positive' : item.type === 'EXPENSE' ? 'negative' : 'neutral'} className="break-all font-semibold" /></div>
          </div>)}</Card>}
      {!recent && data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(value) => setPage(value - 1)} />}
    </div>}</DashboardResult>
    {creating && <TransactionForm onClose={() => setCreating(false)} onSubmit={operation.run} />}
    {onBehalf && <PersonalOperationForm initialMode={onBehalf} onSubmit={operation.run} onClose={(result) => { setOnBehalf(null); if (result?.operationId) navigate(`/personal-operations/${result.operationId}`) }} />}
  </div>
}

export default TransactionsPage
