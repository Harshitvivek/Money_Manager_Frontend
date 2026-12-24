import { useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { Plus, ReceiptText } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import Select from '../../components/common/Select.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import PendingTransaction from './PendingTransaction.jsx'
import TransactionForm from './TransactionForm.jsx'
import TransactionRow from './TransactionRow.jsx'
import { recentTransactionOptions, transactionListOptions } from './transactionQueries.js'
import useTransactionOperation from './useTransactionOperation.js'
import PersonalOperationForm from '../personal/PersonalOperationForm.jsx'
import { useCapabilities } from '../personal/personalQueries.js'

const empty = { type: '', accountId: '', categoryId: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', search: '', sortBy: 'transactionDate', sortDirection: 'desc' }
const label = (type) => type.replaceAll('_', ' ').toLowerCase()
const typeOptions = [['EXPENSE'], ['INCOME'], ['LEND'], ['BORROW'], ['TRANSFER'], ['REPAYMENT_RECEIVED'], ['REPAYMENT_MADE'], ['ON_BEHALF', 'payment on behalf'], ['DEBT_PAYMENT', 'debt settlement'], ['GROUP_EXPENSE', 'group expense projection'], ['GROUP_SETTLEMENT', 'group settlement projection']]

function TransactionsPage() {
  const [draft, setDraft] = useState(empty)
  const [filters, setFilters] = useState(empty)
  const [page, setPage] = useState(0)
  const [recent, setRecent] = useState(false)
  const location = useLocation()
  const [onBehalf, setOnBehalf] = useState(null)
  const navigate = useNavigate()
  useEffect(() => {
    if (location.state?.addTransaction) navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [location.pathname, location.search, location.state, navigate])
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const [creating, setCreating] = useState(() => location.state?.addTransaction === true && !blocked)
  const params = { ...filters, page, size: 12 }
  for (const key of Object.keys(params)) if (params[key] === '') delete params[key]
  const list = useQuery({ ...transactionListOptions(params), enabled: !recent })
  const recentQuery = useQuery({ ...recentTransactionOptions(), enabled: recent })
  const query = recent ? recentQuery : list
  const field = (name) => ({ value: draft[name], onChange: (event) => setDraft((old) => ({ ...old, [name]: event.target.value })) })
  const filtered = Object.keys(empty).some((key) => filters[key] !== empty[key])
  return <div className="space-y-6">
    <PageHeader title="Personal activity" description="Review activity, make corrections, and reverse transactions without deleting history."
      actions={<><Button disabled={blocked} onClick={() => setCreating(true)}><Plus size={18} /> Add transaction</Button>
        {capabilities.data?.personalExpenseOperations && <>
        <Button variant="secondary" disabled={blocked} onClick={() => setOnBehalf('OTHER_PAID_FOR_ME')}><ReceiptText size={18} /> Someone paid for me</Button>
        <Button variant="secondary" disabled={blocked} onClick={() => setOnBehalf('I_PAID_FOR_OTHERS')}><ReceiptText size={18} /> I paid for someone</Button></>}</>} />
    <PendingTransaction operation={operation} />
    <div className="flex flex-wrap gap-2"><Button variant={!recent ? 'primary' : 'secondary'} aria-pressed={!recent} onClick={() => setRecent(false)}>All transactions</Button>
      <Button variant={recent ? 'primary' : 'secondary'} aria-pressed={recent} onClick={() => setRecent(true)}>Recent transactions</Button></div>
    {!recent && <Card className="p-5">
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); setFilters({ ...draft, search: draft.search.trim() }); setPage(0) }}>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <Input label="Search descriptions or notes" maxLength={200} {...field('search')} />
          <Button type="submit">Search</Button>
        </div>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand">More filters{filtered ? ' · Active' : ''}</summary>
          <div className="grid gap-4 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Type" {...field('type')}><option value="">All types</option>{typeOptions.map(([type, text]) => <option key={type} value={type}>{text || label(type)}</option>)}</Select>
        <Input label="Account ID" inputMode="numeric" pattern="[0-9]*" {...field('accountId')} />
        <Input label="Category ID" inputMode="numeric" pattern="[0-9]*" {...field('categoryId')} />
        <Input label="From date" type="date" {...field('fromDate')} />
        <Input label="To date" type="date" {...field('toDate')} />
        <Input label="Minimum amount" inputMode="decimal" {...field('minAmount')} />
        <Input label="Maximum amount" inputMode="decimal" {...field('maxAmount')} />
        <Select label="Sort by" value={`${draft.sortBy}:${draft.sortDirection}`} onChange={(event) => {
          const [sortBy, sortDirection] = event.target.value.split(':'); setDraft((old) => ({ ...old, sortBy, sortDirection }))
        }}><option value="transactionDate:desc">Newest first</option><option value="transactionDate:asc">Oldest first</option><option value="amount:desc">Amount high to low</option><option value="amount:asc">Amount low to high</option></Select>
        <div className="flex items-end gap-2"><Button type="submit">Apply filters</Button><Button variant="secondary" onClick={() => { setDraft(empty); setFilters(empty); setPage(0) }}>Clear</Button></div>
          </div>
        </details>
      </form>
    </Card>}
    <DashboardResult query={query} label="transactions">{(data) => <div className="space-y-4">
      {data.page > 0 && data.page >= data.totalPages ? <Card className="space-y-3 p-6"><p>This page is no longer available.</p><Button variant="secondary" onClick={() => setPage(Math.max(0, data.totalPages - 1))}>Go to available transactions</Button></Card>
        : data.items.length === 0 ? <Card><EmptyState title="No transactions found" description="Adjust the filters or add a transaction." /></Card> :
          <Card><ul className="divide-y divide-line">{data.items.map((item) => <TransactionRow key={item.id} item={item} />)}</ul></Card>}
      {!recent && data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(value) => setPage(value - 1)} />}
    </div>}</DashboardResult>
    <AnimatePresence>
    {creating && <TransactionForm key="transaction" onClose={() => setCreating(false)} onSubmit={operation.run} />}
    {onBehalf && <PersonalOperationForm key="on-behalf" initialMode={onBehalf} onSubmit={operation.run} onClose={(result) => {
      setOnBehalf(null)
      if (result?.operationId) navigate(`/personal-operations/${result.operationId}`, { state: { financialWriteCompleted: true } })
    }} />}
    </AnimatePresence>
  </div>
}

export default TransactionsPage
