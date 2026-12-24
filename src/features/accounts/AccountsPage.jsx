import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { listAccounts } from '../../api/account.api.js'
import { getDashboardAccounts, getDashboardSummary } from '../../api/dashboard.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Pagination from '../../components/common/Pagination.jsx'
import Select from '../../components/common/Select.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import FinancialSummary from '../dashboard/FinancialSummary.jsx'
import { dashboardKeys } from '../dashboard/dashboardKeys.js'
import AccountBalance from './AccountBalance.jsx'
import AccountForm from './AccountForm.jsx'
import { accountKeys } from './accountKeys.js'

const groups = [['', 'Overview'], ['MONEY', 'Money accounts'], ['PERSON', 'Person accounts'], ['CUSTOM', 'Custom accounts']]
const initial = { accountGroup: '', accountType: '', status: '', search: '', sortBy: 'createdAt', sortDirection: 'desc', page: 0 }

function AccountsPage() {
  const [filters, setFilters] = useState(initial)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const params = { ...filters, size: 12 }
  for (const key of ['accountGroup', 'accountType', 'status', 'search']) if (!params[key]) delete params[key]
  const accounts = useQuery({ queryKey: accountKeys.list(params), queryFn: ({ signal }) => listAccounts({ params, signal }), staleTime: 30_000, retry: 1 })
  const summary = useQuery({ queryKey: dashboardKeys.summary(), queryFn: ({ signal }) => getDashboardSummary({ signal }), staleTime: 60_000, retry: 1 })
  const balances = useQuery({
    queryKey: dashboardKeys.accounts(), queryFn: ({ signal }) => getDashboardAccounts({ signal }),
    enabled: filters.accountGroup !== 'CUSTOM', staleTime: 60_000, retry: 1,
  })
  const balanceMap = new Map([...(balances.data?.moneyAccounts || []), ...(balances.data?.personAccounts || [])].map((item) => [item.id, item.balance]))
  const change = (values) => setFilters((current) => ({ ...current, ...values, page: 0 }))

  return <div className="space-y-6">
    <PageHeader title="Accounts" description="Manage money, people and tracking accounts. Archived accounts remain in your history."
      actions={<Button onClick={() => setCreating(true)}><Plus size={18} /> Create account</Button>} />
    <section aria-label="Personal account summary">
      <DashboardResult query={summary} label="account summary">{(data) => <FinancialSummary data={data} />}</DashboardResult>
      <p className="mt-2 text-xs text-muted">Includes archived personal accounts; group balances and tracking-only accounts are separate.</p>
    </section>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Account groups">
      {groups.map(([group, label]) => <Button key={group} variant={filters.accountGroup === group ? 'primary' : 'secondary'} aria-pressed={filters.accountGroup === group}
        onClick={() => change({ accountGroup: group, accountType: '' })}>{label}</Button>)}
    </div>
    <Card className="p-5">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => { event.preventDefault(); change({ search: search.trim() }) }}>
        <Input label="Search by name" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
        <Select label="Type" value={filters.accountType} disabled={filters.accountGroup === 'PERSON' || filters.accountGroup === 'CUSTOM'} onChange={(event) => change({ accountType: event.target.value })}>
          <option value="">All types</option><option value="CASH">Cash</option><option value="BANK">Bank</option><option value="WALLET">Wallet</option><option value="OTHER">Other</option>
        </Select>
        <Select label="Status" value={filters.status} onChange={(event) => change({ status: event.target.value })}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option>
        </Select>
        <Select label="Sort by" value={`${filters.sortBy}:${filters.sortDirection}`} onChange={(event) => {
          const [sortBy, sortDirection] = event.target.value.split(':'); change({ sortBy, sortDirection })
        }}>
          <option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option>
          <option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option>
        </Select>
        <div className="flex items-end"><Button type="submit" variant="secondary" className="w-full">Search</Button></div>
      </form>
    </Card>
    <DashboardResult query={accounts} label="accounts">{(data) => <div className="space-y-4">
      {filters.accountGroup !== 'CUSTOM' && balances.isError && <div role="alert" className="rounded-xl bg-negative-soft p-4 text-sm text-negative">Could not load current balances. <button className="font-semibold underline" onClick={() => void balances.refetch()}>Retry</button></div>}
      {data.page > 0 && data.page >= data.totalPages ? <Card className="p-6"><p className="text-sm text-muted">This page is no longer available.</p><Button variant="secondary" onClick={() => setFilters((current) => ({ ...current, page: Math.max(0, data.totalPages - 1) }))}>Go to available accounts</Button></Card>
        : data.items.length === 0 ? <Card><EmptyState title="No accounts found" description="Create an account or adjust your filters." /></Card>
          : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.items.map((account) => <Card key={account.id} className="p-5">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link to={`/accounts/${account.id}`} className="break-words font-semibold text-ink hover:text-brand">{account.name}</Link>
              <p className="mt-1 text-sm text-muted">{account.accountGroup === 'MONEY' ? `Money · ${account.accountType}` : account.accountGroup === 'PERSON' ? 'Person' : 'Custom'}</p></div>
              <Badge>{account.status === 'ACTIVE' ? 'Active' : 'Archived'}</Badge></div>
            <div className="mt-5"><AccountBalance group={account.accountGroup} amount={balanceMap.get(account.id)} /></div>
            <Link to={`/accounts/${account.id}`} className="mt-5 inline-block rounded-lg text-sm font-semibold text-brand hover:text-brand-dark">View details</Link>
          </Card>)}</div>}
      {data.totalPages > 1 && data.page < data.totalPages && <Pagination page={data.page + 1} pageCount={data.totalPages} onPageChange={(page) => setFilters((current) => ({ ...current, page: page - 1 }))} />}
    </div>}</DashboardResult>
    <AnimatePresence>{creating && <AccountForm key="create" group={filters.accountGroup || 'MONEY'} onClose={() => setCreating(false)} />}</AnimatePresence>
  </div>
}

export default AccountsPage
