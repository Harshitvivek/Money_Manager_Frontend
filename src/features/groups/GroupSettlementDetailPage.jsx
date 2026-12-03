import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useParams } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Input from '../../components/common/Input.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { Row } from './GroupExpenseFields.jsx'
import { todayLocal } from './groupExpenseForm.js'
import { partyLabel } from './groupExpenseFormat.js'
import { groupErrorMessage, groupQueries, parseGroupId } from './groupRules.js'
import { NotFound, OutsidePaymentNotice, StateBadge } from './GroupSettlements.jsx'
import { groupSettlementQueries } from './groupSettlementQueries.js'
import {
  businessOf, canCompensate, causeText, compensationFormSchema, compensationPayload, compensationResponseOperation, kindLabel,
  mapSettlementFieldErrors, paymentPhrase, responseOperation, responseOptions, settlementErrorMessage, settlementsEnabled,
  stateLabels, staleCodes, waitingText, whoIs,
} from './groupSettlementRules.js'

const amount = (value) => <DashboardAmount amount={value} tone="neutral" />
const timestamp = { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }

/** Plain statement of what this record did (or did not do) to the balance. */
function statusText(settlement, me) {
  const by = (id) => whoIs(id, settlement, me)
  switch (settlement.state) {
    case 'PENDING': return 'Not confirmed yet. Nothing is marked as paid and no balance has changed.'
    case 'CONFIRMED': return `Confirmed by ${by(settlement.respondedByMembershipId).replace(/^You$/, 'you')}. The balance was reduced by this amount.`
    case 'REJECTED': return `Rejected by ${by(settlement.respondedByMembershipId).replace(/^You$/, 'you')}. Nothing changed.`
    case 'CANCELLED': return 'Withdrawn by the person who proposed it. Nothing changed.'
    default: return `${causeText[settlement.invalidationCause] ?? 'This proposal is no longer valid.'} Nothing changed; record a new payment if it was made.`
  }
}

function History({ items, owner, me }) {
  return <ol className="space-y-2 text-sm">{items.map((item) => <li key={item.id} className="rounded-xl border border-line p-3">
    <p className="font-medium">{item.fromState === null ? 'Proposed' : stateLabels[item.toState]} · {item.actorMembershipId === null
      ? 'by the system' : `by ${whoIs(item.actorMembershipId, owner, me)}`}</p>
    <p className="text-muted"><DateDisplay value={item.createdAt} options={timestamp} />{item.cause && <> · {causeText[item.cause]}</>}</p>
  </li>)}</ol>
}

function ActionBar({ options, enabled, onAction, disabled, noun }) {
  if (!enabled || (!options.canRespond && !options.canCancel)) return null
  return <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
    {options.canRespond && <><Button className="w-full sm:w-auto" disabled={disabled} onClick={() => onAction('confirm')}>Confirm {noun}</Button>
      <Button className="w-full sm:w-auto" variant="secondary" disabled={disabled} onClick={() => onAction('reject')}>Reject</Button></>}
    {options.canCancel && <Button className="w-full sm:w-auto" variant="secondary" disabled={disabled} onClick={() => onAction('cancel')}>Withdraw proposal</Button>}
  </div>
}

function Receipt({ group, settlement, me }) {
  const { receipt, compensationHead } = settlement
  return <Card className="space-y-4 p-5 text-sm sm:p-6">
    <h2 className="text-lg font-semibold text-ink">Receipt</h2>
    <p className="text-muted">This receipt is permanent: it is never edited or deleted. A mistake can only be offset by a correction the
      other side confirms.</p>
    <div className="space-y-2">
      <Row label="Receipt">#{receipt.id}</Row>
      <Row label="Amount">{amount(receipt.amount)}</Row>
      <Row label="Paid on"><DateDisplay value={receipt.transactionDate} /></Row>
      <Row label="Confirmed by">{whoIs(receipt.confirmedByMembershipId, settlement, me)}</Row>
      <Row label="Confirmed at"><DateDisplay value={receipt.confirmedAt} options={timestamp} /></Row>
      <Row label="Corrected so far">{amount(compensationHead.compensatedAmount)}</Row>
      <Row label="Not corrected">{amount(compensationHead.uncompensatedAmount)}</Row>
    </div>
    {receipt.allocations.length > 0 && <div className="space-y-2"><h3 className="font-medium">What it paid off</h3>
      <ul className="divide-y divide-line rounded-xl border border-line">{receipt.allocations.map((item) => <li key={item.line}
        className="flex flex-wrap justify-between gap-x-3 gap-y-1 p-3">
        <span>{item.kind === 'NETTING_OFFSET' ? 'Offset against a balance in the other direction'
          : item.expenseId ? <Link className="font-medium text-brand hover:text-brand-dark" to={`/groups/${group.id}/expenses/${item.expenseId}`}>Expense #{item.expenseId}</Link>
            : 'Balance restored by an earlier correction'}</span>
        <span className="font-semibold">{amount(item.amount)}</span>
      </li>)}</ul></div>}
    <p className="text-muted">If an expense is later corrected so that less was owed, this receipt stays as it is and the balance shows money
      owed back in the other direction. That can be settled with a new payment.</p>
  </Card>
}

function CompensationItem({ settlement, item, me, enabled, disabled, onAction }) {
  const options = responseOptions(item, settlement.positionKind, me)
  return <li className="space-y-3 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{amount(item.amount)} returned on <DateDisplay value={item.transactionDate} /></p>
        <p className="mt-1 whitespace-pre-wrap break-words text-muted">{item.reason}</p>
        <p className="mt-1 text-muted">Proposed by {whoIs(item.proposer.membershipId, settlement, me)}</p>
      </div>
      <StateBadge state={item.state} />
    </div>
    {item.state === 'PENDING' && <p className="text-sm">{waitingText(options)}.</p>}
    {item.state === 'INVALIDATED' && item.invalidationCause && <p className="text-sm text-muted">{causeText[item.invalidationCause]}</p>}
    {options.ownReimbursement && item.state === 'PENDING' && <p className="text-sm text-muted">You cannot confirm a correction to your own reimbursement.</p>}
    <ActionBar options={options} enabled={enabled} disabled={disabled} noun="correction" onAction={(action) => onAction({ kind: 'compensation', action, item })} />
    <details className="text-sm"><summary className="cursor-pointer text-muted">History</summary>
      <div className="mt-2"><History items={item.history} owner={settlement} me={me} /></div></details>
  </li>
}

function CompensationForm({ group, settlement, operation, blocked, onFailure, onDone }) {
  const [snapshot, setSnapshot] = useState(() => settlement.compensationHead)
  const { register, handleSubmit, setError, reset, formState: { errors, isDirty } } = useForm({
    defaultValues: { amount: '', transactionDate: todayLocal(), reason: '' },
  })
  const lock = useRef(false)
  const latest = settlement.compensationHead
  const changed = latest.revision !== snapshot.revision

  async function submit(values) {
    if (lock.current || changed) return
    const parsed = compensationFormSchema(snapshot.uncompensatedAmount).safeParse(values)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) setError(issue.path[0], { message: issue.message })
      return
    }
    lock.current = true
    try {
      await operation.run({
        kind: 'group-compensation-propose', groupId: String(group.id), settlementId: String(settlement.id),
        payload: compensationPayload(parsed.data, { compensationHead: snapshot }),
      })
      reset()
      onDone('Correction proposed. It changes nothing until the other side confirms it.')
    } catch (failure) {
      for (const [field, text] of mapSettlementFieldErrors(failure.errors)) setError(field, { message: text })
      onFailure(failure)
    } finally {
      lock.current = false
    }
  }

  return <form data-financial-form="true" data-dirty={isDirty} onSubmit={(event) => void handleSubmit(submit)(event)} noValidate className="space-y-4 border-t border-line p-4">
    <h3 className="font-medium">Propose a correction</h3>
    <p className="text-sm text-muted">Use this only if the confirmed payment was wrong, for example a transfer bounced or the amount was too
      high. It adds the amount back to the balance once the other side confirms. The original receipt stays.</p>
    {changed && <div role="alert" className="space-y-2 rounded-xl bg-negative-soft p-3 text-sm text-negative">
      <p>This receipt was corrected since you opened the form. Not corrected was {amount(snapshot.uncompensatedAmount)}; it is now
        {' '}{amount(latest.uncompensatedAmount)}. Your entered amount has not been changed.</p>
      <Button type="button" variant="secondary" onClick={() => setSnapshot(latest)}>Review latest figures</Button>
    </div>}
    <Input label={`Amount to restore (₹, at most ${snapshot.uncompensatedAmount})`} inputMode="decimal" autoComplete="off" required
      error={errors.amount?.message} {...register('amount')} />
    <Input label="Date" type="date" required error={errors.transactionDate?.message} {...register('transactionDate')} />
    <Textarea label="What was wrong (visible to the other side)" required maxLength={500} error={errors.reason?.message} {...register('reason')} />
    <div className="flex justify-end"><Button type="submit" className="w-full sm:w-auto" disabled={blocked || changed}>
      {operation.busy ? 'Sending…' : 'Ask for confirmation'}</Button></div>
  </form>
}

function dialogCopy(dialog, settlement, me) {
  const { kind, action } = dialog
  if (kind === 'settlement') {
    if (action === 'confirm') {
      return { title: 'Confirm this payment?', label: 'Confirm payment', destructive: false, body: <>
        <p>Confirm only if this payment really reached its recipient outside the app: {paymentPhrase(settlement, me)}
          {' '}{amount(settlement.amount)} on <DateDisplay value={settlement.transactionDate} />.</p>
        <p className="mt-2">The balance is reduced at once. A confirmed payment cannot be edited or deleted; a mistake can only be offset by a
          correction the other side confirms.</p></> }
    }
    if (action === 'reject') return { title: 'Reject this payment?', label: 'Reject', destructive: true, body: <p>Reject it if this payment was not received. Nothing changes and the balance stays as it is.</p> }
    return { title: 'Withdraw this proposal?', label: 'Withdraw', destructive: true, body: <p>The other side will no longer be asked to confirm it. Nothing changes.</p> }
  }
  if (action === 'confirm') {
    return { title: 'Confirm this correction?', label: 'Confirm correction', destructive: false, body: <>
      <p>{amount(dialog.item.amount)} is added back to the balance because: {dialog.item.reason}</p>
      <p className="mt-2">The original receipt stays unchanged. A confirmed correction cannot be edited or deleted.</p></> }
  }
  if (action === 'reject') return { title: 'Reject this correction?', label: 'Reject', destructive: true, body: <p>The confirmed payment stays as it is.</p> }
  return { title: 'Withdraw this correction?', label: 'Withdraw', destructive: true, body: <p>The other side will no longer be asked to confirm it.</p> }
}

function SettlementView({ group, settlement, enabled, projectionEnabled, operation, refetch }) {
  const me = group.myMembership
  const [dialog, setDialog] = useState(null)
  const [message, setMessage] = useState(null)
  const [notice, setNotice] = useState(null)
  const lock = useRef(false)
  const heading = useRef(null)
  const options = responseOptions(settlement, settlement.positionKind, me)
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const business = settlement.positionKind === 'BUSINESS_CLAIM'
  const representing = settlement.proposer.representedParty === 'BUSINESS'

  useEffect(() => {
    if (dialog || (!notice && !message)) return undefined
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [dialog, message, notice])

  const onFailure = (failure) => {
    setNotice(null)
    setMessage(settlementErrorMessage(failure))
    if (staleCodes.has(failure.errorCode) || failure.status === 404) refetch()
  }
  async function respond() {
    if (lock.current || !dialog) return
    lock.current = true
    const done = { confirm: 'Confirmed.', reject: 'Rejected. Nothing changed.', cancel: 'Withdrawn. Nothing changed.' }[dialog.action]
    try {
      await operation.run(dialog.kind === 'settlement' ? responseOperation(group, settlement, dialog.action)
        : compensationResponseOperation(group, dialog.item, dialog.action))
      setMessage(null)
      setNotice(done)
    } catch (failure) {
      onFailure(failure)
    } finally {
      lock.current = false
      setDialog(null)
    }
  }
  const copy = dialog ? dialogCopy(dialog, settlement, me) : null

  return <div className="space-y-6">
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">{notice}</p>}
    {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
    <Card className="space-y-4 p-5 text-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-muted">{kindLabel(settlement.positionKind, settlement.direction)} · {group.name}</p>
          <h2 ref={heading} tabIndex={-1} className="mt-1 break-words text-xl font-semibold text-ink">{paymentPhrase(settlement, me)}</h2>
        </div>
        <StateBadge state={settlement.state} />
      </div>
      <p className="text-2xl font-semibold">{amount(settlement.amount)}</p>
      <div className="space-y-2">
        <Row label="Paid on (outside the app)"><DateDisplay value={settlement.transactionDate} /></Row>
        <Row label="Proposed by">{whoIs(settlement.proposer.membershipId, settlement, me)}{representing && ` for ${partyLabel(businessOf(settlement))}`}</Row>
        <Row label="Proposed at"><DateDisplay value={settlement.createdAt} options={timestamp} /></Row>
        {settlement.description && <Row label="Note">{settlement.description}</Row>}
      </div>
      <p className={settlement.state === 'PENDING' ? 'rounded-xl bg-canvas p-3 font-medium text-ink' : 'text-ink'}>{statusText(settlement, me)}</p>
      {settlement.state === 'PENDING' && <p className="font-medium">{waitingText(options)}.</p>}
      {options.actingFor && <p className="text-ink">You are answering for the business ({partyLabel(options.actingFor)}), not for yourself.</p>}
      {options.ownReimbursement && settlement.state === 'PENDING' && <p className="text-muted">This is your own reimbursement, so you cannot confirm
        it. An owner or admin other than you must. If there is none, the owner can appoint one (Members → Make admin).</p>}
      {settlement.state === 'PENDING' && !enabled && <p className="text-muted">Answering payments is not available right now.</p>}
      <ActionBar options={options} enabled={enabled} disabled={blocked} noun="payment" onAction={(action) => setDialog({ kind: 'settlement', action })} />
    </Card>

    {settlement.receipt && <Receipt group={group} settlement={settlement} me={me} />}
    {projectionEnabled && settlement.receipt && <p className="text-sm">
      <Link to="/groups/reconciliation" className="font-semibold text-brand hover:text-brand-dark">Review your private reconciliation</Link>
      <span className="text-muted"> · The group receipt and your private ledger are reconciled separately.</span>
    </p>}

    {settlement.state === 'CONFIRMED' && (settlement.compensations.length > 0 || canCompensate(settlement, me)) && <Card>
      <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="text-lg font-semibold text-ink">Corrections</h2>
        <p className="mt-1 text-sm text-muted">Corrections offset a mistaken confirmed payment. Each one needs the other side's confirmation.</p></div>
      {settlement.compensations.length > 0 && <ul className="divide-y divide-line">{settlement.compensations.map((item) => <CompensationItem key={item.id}
        settlement={settlement} item={item} me={me} enabled={enabled} disabled={blocked}
        onAction={(next) => setDialog(next)} />)}</ul>}
      {enabled && canCompensate(settlement, me) && <CompensationForm key={settlement.id} group={group} settlement={settlement} operation={operation}
        blocked={blocked} onFailure={onFailure} onDone={(text) => { setMessage(null); setNotice(text) }} />}
    </Card>}

    <Card className="space-y-3 p-5 sm:p-6"><h2 className="text-lg font-semibold text-ink">History</h2>
      <History items={settlement.history} owner={settlement} me={me} /></Card>

    <ConfirmDialog open={Boolean(dialog)} title={copy?.title} confirmLabel={operation.busy ? 'Sending…' : copy?.label}
      destructive={copy?.destructive} pending={operation.busy} onConfirm={() => void respond()} onClose={() => { if (!operation.busy) setDialog(null) }}>
      {copy?.body}
      {business && dialog?.action === 'confirm' && options.actingFor && <p className="mt-2">You are confirming for {partyLabel(options.actingFor)}.</p>}
    </ConfirmDialog>
    <p className="text-sm"><Link to={`/groups/${group.id}/settlements`} className="font-semibold text-brand hover:text-brand-dark">All payments</Link>
      <span className="text-muted"> · Record #{settlement.id}</span></p>
  </div>
}

function Detail({ userId, groupId, settlementId }) {
  const location = useLocation()
  const group = useQuery(groupQueries.detail(userId, groupId))
  const settlement = useQuery(groupSettlementQueries.detail(userId, groupId, settlementId))
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const business = group.data?.type === 'BUSINESS_EXPENSES'
  const groupReturn = ['?tab=activity', '?tab=balances'].includes(location.state?.groupReturn) ? location.state.groupReturn : ''
  const header = <PageHeader eyebrow={group.data ? <Link to={groupReturn ? `/groups/${groupId}${groupReturn}` : `/groups/${groupId}/settlements`} className="hover:text-ink">{group.data.name}</Link> : 'Groups'}
    title={business ? 'Reimbursement record' : 'Payment record'} />
  if (group.isPending || settlement.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading payment" className="h-48 w-full" /></div>
  if ((group.isError && !group.data) || (settlement.isError && !settlement.data)) {
    return <div className="space-y-6">{header}<NotFound description={groupErrorMessage(group.error ?? settlement.error)} /></div>
  }
  return <div className="space-y-6">
    {header}
    {groupReturn && <Link to={`/groups/${groupId}${groupReturn}`} className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark">Back to {groupReturn === '?tab=activity' ? 'activity' : 'balances'}</Link>}
    <PendingTransaction operation={operation} />
    <OutsidePaymentNotice business={business} />
    <SettlementView group={group.data} settlement={settlement.data} enabled={settlementsEnabled(capabilities.data)}
      projectionEnabled={capabilities.data?.groupPersonalProjection === true}
      operation={operation} refetch={() => { void group.refetch(); void settlement.refetch() }} />
  </div>
}

function GroupSettlementDetailPage() {
  const { groupId, settlementId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null || parseGroupId(settlementId) === null) {
    return <div className="space-y-6"><PageHeader title="Payment record" /><NotFound description="This payment record does not exist or you cannot see it." /></div>
  }
  return <Detail key={`${id}:${settlementId}`} userId={userId} groupId={id} settlementId={settlementId} />
}

export default GroupSettlementDetailPage
