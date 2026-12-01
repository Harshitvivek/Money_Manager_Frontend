import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ReceiptText, Scale } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { expenseStatusLabels, isMe, memberLabel, netDirection, partyLabel } from './groupExpenseFormat.js'

const linkClass = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'

function ExpenseLine({ group, expense }) {
  const me = group.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const author = isMe(expense.authorMembershipId, me) ? 'you' : memberLabel(expense.author)
  return <li>
    <Link to={`/groups/${group.id}/expenses/${expense.id}`}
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

/** Expense list for active members (every expense) and former members (only their own participation). */
export function ExpensesPanel({ userId, group, canPost, restricted = false }) {
  const me = group.myMembership
  const shared = group.type === 'SHARED_EXPENSES'
  const [view, setView] = useState('all')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const params = { ...viewFilters[view].params(me), ...(status && { status }), page }
  const query = useQuery(groupExpenseQueries.list(userId, group.id, params))
  const filter = (setter) => (event) => { setter(event.target.value); setPage(0) }
  return <Card>
    <SectionHeader title={shared ? 'Shared expenses' : 'Work expenses'}
      description={restricted ? 'Only expenses you recorded or took part in are shown.'
        : shared ? 'Whoever records an expense is its payer. Shares create debts only inside this group.'
          : 'Members record what they paid for the business. The business owes each member their claims; colleagues owe nothing.'}
      action={canPost && <Link to={`/groups/${group.id}/expenses/new`} className={linkClass}>{shared ? 'Add expense' : 'Add work expense'}</Link>} />
    {!restricted && <div className="grid gap-3 border-b border-line px-5 py-4 sm:grid-cols-2 sm:px-6">
      <Select label="Show" value={view} onChange={filter(setView)}>
        {Object.entries(viewFilters).filter(([, item]) => shared || !item.shared)
          .map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
      </Select>
      <Select label="Status" value={status} onChange={filter(setStatus)}>
        <option value="">Any status</option><option value="POSTED">Posted</option><option value="REVERSED">Reversed</option>
      </Select>
    </div>}
    <DashboardResult query={query} label="expenses">{(data) => data.items.length === 0
      ? <EmptyState icon={ReceiptText} title={view === 'all' && !status ? 'No expenses yet' : 'No matching expenses'}
        description={view === 'all' && !status
          ? (restricted ? 'You have no recorded participation in this group.' : 'Expenses recorded in this group will appear here.')
          : 'Try another filter.'} />
      : <>
        <ul className="divide-y divide-line">{data.items.map((expense) => <ExpenseLine key={expense.id} group={group} expense={expense} />)}</ul>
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
