import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import { ChevronDown, Scale } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { balancePhrase } from './groupExpenseFormat.js'
import { takeConfirmedBalance } from './groupMotion.js'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import { groupSettlementQueries } from './groupSettlementQueries.js'
import { employeeOf, proposalBasis } from './groupSettlementRules.js'
import { SettlementLine, linkClass } from './GroupSettlements.jsx'

const amount = (value) => <DashboardAmount amount={value} tone="neutral" />
const balancePositionKey = (userId, groupId) => `group-balances-position:${userId}:${groupId}`
const rememberPosition = (userId, groupId) => sessionStorage.setItem(balancePositionKey(userId, groupId), String(window.scrollY))
const balanceViews = new Map()
export function PaymentDecisions({ userId, group, shortcut = false, active = true }) {
  const [page, setPage] = useState(0)
  const query = useQuery({ ...groupSettlementQueries.decisions(userId, group.id, page), enabled: active })
  if (!active) return null
  if (shortcut) {
    if (query.isError) return <p role="alert" className="text-sm text-negative">Could not check payments to review.
      <button type="button" className="ml-1 underline" onClick={() => void query.refetch()}>Retry</button></p>
    if (!query.data?.totalElements) return null
    return <Link to="?tab=balances" className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-white px-4 font-semibold text-brand">
      Payments to review <span>{query.data.totalElements} →</span>
    </Link>
  }
  if (query.data?.totalElements === 0 && !query.isError) return null
  return <Card>
    <SectionHeader title="Payments to review" description="These requests need your decision. Balances change only after confirmation." />
    <DashboardResult query={query} label="payments to review">{(data) => data.items.length === 0
      ? <div className="space-y-2 px-5 py-4 text-sm text-muted"><p>Nothing on this page needs your decision.</p>
        {page > 0 && <Button variant="secondary" onClick={() => setPage(0)}>Back to first page</Button>}</div>
      : <>
        <ul className="divide-y divide-line">{data.items.map((item) => <li key={`${item.kind}:${item.id}`}>
          <Link to={`/groups/${group.id}/settlements/${item.settlementId}`} state={{ groupReturn: '?tab=balances' }}
            onClick={() => rememberPosition(userId, group.id)}
            className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
            <span className="text-sm font-medium">{item.kind === 'COMPENSATION' ? 'Payment correction to review' : 'Payment to review'}
              <span className="block text-xs text-muted"><DateDisplay value={item.createdAt} /></span></span>
            <span className="font-semibold">{amount(item.amount)}</span>
          </Link>
        </li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}</DashboardResult>
  </Card>
}

const eventLabels = {
  EXPENSE_SHARE: 'Expense share', BUSINESS_CLAIM: 'Business expense',
  SHARE_ADJUSTMENT: 'Expense adjustment', CLAIM_ADJUSTMENT: 'Business expense adjustment',
  SETTLEMENT: 'Confirmed payment', COMPENSATION: 'Confirmed payment correction',
}

function PositionDetails({ userId, group, selected, enabled }) {
  const [page, setPage] = useState(0)
  const [paymentPage, setPaymentPage] = useState(0)
  const employee = employeeOf(selected)
  const memberId = employee?.membershipId ?? group.myMembership.id
  const position = useQuery(groupSettlementQueries.position(userId, group.id, memberId, selected.positionId))
  const activity = useQuery(groupSettlementQueries.positionActivity(userId, group.id, selected.positionId, page))
  const payments = useQuery(groupSettlementQueries.list(userId, group.id, { positionId: selected.positionId, page: paymentPage }))
  const basis = position.data && proposalBasis(position.data, group.myMembership)
  return <div className="space-y-4">
    <DashboardResult query={position} label="balance">{(current) => <div className="space-y-3">
      <p className="font-semibold">{balancePhrase(current, group.myMembership)} {amount(current.amount)}</p>
      <p className="text-sm text-muted">This is the confirmed balance. Pending payments have not changed it.</p>
      {enabled && basis && <Link className={linkClass}
        to={`/groups/${group.id}/settlements/new?position=${current.positionId}&member=${memberId}`}
        state={{ groupReturn: '?tab=balances' }}
        onClick={() => rememberPosition(userId, group.id)}>
        {current.kind === 'BUSINESS_CLAIM' ? 'Record reimbursement or repayment' : 'Record a payment'}</Link>}
    </div>}</DashboardResult>
    <section>
      <h3 className="font-semibold">Contributing activity</h3>
      <DashboardResult query={activity} label="balance activity">{(data) => data.items.length === 0
        ? <div className="space-y-2 py-3 text-sm text-muted"><p>No financial events on this page.</p>
          {page > 0 && <Button variant="secondary" onClick={() => setPage(0)}>Back to first page</Button>}</div>
        : <><ul className="divide-y divide-line">{data.items.map((item) => {
          const target = item.expenseId ? `expenses/${item.expenseId}` : item.settlementId ? `settlements/${item.settlementId}` : null
          const content = <><span className="min-w-0 text-sm"><span className="block font-medium">{eventLabels[item.type]}</span>
            <span className="text-xs text-muted"><DateDisplay value={item.createdAt} />
              {item.expenseRevision != null && <> · revision {item.expenseRevision}</>}</span></span>
            <span className="font-semibold">{amount(item.amount)}</span></>
          return <li key={item.id}>{target
            ? <Link to={`/groups/${group.id}/${target}`} state={{ groupReturn: '?tab=balances' }}
              onClick={() => rememberPosition(userId, group.id)}
              className="flex min-h-11 items-center justify-between gap-3 py-3 text-brand">{content}</Link>
            : <div className="flex min-h-11 items-center justify-between gap-3 py-3">{content}</div>}</li>
        })}</ul><PageControls data={data} page={page} onPageChange={setPage} /></>}
      </DashboardResult>
    </section>
    <section>
      <h3 className="font-semibold">Payments and corrections</h3>
      <DashboardResult query={payments} label="payments">{(data) => data.items.length === 0
        ? <div className="space-y-2 py-3 text-sm text-muted"><p>No payment requests on this page.</p>
          {paymentPage > 0 && <Button variant="secondary" onClick={() => setPaymentPage(0)}>Back to first page</Button>}</div>
        : <><ul className="divide-y divide-line">{data.items.map((item) =>
          <SettlementLine key={item.id} group={group} item={item} groupReturn="?tab=balances"
            onOpen={() => rememberPosition(userId, group.id)} />)}</ul>
          <PageControls data={data} page={paymentPage} onPageChange={setPaymentPage} /></>}
      </DashboardResult>
    </section>
  </div>
}

function ExpandedPosition({ userId, group, position, enabled, reducedMotion }) {
  const present = useIsPresent()
  return <motion.div id={`balance-details-${position.positionId}`} inert={!present || undefined}
    aria-hidden={!present || undefined} initial={{ height: 0, opacity: 0 }}
    animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
    transition={{ duration: reducedMotion ? 0 : 0.17, ease: [0.2, 0, 0, 1] }} className="overflow-hidden">
    <div className="border-t border-line px-5 py-4">
      <PositionDetails userId={userId} group={group} selected={position} enabled={enabled} />
    </div>
  </motion.div>
}

export function YourBalances({ userId, group, enabled, active }) {
  const reducedMotion = useReducedMotion()
  const key = `${userId}:${group.id}`
  const saved = balanceViews.get(key)
  const [scope, setScope] = useState(saved?.scope === 'all' && group.myMembership.status !== 'ACTIVE' ? 'mine' : saved?.scope ?? 'mine')
  const [pages, setPages] = useState({ mine: saved?.scope === 'mine' ? saved.page : 0, all: saved?.scope === 'all' ? saved.page : 0 })
  const [selected, setSelected] = useState(null)
  const restored = useRef(false)
  const rowsRef = useRef(null)
  const me = group.myMembership
  const visibleScope = me.status === 'ACTIVE' ? scope : 'mine'
  const visiblePage = pages[visibleScope]
  const query = useQuery({ ...groupExpenseQueries.positions(userId, group.id, {
    ...(visibleScope === 'mine' ? { membershipId: me.id } : {}), outstandingOnly: true, page: visiblePage,
  }), enabled: active })
  useEffect(() => { balanceViews.set(key, { scope: visibleScope, page: visiblePage }) }, [key, visibleScope, visiblePage])
  useEffect(() => {
    if (!active || restored.current || !query.data) return
    restored.current = true
    const key = balancePositionKey(userId, group.id)
    const saved = sessionStorage.getItem(key)
    if (saved !== null) {
      sessionStorage.removeItem(key)
      const position = Number(saved)
      if (Number.isFinite(position) && position >= 0) requestAnimationFrame(() => window.scrollTo(0, position))
    }
  }, [active, group.id, query.data, userId])
  useEffect(() => {
    if (!active || !query.data || query.isFetching || query.isError) return undefined
    const positionId = takeConfirmedBalance(userId, group.id, query.data.items, query.dataUpdatedAt)
    if (!positionId) return undefined
    const row = Array.from(rowsRef.current?.querySelectorAll('[data-position-id]') ?? [])
      .find((element) => element.dataset.positionId === positionId)
    if (!row) return undefined
    row.classList.add('motion-balance-confirmed')
    const timer = window.setTimeout(() => row.classList.remove('motion-balance-confirmed'), 500)
    return () => { window.clearTimeout(timer); row.classList.remove('motion-balance-confirmed') }
  }, [active, group.id, query.data, query.dataUpdatedAt, query.isError, query.isFetching, userId])
  return <>
    <Card>
      <SectionHeader title={visibleScope === 'mine' ? 'Your balances' : 'Whole group'}
        description="Each balance stays within this group. Payments change it only after confirmation."
        action={me.status === 'ACTIVE' && <div className="w-full sm:w-48"><Select aria-label="View balances" value={scope}
          onChange={(event) => { const next = event.target.value; setSelected(null); setScope(next); setPages((current) => ({ ...current, [next]: 0 })) }}>
          <option value="mine">Your balances</option><option value="all">Whole group</option>
        </Select></div>} />
      <DashboardResult query={query} label="balances">{(data) => data.items.length === 0
        ? visiblePage > 0
          ? <div className="space-y-2 p-5 text-sm text-muted"><p>No balances on this page.</p>
            <Button variant="secondary" onClick={() => setPages((current) => ({ ...current, [visibleScope]: 0 }))}>Back to first page</Button></div>
          : <EmptyState icon={Scale} title="Nothing is owed" description="Outstanding balances will appear here." />
        : <><ul ref={rowsRef} className="divide-y divide-line">{data.items.map((position) => <li key={position.positionId} data-position-id={position.positionId}>
          <button type="button" aria-expanded={selected?.positionId === position.positionId}
            aria-controls={selected?.positionId === position.positionId ? `balance-details-${position.positionId}` : undefined}
            onClick={() => setSelected((current) => current?.positionId === position.positionId ? null : position)}
            className="flex min-h-11 w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
            <span className="min-w-0 break-words text-sm font-medium">{balancePhrase(position, me)} {amount(position.amount)}</span>
            <ChevronDown aria-hidden="true" size={20} className={`balance-chevron shrink-0 text-brand ${selected?.positionId === position.positionId ? 'is-expanded' : ''}`} />
          </button>
          <AnimatePresence initial={false}>
            {selected?.positionId === position.positionId && <ExpandedPosition key={position.positionId}
              userId={userId} group={group} position={position} enabled={enabled} reducedMotion={reducedMotion} />}
          </AnimatePresence>
        </li>)}</ul><PageControls data={data} page={visiblePage}
          onPageChange={(next) => { setSelected(null); setPages((current) => ({ ...current, [visibleScope]: next })) }} /></>}
      </DashboardResult>
    </Card>
  </>
}
