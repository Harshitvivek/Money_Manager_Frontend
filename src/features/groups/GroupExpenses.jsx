import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ReceiptText, Scale } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { expenseStatusLabels, isMe, memberLabel, netDirection, partyLabel } from './groupExpenseFormat.js'
import { rememberExpenseFocus, restoreExpenseFocus } from './groupExpenseNavigation.js'
import PagedOptionSelect from './PagedOptionSelect.jsx'
import { useDebounced } from './useDebounced.js'

const linkClass = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'

function ExpenseLine({ group, expense, onOpen, openExpense }) {
  const me = group.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const author = isMe(expense.authorMembershipId, me) ? 'you' : memberLabel(expense.author)
  return <li>
    <Link to={`/groups/${group.id}/expenses/${expense.id}`} state={{ groupReturn: '?tab=expenses' }}
      onClick={(event) => { if (!openExpense?.(event, expense.id)) onOpen(expense.id) }}
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-canvas sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-ink">{expense.description}</p>
        <p className="mt-1 text-sm text-muted">
          <DateDisplay value={expense.transactionDate} /> · {business ? `Claimed by ${author}` : `Paid by ${author}`}
          {expense.groupCategory && <> · {expense.groupCategory.name}</>}
          {!business && expense.participantCount != null && <> · {expense.participantCount} participant{expense.participantCount === 1 ? '' : 's'}</>}
        </p>
        {expense.status !== 'POSTED' && <Badge variant="negative" className="mt-2">{expenseStatusLabels[expense.status]}</Badge>}
      </div>
      <div className="text-right text-sm">
        {expense.amount != null
          ? <p className="break-all font-semibold"><DashboardAmount amount={expense.amount} tone="neutral" /></p>
          : <p className="text-muted">Your part only</p>}
        {business
          ? <p className="text-muted">Business owes {isMe(expense.businessClaim?.claimantMembershipId, me) ? 'you' : 'the claimant'}</p>
          : expense.myShare != null && <p className="text-muted">Your share <DashboardAmount amount={expense.myShare} tone="neutral" /></p>}
      </div>
    </Link>
  </li>
}

const viewFilters = {
  all: { label: 'All expenses', params: () => ({}) },
  mine: { label: 'Recorded by me', params: (me) => ({ authorMembershipId: me.id }) },
  involving: { label: 'Ones I share', params: (me) => ({ participantMembershipId: me.id }), shared: true },
}
const expenseListState = new Map()

/** Expense list for active members (every expense) and former members (only their own participation). */
export function ExpensesPanel({ userId, group, canPost, restricted = false, active = true, openExpense }) {
  const me = group.myMembership
  const shared = group.type === 'SHARED_EXPENSES'
  const key = `${userId}:${group.id}`
  const saved = expenseListState.get(key)
  const [view, setView] = useState(saved?.view ?? 'all')
  const [status, setStatus] = useState(saved?.status ?? '')
  const [search, setSearch] = useState(saved?.search ?? '')
  const [filters, setFilters] = useState(saved?.filters ?? { authorMembershipId: '', fromDate: '', toDate: '' })
  const [draft, setDraft] = useState({ ...filters, view, status })
  const [filterOpen, setFilterOpen] = useState(false)
  const [page, setPage] = useState(saved?.page ?? 0)
  const restored = useRef(false)
  const term = useDebounced(search.trim(), 300)
  const params = { ...viewFilters[view].params(me), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    ...(term && { searchTerm: term }), ...(status && { status }), page }
  const query = useQuery({ ...groupExpenseQueries.list(userId, group.id, params), enabled: active })
  useEffect(() => { expenseListState.set(key, { view, status, search, filters, page }) }, [key, view, status, search, filters, page])
  useEffect(() => {
    if (!active || restored.current || !query.data) return
    restored.current = true
    const savedPosition = sessionStorage.getItem(`group-expenses-position:${key}`)
    if (savedPosition !== null) {
      sessionStorage.removeItem(`group-expenses-position:${key}`)
      const position = Number(savedPosition)
      if (Number.isFinite(position) && position >= 0) requestAnimationFrame(() => {
        window.scrollTo(0, position)
        restoreExpenseFocus(userId, group.id, 'expenses')
      })
    }
  }, [active, group.id, key, query.data, userId])
  const remember = (expenseId) => {
    sessionStorage.setItem(`group-expenses-position:${key}`, String(window.scrollY))
    rememberExpenseFocus(userId, group.id, 'expenses', expenseId)
  }
  return <Card>
    <SectionHeader title={shared ? 'Shared expenses' : 'Work expenses'}
      description={restricted ? 'Only expenses you recorded or took part in are shown.'
        : shared ? 'Whoever records an expense is its payer. Shares create debts only inside this group.'
          : 'Members record what they paid for the business. The business owes each member their claims; colleagues owe nothing.'}
      action={canPost && <Link to={`/groups/${group.id}/expenses/new`} className={linkClass}>{shared ? 'Add expense' : 'Add work expense'}</Link>} />
    <div className="flex flex-wrap items-end gap-3 border-b border-line px-5 py-4">
      <div className="min-w-0 flex-1"><Input label="Search expenses" type="search" maxLength={100} value={search}
        onChange={(event) => { setSearch(event.target.value); setPage(0) }} /></div>
      <Button variant="secondary" onClick={() => { setDraft({ ...filters, view, status }); setFilterOpen(true) }}>Filter</Button>
    </div>
    {(filters.authorMembershipId || filters.fromDate || filters.toDate || view !== 'all' || status) && <div className="flex flex-wrap gap-2 px-5 pt-4" aria-label="Active filters">
      {Object.entries({ ...filters, ...(view !== 'all' ? { view } : {}), ...(status ? { status } : {}) }).filter(([, value]) => value).map(([field, value]) =>
        <button type="button" key={field} onClick={() => { if (field === 'view') setView('all'); else if (field === 'status') setStatus('')
          else setFilters((current) => ({ ...current, [field]: '' })); setPage(0) }}
          className="min-h-11 rounded-xl border border-line px-3 text-sm">{
            ({ authorMembershipId: 'Payer', fromDate: 'From', toDate: 'To', view: 'Show', status: 'Status' })[field]
          }: {field === 'view' ? viewFilters[value].label : value} <span aria-hidden="true">×</span><span className="sr-only"> Remove filter</span></button>)}
    </div>}
    <Modal open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter expenses">
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault()
        setFilters({ authorMembershipId: draft.authorMembershipId, fromDate: draft.fromDate, toDate: draft.toDate })
        setView(draft.authorMembershipId && draft.view === 'mine' ? 'all' : draft.view)
        setStatus(draft.status)
        setPage(0)
        setFilterOpen(false)
      }}>
        {!restricted && <PagedOptionSelect label="Payer" value={draft.authorMembershipId} emptyLabel="All payers"
          onChange={(value) => setDraft((current) => ({ ...current, authorMembershipId: value }))}
          query={(options) => groupExpenseQueries.reportMembers(userId, group.id, options)}
          itemLabel={(member) => `${member.displayName ?? `@${member.username}`} · ${member.status}`} />}
        <Input label="From date" type="date" value={draft.fromDate} max={draft.toDate || undefined}
          onChange={(event) => setDraft((current) => ({ ...current, fromDate: event.target.value }))} />
        <Input label="To date" type="date" value={draft.toDate} min={draft.fromDate || undefined}
          onChange={(event) => setDraft((current) => ({ ...current, toDate: event.target.value }))} />
        {draft.fromDate && draft.toDate && draft.fromDate > draft.toDate && <p role="alert" className="text-sm text-negative">From date must be before or equal to to date.</p>}
        {!restricted && <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Show" value={draft.view} onChange={(event) => setDraft((current) => ({ ...current, view: event.target.value }))}>
        {Object.entries(viewFilters).filter(([, item]) => shared || !item.shared)
          .map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
      </Select>
      <Select label="Status" value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}>
        <option value="">Any status</option><option value="POSTED">Posted</option><option value="REVERSED">Reversed</option>
      </Select>
        </div>}
        <Button type="submit" disabled={Boolean(draft.fromDate && draft.toDate && draft.fromDate > draft.toDate)}>Apply filters</Button>
      </form>
    </Modal>
    <DashboardResult query={query} label="expenses">{(data) => data.items.length === 0
      ? <EmptyState icon={ReceiptText} title={view === 'all' && !status && !term && !Object.values(filters).some(Boolean) ? 'No expenses yet' : 'No matching expenses'}
        description={view === 'all' && !status && !term && !Object.values(filters).some(Boolean)
          ? (restricted ? 'You have no recorded participation in this group.' : 'Expenses recorded in this group will appear here.')
          : 'Try another filter.'} />
      : <>
        <ul className="divide-y divide-line">{data.items.map((expense) => <ExpenseLine key={expense.id} group={group} expense={expense} onOpen={remember} openExpense={openExpense} />)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

function SharedNet({ value }) {
  const { sign, amount } = netDirection(value)
  if (sign === 0) return <span className="text-muted">Settled up</span>
  return <span>{sign > 0 ? 'Gets back ' : 'Owes '}<DashboardAmount amount={amount} tone={sign > 0 ? 'positive' : 'negative'} /></span>
}

function BusinessNet({ value }) {
  const { sign, amount } = netDirection(value)
  if (sign === 0) return <span className="text-muted">Nothing owed</span>
  return <span>{sign > 0 ? 'Business owes ' : 'Owes the business '}<DashboardAmount amount={amount} tone={sign > 0 ? 'positive' : 'negative'} /></span>
}

function Figure({ label, amount, children }) {
  return <div><p className="text-xs text-muted">{label}</p>
    <p className="mt-1 break-all text-lg font-semibold">{children ?? <DashboardAmount amount={amount} tone="neutral" />}</p></div>
}

/** Backend balances only; nothing here is summed or estimated in the browser. */
export function BalancesPanel({ userId, group, settlementsOn = false }) {
  const me = group.myMembership
  const [page, setPage] = useState(0)
  const query = useQuery(groupExpenseQueries.balances(userId, group.id, page))
  const business = group.type === 'BUSINESS_EXPENSES'
  return <Card>
    <SectionHeader title={business ? 'Business balances' : 'Balances'}
      description={business
        ? `What the business owes each member for their claims. ${settlementsOn ? 'Record reimbursements under Reimbursements above; they count only after confirmation.' : 'Recording reimbursements is not available right now.'}`
        : `Lifetime paid and share, and what each member currently gets back or owes inside this group. ${settlementsOn ? 'Record repayments under Settle up above; they count only after confirmation.' : 'Recording repayments is not available right now.'}`} />
    <DashboardResult query={query} label="balances">{(data) => <>
      {data.visibility === 'FULL' && <div className="grid gap-4 border-b border-line px-5 py-4 sm:grid-cols-3 sm:px-6">
        <Figure label={business ? 'Total business spend' : 'Total spent'} amount={data.totalExpense} />
        <Figure label="Expenses recorded">{data.expenseCount}</Figure>
        {data.business && <Figure label="Business owes members" amount={data.business.totalLiability} />}
      </div>}
      {data.business && <p className="border-b border-line px-5 py-3 text-sm text-muted sm:px-6">
        {data.business.business.name} (the business) is the other side of every claim, so member balances are offset by
        the business and are not owed by colleagues.
        {netDirection(data.business.totalReceivable).sign !== 0 && <> Members owe the business <DashboardAmount amount={data.business.totalReceivable} tone="neutral" />.</>}
      </p>}
      {data.visibility === 'PERSONAL_SLICE' && <p className="border-b border-line px-5 py-3 text-sm text-muted sm:px-6">Only your own balance is shown.</p>}
      {data.members.items.length === 0
        ? <EmptyState icon={Scale} title="No balances yet" description="Balances appear after the first expense is recorded." />
        : <ul className="divide-y divide-line">{data.members.items.map((row) => <li key={row.membershipId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm sm:px-6">
          <div className="min-w-0">
            <p className="break-words font-medium text-ink">{isMe(row.membershipId, me) ? 'You' : memberLabel(row.member)}
              {row.status !== 'ACTIVE' && <Badge className="ml-2">{row.status === 'LEFT' ? 'Left' : 'Removed'}</Badge>}</p>
            <p className="mt-1 text-muted">{business ? 'Claimed ' : 'Paid '}<DashboardAmount amount={row.lifetimePaid} tone="neutral" />
              {row.lifetimeShare != null && <> · share <DashboardAmount amount={row.lifetimeShare} tone="neutral" /></>}</p>
          </div>
          <p className="break-all text-right font-semibold">{business ? <BusinessNet value={row.netOutstanding} /> : <SharedNet value={row.netOutstanding} />}</p>
        </li>)}</ul>}
      <PageControls data={data.members} page={page} onPageChange={setPage} />
    </>}</DashboardResult>
  </Card>
}

/** Pairwise positions of a shared group. Debts are netted only within each pair, never across members or groups. */
export function PositionsPanel({ userId, group }) {
  const me = group.myMembership
  const [outstandingOnly, setOutstandingOnly] = useState(true)
  const [page, setPage] = useState(0)
  const query = useQuery(groupExpenseQueries.positions(userId, group.id, { outstandingOnly, page }))
  return <Card>
    <SectionHeader title="Who owes whom" description="Each pair of members is netted separately, only inside this group."
      action={<div className="w-full sm:w-56"><Select aria-label="Positions to show" value={outstandingOnly ? 'open' : 'all'}
        onChange={(event) => { setOutstandingOnly(event.target.value === 'open'); setPage(0) }}>
        <option value="open">Outstanding only</option><option value="all">Include settled pairs</option>
      </Select></div>} />
    <DashboardResult query={query} label="positions">{(data) => data.items.length === 0
      ? <EmptyState icon={Scale} title="Nobody owes anything" description="Debts between members appear here after shared expenses." />
      : <>
        <ul className="divide-y divide-line">{data.items.map((position) => <li key={position.positionId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm sm:px-6">
          {position.debtor
            ? <span className="min-w-0 break-words">{partyLabel(position.debtor, me.id)} {position.debtor.membershipId === String(me.id) ? 'owe' : 'owes'} {position.creditor?.membershipId === String(me.id) ? 'you' : partyLabel(position.creditor, me.id)}</span>
            : <span className="min-w-0 break-words text-muted">{position.parties.map((party) => partyLabel(party, me.id)).join(' and ')} are settled up</span>}
          <span className="break-all font-semibold"><DashboardAmount amount={position.amount} tone="neutral" /></span>
        </li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}
