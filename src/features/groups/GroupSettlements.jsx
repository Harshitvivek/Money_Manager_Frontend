import { useEffect, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { HandCoins, Inbox, Scale } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { owesPhrase, partyLabel } from './groupExpenseFormat.js'
import { groupSettlementQueries } from './groupSettlementQueries.js'
import {
  causeText, employeeOf, kindLabel, paymentPhrase, proposalBasis, responseOptions, stateLabels, stateVariants, waitingText,
} from './groupSettlementRules.js'

export const linkClass = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'
export const secondaryLinkClass = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas'
const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />

export function StateBadge({ state }) {
  return <Badge variant={stateVariants[state]}>{stateLabels[state]}</Badge>
}

/** States the outside-the-app nature of every settlement record. */
export function OutsidePaymentNotice({ business }) {
  return <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
    This records a payment that was already made outside the app (cash, UPI or a bank transfer). The app does not send
    or receive money and no personal account changes. Balances change only after the other side confirms.
    {business && ' For the business, an owner or admin other than the employee confirms; nobody can confirm their own reimbursement.'}
  </p>
}

export function NotFound({ description = 'This group does not exist or you cannot see it.' }) {
  return <Card><EmptyState icon={HandCoins} title="Not available" description={description}
    action={<Link to="/groups" className="font-semibold text-brand hover:text-brand-dark">Back to groups</Link>} /></Card>
}

/** Explains business reimbursement roles, including how to get a second representative. */
export function BusinessRoles({ group }) {
  const me = group.myMembership
  return <div className="space-y-2 rounded-xl border border-line p-3 text-sm text-ink">
    <p><strong>Reimbursements are owed by the business ({group.name}), not by other members.</strong> An owner or admin acts
      for the business. If you are the employee, someone else must confirm: you can never confirm your own reimbursement.</p>
    <p className="text-muted">{me.role === 'OWNER'
      ? 'If you are the only owner or admin and you have a claim, appoint another admin from the group page (Members → Make admin) so someone can confirm it.'
      : 'If nobody else can act for the business, ask the owner to appoint another admin (Members → Make admin).'}</p>
  </div>
}

export function SettlementLine({ group, item, onOpen, groupReturn }) {
  const me = group.myMembership
  const options = responseOptions(item, item.positionKind, me)
  return <li>
    <Link to={`/groups/${group.id}/settlements/${item.id}`} onClick={onOpen} state={groupReturn ? { groupReturn } : undefined}
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-canvas sm:px-6">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-ink">{paymentPhrase(item, me)}</p>
        <p className="mt-1 text-sm text-muted">{kindLabel(item.positionKind, item.direction)} · paid <DateDisplay value={item.transactionDate} />
          {item.description && <> · {item.description}</>}</p>
        <div className="mt-2 flex flex-wrap gap-2"><StateBadge state={item.state} />
          {item.state === 'PENDING' && <Badge variant={options.canRespond ? 'negative' : 'neutral'}>{waitingText(options)}</Badge>}
          {item.state === 'CONFIRMED' && item.compensationHead && Number(item.compensationHead.revision) > 0 && <Badge>Corrected later</Badge>}</div>
        {item.state === 'INVALIDATED' && item.invalidationCause && <p className="mt-2 text-sm text-muted">{causeText[item.invalidationCause]}</p>}
      </div>
      <p className="break-all text-right font-semibold">{amountOf(item.amount)}</p>
    </Link>
  </li>
}

/** Group-page summary: the counterpart's queue and a way into the settlement screens. Nothing here is shown as paid. */
export function SettlementsPanel({ userId, group, enabled, active = true }) {
  const me = group.myMembership
  const business = group.type === 'BUSINESS_EXPENSES'
  const query = useQuery(groupSettlementQueries.list(userId, group.id, { state: 'PENDING', page: 0 }))
  const restored = useRef(false)
  const key = `group-balances-position:${userId}:${group.id}`
  useEffect(() => {
    if (!active || restored.current || !query.data) return
    restored.current = true
    const saved = sessionStorage.getItem(key)
    if (saved !== null) {
      sessionStorage.removeItem(key)
      const position = Number(saved)
      if (Number.isFinite(position) && position >= 0) requestAnimationFrame(() => window.scrollTo(0, position))
    }
  }, [active, key, query.data])
  const remember = () => sessionStorage.setItem(key, String(window.scrollY))
  return <Card>
    <SectionHeader title={business ? 'Reimbursements' : 'Settle up'}
      description={business
        ? 'Record that the business reimbursed an employee (or an employee repaid the business) outside the app.'
        : 'Record a repayment made outside the app. The other member confirms it before balances change.'} />
    {!enabled && <p className="border-b border-line px-5 py-3 text-sm text-muted sm:px-6">Recording payments is not available right now. Existing records stay visible.</p>}
    <DashboardResult query={query} label="pending payments">{(data) => {
      const mine = data.items.filter((item) => responseOptions(item, item.positionKind, me).canRespond)
      if (data.items.length === 0) return <p className="px-5 py-4 text-sm text-muted sm:px-6">No payments are awaiting confirmation.</p>
      return <>
        <p className="px-5 pt-4 text-sm text-ink sm:px-6">{mine.length > 0
          ? `${mine.length} payment${mine.length === 1 ? ' is' : 's are'} waiting for you to confirm or reject.`
          : `${data.totalElements} payment${data.totalElements === 1 ? ' is' : 's are'} awaiting the other side's confirmation.`}</p>
        <ul className="divide-y divide-line">{(mine.length > 0 ? mine : data.items).slice(0, 3)
          .map((item) => <SettlementLine key={item.id} group={group} item={item} onOpen={remember} groupReturn="?tab=balances" />)}</ul>
      </>
    }}</DashboardResult>
  </Card>
}

/** Outstanding balances the signed-in member can record a payment against. */
export function OpenBalances({ userId, group, enabled }) {
  const me = group.myMembership
  const [page, setPage] = useState(0)
  const query = useQuery(groupExpenseQueries.positions(userId, group.id, { outstandingOnly: true, page }))
  const business = group.type === 'BUSINESS_EXPENSES'
  return <Card>
    <SectionHeader title={business ? 'Open claims' : 'Open balances'}
      description={business ? 'What the business owes each employee, or an employee owes the business after a correction.'
        : 'Each pair is netted separately inside this group. A balance can run back the other way after a correction.'} />
    <DashboardResult query={query} label="balances">{(data) => data.items.length === 0
      ? <EmptyState icon={Scale} title="Nothing is owed" description={business ? 'Claims appear here after work expenses are recorded.' : 'Debts between members appear here after shared expenses.'} />
      : <>
        <ul className="divide-y divide-line">{data.items.map((position) => {
          const basis = proposalBasis(position, me)
          const employee = position.kind === 'BUSINESS_CLAIM' ? employeeOf(position) : null
          const member = employee ? employee.membershipId : String(me.id)
          return <li key={position.positionId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 text-sm sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="break-words">{owesPhrase(position.debtor, position.creditor, me)}</p>
              {basis?.representedParty === 'BUSINESS' && <p className="mt-1 text-muted">You can act for {partyLabel(basis.debtor.kind === 'BUSINESS' ? basis.debtor : basis.creditor)}.</p>}
            </div>
            <span className="break-all font-semibold">{amountOf(position.amount)}</span>
            {enabled && basis && <Link className={`${linkClass} w-full sm:w-auto`}
              to={`/groups/${group.id}/settlements/new?position=${position.positionId}&member=${member}`}>
              {position.kind === 'BUSINESS_CLAIM' ? (basis.direction === 'BUSINESS_TO_EMPLOYEE' ? 'Record reimbursement' : 'Record repayment') : 'Record a payment'}</Link>}
          </li>
        })}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

/** Pending proposals, newest first; each says whose confirmation it waits for. */
export function PendingInbox({ userId, group }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupSettlementQueries.list(userId, group.id, { state: 'PENDING', page }))
  return <Card>
    <SectionHeader title="Awaiting confirmation" description="Proposed payments change no balance until the other side confirms them." />
    <DashboardResult query={query} label="pending payments">{(data) => data.items.length === 0
      ? <EmptyState icon={Inbox} title="Nothing awaiting confirmation" description="Payments proposed by you or others appear here until they are answered." />
      : <>
        <ul className="divide-y divide-line">{data.items.map((item) => <SettlementLine key={item.id} group={group} item={item} />)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

const RECENT_RECEIPTS = 10

/**
 * Corrections awaiting the signed-in member, found on their most recent confirmed payments (the list endpoint does not
 * report pending corrections, so the details of up to ten receipts are read).
 */
export function PendingCorrections({ userId, group }) {
  const me = group.myMembership
  const list = useQuery(groupSettlementQueries.list(userId, group.id, { state: 'CONFIRMED', page: 0, size: RECENT_RECEIPTS }))
  const details = useQueries({ queries: (list.data?.items ?? []).map((item) => groupSettlementQueries.detail(userId, group.id, item.id)) })
  const waiting = details.flatMap((detail) => (detail.data?.compensations ?? [])
    .filter((item) => item.state === 'PENDING')
    .map((item) => ({ settlement: detail.data, compensation: item, options: responseOptions(item, detail.data.positionKind, me) })))
  if (waiting.length === 0) return null
  return <Card>
    <SectionHeader title="Corrections awaiting confirmation" description={`Proposed corrections to the ${RECENT_RECEIPTS} most recent confirmed payments you can see. Each needs the other side's confirmation.`} />
    <ul className="divide-y divide-line">{waiting.map(({ settlement, compensation, options }) => <li key={compensation.id}>
      <Link to={`/groups/${group.id}/settlements/${settlement.id}`} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4 hover:bg-canvas sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium text-ink">Correction of: {paymentPhrase(settlement, me)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{compensation.reason}</p>
          <Badge className="mt-2" variant={options.canRespond ? 'negative' : 'neutral'}>{waitingText(options)}</Badge>
        </div>
        <p className="break-all text-right font-semibold">{amountOf(compensation.amount)}</p>
      </Link>
    </li>)}</ul>
  </Card>
}

const historyFilters = { '': 'All records', CONFIRMED: 'Confirmed', REJECTED: 'Rejected', CANCELLED: 'Withdrawn', INVALIDATED: 'Invalidated' }

export function SettlementHistory({ userId, group, restricted }) {
  const [state, setState] = useState('')
  const [page, setPage] = useState(0)
  const query = useQuery(groupSettlementQueries.list(userId, group.id, { ...(state && { state }), page }))
  return <Card>
    <SectionHeader title="Payment history"
      description={restricted ? 'Only payments you took part in are shown.' : 'Every proposal and receipt is kept. Confirmed payments are never edited or deleted.'}
      action={<div className="w-full sm:w-56"><Select aria-label="Payments to show" value={state}
        onChange={(event) => { setState(event.target.value); setPage(0) }}>
        {Object.entries(historyFilters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select></div>} />
    <DashboardResult query={query} label="payment history">{(data) => data.items.length === 0
      ? <EmptyState icon={HandCoins} title={state ? 'No matching payments' : 'No payments recorded'} description={state ? 'Try another filter.' : 'Recorded payments appear here.'} />
      : <>
        <ul className="divide-y divide-line">{data.items.map((item) => <SettlementLine key={item.id} group={group} item={item} />)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}
