import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { animate } from 'motion/mini'
import { useReducedMotion } from 'motion/react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ReceiptText, X } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import { RevisionHistory } from './GroupExpenseHistory.jsx'
import { expenseStatusLabels, isMe, memberLabel, splitLabels } from './groupExpenseFormat.js'
import { canChangeExpense, groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, parseGroupId } from './groupRules.js'
import { groupProjectionQueries } from './groupProjectionQueries.js'
import { visibleExpenseOrigin } from './groupMotion.js'


function Field({ label, children }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words font-medium text-ink">{children}</dd></div>
}

const actionClass = 'inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2 text-sm font-semibold'

function ExpenseSummary({ expense, group }) {
  const me = group?.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const share = expense.allocations.find((item) => isMe(item.membershipId, me))
  return <dl className="grid gap-4 sm:grid-cols-3">
    <Field label="Total">{expense.amount != null ? <DashboardAmount amount={expense.amount} tone="neutral" /> : 'Only your part is shown'}</Field>
    <Field label="Paid by">{isMe(expense.authorMembershipId, me) ? 'You' : memberLabel(expense.author)}</Field>
    <Field label="Your share">{business ? '₹0.00 (business expense)' : share ? <DashboardAmount amount={share.amount} tone="neutral" /> : '₹0.00'}</Field>
  </dl>
}

function PrivateLedger({ userId, expense }) {
  const query = useQuery(groupProjectionQueries.expense(userId, expense.id))
  if (query.isPending) return <p role="status">Loading your private ledger…</p>
  if (query.isError) return <div role="alert" className="space-y-2 text-negative"><p>Unable to load your private ledger status.</p>
    <Button variant="secondary" onClick={() => void query.refetch()}>Retry</Button></div>
  const item = query.data
  return <div className="space-y-2 text-sm">
    <p>{!item || item.state === 'NOT_TRACKING' ? 'This expense is not linked to your private ledger.'
      : item.state === 'CURRENT' ? 'Your private ledger is current for this expense.'
        : 'Your private ledger needs review for this expense.'}</p>
    {item?.pendingItems.filter((pending) => pending.privateError).map((pending) =>
      <p role="alert" key={`${pending.kind}:${pending.sourceRevision}`} className="text-negative">{pending.privateError}</p>)}
    {item?.transactionIds.map((id) => <p key={id}><Link className="font-semibold text-brand" to={`/transactions/${id}`}>Open your private transaction #{id}</Link></p>)}
    <Link className="inline-flex min-h-11 items-center font-semibold text-brand" to="/groups/reconciliation">Review your private reconciliation</Link>
  </div>
}

function ExpenseDetail({ userId, expense, group, capabilities, groupReturn }) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const [privateOpen, setPrivateOpen] = useState(false)
  const me = group?.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const slice = expense.visibility === 'PERSONAL_SLICE'
  const changeable = canChangeExpense(capabilities, group, expense)
  const base = `/groups/${expense.groupId}/expenses/${expense.id}`
  return <div className="space-y-6">
    {expense.status === 'REVERSED' && <p role="status" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">
      This expense was reversed. It no longer counts in totals or balances; its record and every version stay in the history below.</p>}
    {changeable && <div className="flex flex-wrap gap-3">
      <Link to={`${base}/correct`} state={{ groupReturn }} className={`${actionClass} border-line bg-white text-ink hover:bg-canvas`}>Correct expense</Link>
      <Link to={`${base}/reverse`} state={{ groupReturn }} className={`${actionClass} border-negative bg-white text-negative hover:bg-negative-soft`}>Reverse expense</Link>
    </div>}
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-lg font-semibold text-ink">{expense.description}</p>
          <p className="mt-1 text-sm text-muted"><DateDisplay value={expense.transactionDate} /></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={expense.status === 'POSTED' ? 'positive' : 'negative'}>{expenseStatusLabels[expense.status]}</Badge>
          <Badge>{business ? 'Work expense' : 'Shared expense'}</Badge>
        </div>
      </div>
      <ExpenseSummary expense={expense} group={group} />
      <dl className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">{expense.groupCategory?.name ?? 'No category'}</Field>
        {!business && expense.splitMethod && <Field label="Split">{splitLabels[expense.splitMethod]}</Field>}
        <Field label="Recorded"><DateDisplay value={expense.createdAt} /></Field>
        <Field label="Revision">{expense.revision}</Field>
      </dl>
      {slice && <p className="rounded-xl bg-canvas p-3 text-sm text-muted">You are no longer an active member, so only your own part of this expense is shown.</p>}
    </Card>
    {business && expense.businessClaim && <Card className="space-y-2 p-5 text-sm sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Business claim</h2>
      <p>{expense.businessClaim.business.name} (the business) owes {isMe(expense.businessClaim.claimantMembershipId, me) ? 'you' : memberLabel(expense.businessClaim.claimant)}{' '}
        <span className="break-all font-semibold"><DashboardAmount amount={expense.businessClaim.amount} tone="neutral" /></span>.</p>
      <p className="text-muted">Colleagues owe nothing for this expense. A reimbursement changes the balance only after confirmation.</p>
    </Card>}
    {!business && <Card><details>
      <summary className="cursor-pointer px-5 py-4 font-semibold">Full split</summary>
      <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="text-lg font-semibold text-ink">Shares</h2>
        <p className="mt-1 text-sm text-muted">Each participant owes their share to the payer, inside this group only.</p></div>
      {expense.allocations.length === 0
        ? <p className="px-5 py-4 text-sm text-muted sm:px-6">You had no share in this expense.</p>
        : <ul className="divide-y divide-line">{expense.allocations.map((item) => <li key={item.membershipId}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm sm:px-6">
          <span className="min-w-0 break-words">{isMe(item.membershipId, me) ? 'You' : memberLabel(item.member)}
            {item.percentage != null && <span className="text-muted"> · {item.percentage}%</span>}</span>
          <span className="break-all font-semibold"><DashboardAmount amount={item.amount} tone="neutral" /></span>
        </li>)}</ul>}
    </details></Card>}
    <Card><details onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer px-5 py-4 font-semibold">Correction history</summary>
      {historyOpen && <RevisionHistory userId={userId} groupId={expense.groupId} expense={expense} me={me} />}
    </details></Card>
    {capabilities?.groupPersonalProjection === true && <Card><details onToggle={(event) => setPrivateOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer px-5 py-4 font-semibold">Your private ledger</summary>
      <div className="px-5 pb-5">{privateOpen && <PrivateLedger userId={userId} expense={expense} />}</div>
    </details></Card>}
    <p className="text-sm text-muted">Group-only expenses do not change a personal ledger. If you linked your own expense,
      corrections and reversals can update your existing private posting; other members review their own changes separately.
      Only the member who posted it can correct or reverse it, while they are an active member of an unarchived group;
      owners and admins cannot change other members’ expenses. Every change is appended to the history.</p>
  </div>
}

function QuickExpenseModal({ open, onClose, sourceRef, groupId, expenseId, children }) {
  const dialogRef = useRef(null)
  const panelRef = useRef(null)
  const backdropRef = useRef(null)
  const sharedRef = useRef(null)
  const headerRef = useRef(null)
  const overflowRef = useRef(null)
  const titleId = useId()
  const reducedMotion = useReducedMotion()
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 639px)').matches)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)')
    const update = () => setMobile(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const panel = panelRef.current
    const backdrop = backdropRef.current
    const shared = sharedRef.current
    let sharedAnimation
    if (open && !dialog.open) {
      const source = sourceRef.current
      const rect = visibleExpenseOrigin(source, expenseId, { width: window.innerWidth, height: window.innerHeight })
      dialog.showModal()
      overflowRef.current = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      panel.style.transform = 'translate(0%, 0%)'
      const header = headerRef.current.getBoundingClientRect()
      if (!reducedMotion && rect && header.width > 0 && header.height > 0) {
        Object.assign(shared.style, {
          display: 'block', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
        })
        sharedAnimation = animate(shared, {
          transform: ['translate(0px, 0px) scale(1, 1)',
            `translate(${header.left - rect.left}px, ${header.top - rect.top}px) scale(${header.width / rect.width}, ${header.height / rect.height})`],
          opacity: [0.85, 0.7, 0],
        }, { duration: 0.22, ease: [0.2, 0, 0, 1] })
        sharedAnimation.then(() => { shared.style.display = 'none' })
      }
      panel.style.transform = mobile ? 'translateY(100%)' : 'translateX(100%)'
      backdrop.style.opacity = '0'
    }
    if (!dialog.open) return undefined
    let active = true
    const duration = reducedMotion ? 0 : open ? 0.22 : 0.16
    const options = { duration, ease: [0.2, 0, 0, 1] }
    const panelAnimation = animate(panel, {
      transform: open ? 'translate(0%, 0%)' : mobile ? 'translateY(100%)' : 'translateX(100%)',
    }, options)
    const backdropAnimation = animate(backdrop, { opacity: open ? 1 : 0 }, options)
    if (!open) Promise.all([panelAnimation, backdropAnimation]).then(() => {
      if (!active || !dialog.open) return
      dialog.close()
      if (overflowRef.current !== null) document.body.style.overflow = overflowRef.current
      overflowRef.current = null
      const source = sourceRef.current
      if (source && window.location.pathname === `/groups/${groupId}`
          && new URLSearchParams(window.location.search).get('tab') === source.tab) {
        if (source.element.isConnected && source.element.getClientRects().length && document.activeElement !== source.element) {
          source.element.focus({ preventScroll: true })
        }
        window.scrollTo(source.x, source.y)
      }
      sourceRef.current = null
    })
    return () => {
      active = false
      panelAnimation.stop()
      backdropAnimation.stop()
      sharedAnimation?.stop()
      shared.style.display = 'none'
    }
  }, [open, mobile, reducedMotion, sourceRef, groupId, expenseId])

  useEffect(() => {
    const dialog = dialogRef.current
    return () => {
      if (dialog.open) dialog.close()
      if (overflowRef.current !== null) document.body.style.overflow = overflowRef.current
    }
  }, [])

  return <dialog ref={dialogRef} aria-labelledby={titleId} className="group-quick-dialog"
    onCancel={(event) => { event.preventDefault(); if (open) onClose() }}
    onKeyDown={(event) => {
      if (event.key !== 'Tab') return
      const elements = [...event.currentTarget.querySelectorAll('a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter((element) => element.getClientRects().length)
      if (!elements.length) return
      if (event.shiftKey && document.activeElement === elements[0]) {
        event.preventDefault()
        elements[elements.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) {
        event.preventDefault()
        elements[0].focus()
      }
    }}>
    <div ref={backdropRef} aria-hidden="true" className="group-quick-backdrop" onClick={() => { if (open) onClose() }} />
    <div ref={panelRef} className="group-quick-panel">
      <div ref={headerRef} className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 id={titleId} className="text-lg font-semibold">Expense summary</h2>
        <button type="button" onClick={onClose} aria-label="Close dialog"
          className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
    <div ref={sharedRef} aria-hidden="true" className="group-quick-shared" />
  </dialog>
}

export function ExpenseQuickDialog({ userId, group, expenseId, onClose, groupReturn, remember, sourceRef }) {
  const [lastExpenseId, setLastExpenseId] = useState(expenseId)
  if (expenseId && expenseId !== lastExpenseId) setLastExpenseId(expenseId)
  const displayId = expenseId ?? lastExpenseId
  const expense = useQuery({ ...groupExpenseQueries.detail(userId, group.id, displayId), enabled: Boolean(expenseId) })
  return <QuickExpenseModal open={Boolean(expenseId)} expenseId={expenseId} onClose={onClose} sourceRef={sourceRef} groupId={group.id}>
    {expense.isPending ? <SkeletonLoader label="Loading expense" className="h-32 w-full" />
      : expense.isError ? <div role="alert" className="space-y-3"><p>Unable to load this expense. {groupErrorMessage(expense.error)}</p>
        <Button variant="secondary" onClick={() => void expense.refetch()}>Retry</Button></div>
        : <div className="space-y-4">
          <div><p className="break-words font-semibold">{expense.data.description}</p><p className="text-sm text-muted"><DateDisplay value={expense.data.transactionDate} /></p></div>
          <ExpenseSummary expense={expense.data} group={group} />
          <Link className={`${actionClass} border-line bg-white text-ink hover:bg-canvas`}
            to={`/groups/${group.id}/expenses/${expense.data.id}`} state={{ groupReturn }} onClick={remember}>View full expense and history</Link>
        </div>}
  </QuickExpenseModal>
}

function ExpenseView({ userId, groupId, expenseId }) {
  const location = useLocation()
  const group = useQuery(groupQueries.detail(userId, groupId))
  const expense = useQuery(groupExpenseQueries.detail(userId, groupId, expenseId))
  const capabilities = useCapabilities()
  const groupReturn = ['?tab=activity', '?tab=balances', '?tab=expenses'].includes(location.state?.groupReturn) ? location.state.groupReturn : ''
  const groupPath = `/groups/${groupId}${groupReturn}`
  const back = <Link to={groupPath} className="font-semibold text-brand hover:text-brand-dark">Back to group</Link>
  return <div className="space-y-6">
    <PageHeader eyebrow={group.data ? <Link to={groupPath} className="hover:text-ink">{group.data.name}</Link> : 'Groups'} title="Expense details" />
    {groupReturn && back}
    {location.state?.groupExpensePosted === true && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Expense posted.</p>}
    {expense.isPending || group.isPending ? <SkeletonLoader label="Loading expense" className="h-48 w-full" />
      : (expense.isError && !expense.data) || (group.isError && !group.data)
        ? <Card><EmptyState icon={ReceiptText} title="Expense unavailable" description={groupErrorMessage(expense.error ?? group.error)} action={back} /></Card>
        : <ExpenseDetail userId={userId} expense={expense.data} group={group.data} capabilities={capabilities.data} groupReturn={groupReturn} />}
  </div>
}

function GroupExpenseDetailPage() {
  const { groupId, expenseId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null || parseGroupId(expenseId) === null) {
    return <div className="space-y-6"><PageHeader title="Expense details" />
      <Card><EmptyState icon={ReceiptText} title="Expense unavailable" description="This expense does not exist or you cannot see it." /></Card></div>
  }
  return <ExpenseView key={`${id}:${expenseId}`} userId={userId} groupId={id} expenseId={expenseId} />
}

export default GroupExpenseDetailPage
