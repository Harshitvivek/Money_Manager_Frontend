import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import Input from '../../components/common/Input.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import { isZeroCurrency } from '../../utils/currency.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { Row } from './GroupExpenseFields.jsx'
import { todayLocal } from './groupExpenseForm.js'
import { isMe, memberLabel, owesPhrase } from './groupExpenseFormat.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, parseGroupId } from './groupRules.js'
import { BusinessRoles, NotFound, OutsidePaymentNotice } from './GroupSettlements.jsx'
import { groupSettlementQueries } from './groupSettlementQueries.js'
import {
  basisChanged, kindLabel, mapSettlementFieldErrors, paymentPhrase, proposalBasis, proposalFormSchema, proposalPayload, remainingAfter,
  settlementErrorMessage, settlementsEnabled, staleCodes,
} from './groupSettlementRules.js'

const amount = (value) => <DashboardAmount amount={value} tone="neutral" />

/** Who will be asked to confirm the proposal being entered. */
function confirmerText(basis, group, me) {
  if (basis.positionKind !== 'BUSINESS_CLAIM') {
    const other = [basis.debtor, basis.creditor].find((party) => !isMe(party.membershipId, me))
    return `${memberLabel(other)} will be asked to confirm it.`
  }
  if (basis.representedParty === 'BUSINESS') {
    return `You are recording this for the business (${group.name}). ${memberLabel(basis.employee)} will be asked to confirm it.`
  }
  return 'An owner or admin other than you will be asked to confirm it for the business. You cannot confirm your own reimbursement.'
}

function NoOtherRepresentative({ userId, group }) {
  const me = group.myMembership
  const members = useQuery(groupExpenseQueries.activeMembers(userId, group.id))
  if (!members.data || members.data.truncated) return null
  const others = members.data.items.filter((item) => (item.role === 'OWNER' || item.role === 'ADMIN') && !isMe(item.id, me))
  if (others.length > 0) return null
  return <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">
    Nobody else can act for the business right now, so this cannot be recorded yet.
    {me.role === 'OWNER' ? ' Appoint another admin first (group page → Members → Make admin).' : ' Ask the owner to appoint another admin (Members → Make admin).'}
  </p>
}

function ProposalForm({ userId, group, basis, latest, onReview, operation, onRefresh, returnTo, groupReturn }) {
  const navigate = useNavigate()
  const me = group.myMembership
  const { control, register, handleSubmit, setError, setValue, formState: { errors, isDirty } } = useForm({
    defaultValues: { amount: '', transactionDate: todayLocal(), description: '' },
  })
  const entered = useWatch({ control, name: 'amount' })
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  const changed = basisChanged(basis, latest)
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const remaining = remainingAfter(basis.outstanding, entered)
  const business = basis.positionKind === 'BUSINESS_CLAIM'
  const iAmEmployee = business && isMe(basis.employee.membershipId, me)

  async function submit(values) {
    if (lock.current || changed) return
    const parsed = proposalFormSchema(basis.outstanding).safeParse(values)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) setError(issue.path[0], { message: issue.message })
      return
    }
    lock.current = true
    setMessage(null)
    try {
      const ack = await operation.run({
        kind: 'group-settlement-propose', groupId: String(group.id), positionKind: basis.positionKind, payload: proposalPayload(parsed.data, basis),
      })
      navigate(`/groups/${group.id}/settlements/${ack.resourceId}`, { replace: true, state: { groupReturn } })
    } catch (failure) {
      for (const [field, text] of mapSettlementFieldErrors(failure.errors)) setError(field, { message: text })
      setMessage(settlementErrorMessage(failure))
      // The amount the user typed is kept; the reloaded balance must be reviewed before anything is sent again.
      if (staleCodes.has(failure.errorCode)) onRefresh()
    } finally {
      lock.current = false
    }
  }

  return <form data-financial-form="true" data-dirty={isDirty} onSubmit={(event) => void handleSubmit(submit)(event)} noValidate className="space-y-6">
    <Card className="space-y-4 p-5 text-sm sm:p-6">
      <h2 className="text-lg font-semibold text-ink">{kindLabel(basis.positionKind, basis.direction)}</h2>
      <div className="space-y-2">
        <Row label="Balance">{owesPhrase(basis.debtor, basis.creditor, me)}</Row>
        <Row label="Currently owed">{amount(basis.outstanding)}</Row>
        <Row label="Payment">{paymentPhrase(basis, me)}</Row>
      </div>
      {business && basis.debtor.kind === 'MEMBER' && <p className="text-muted">This is money owed back to the business, usually because an
        expense was corrected after it had been reimbursed.</p>}
      <p className="text-ink">{confirmerText(basis, group, me)}</p>
      {iAmEmployee && me.status === 'ACTIVE' && <NoOtherRepresentative userId={userId} group={group} />}
    </Card>

    {changed && <div role="alert" className="space-y-3 rounded-xl bg-negative-soft p-4 text-sm text-negative">
      {latest ? <>
        <p>This balance changed since you opened the form. Before: {owesPhrase(basis.debtor, basis.creditor, me)} {amount(basis.outstanding)}.
          Now: {owesPhrase(latest.debtor, latest.creditor, me)} {amount(latest.outstanding)}. Your entered amount has not been changed.</p>
        <Button type="button" variant="secondary" onClick={() => { setMessage(null); onReview(latest) }}>Review latest balance</Button>
      </> : <p>Nothing is owed on this balance any more, or you can no longer record a payment for it. Nothing was sent.</p>}
    </div>}

    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1"><Input label="Amount paid (₹)" inputMode="decimal" autoComplete="off" required
          error={errors.amount?.message} {...register('amount')} /></div>
        <Button type="button" variant="secondary" onClick={() => setValue('amount', basis.outstanding, { shouldValidate: false })}>
          Full amount</Button>
      </div>
      <p className="text-sm text-muted" aria-live="polite">{remaining === null ? 'Partial payments are allowed, up to the amount currently owed.'
        : isZeroCurrency(remaining) ? 'Once confirmed, this balance would be fully settled.'
          : <>Once confirmed, {amount(remaining)} would still be owed (based on the balance loaded; the server checks again).</>}</p>
      <Input label="Date the payment was made" type="date" required error={errors.transactionDate?.message} {...register('transactionDate')} />
      <Textarea label="Note (optional, visible to the other side)" maxLength={500} error={errors.description?.message} {...register('description')} />
    </Card>

    {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
    <p className="text-sm text-muted">Submitting asks the other side to confirm. Until then nothing is marked as paid and no balance changes.</p>
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <Link to={returnTo} className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 font-semibold text-muted hover:text-ink">Cancel</Link>
      <Button type="submit" disabled={blocked || changed}>{operation.busy ? 'Sending…' : 'Ask for confirmation'}</Button>
    </div>
  </form>
}

function Propose({ userId, groupId, positionId, memberId, groupReturn }) {
  const group = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useCapabilities()
  const position = useQuery(groupSettlementQueries.position(userId, groupId, memberId, positionId))
  const operation = useTransactionOperation()
  const [basis, setBasis] = useState(null)
  const me = group.data?.myMembership
  const latest = position.data && me ? proposalBasis(position.data, me) : null
  // The first basis is taken once; later reloads are only compared against it until the user reviews them.
  if (basis === null && latest) setBasis(latest)

  const business = group.data?.type === 'BUSINESS_EXPENSES'
  const returnTo = groupReturn ? `/groups/${groupId}${groupReturn}` : `/groups/${groupId}/settlements`
  const header = <PageHeader eyebrow={group.data ? <Link to={returnTo} className="hover:text-ink">{group.data.name}</Link> : 'Groups'}
    title={business ? 'Record a reimbursement' : 'Record a payment'} />
  if (group.isPending || capabilities.isPending || position.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading balance" className="h-48 w-full" /></div>
  if (group.isError && !group.data) return <div className="space-y-6">{header}<NotFound description={groupErrorMessage(group.error)} /></div>
  if (position.isError && !position.data) return <div className="space-y-6">{header}<NotFound description={groupErrorMessage(position.error)} /></div>
  if (!settlementsEnabled(capabilities.data)) {
    return <div className="space-y-6">{header}<NotFound description="Recording payments is not available right now. Existing records stay visible." /></div>
  }
  const active = basis ?? latest
  if (!active) {
    return <div className="space-y-6">{header}<NotFound description="There is nothing you can record on this balance: it is settled, or you are not one of its parties." /></div>
  }
  return <div className="space-y-6">
    {header}
    <PendingTransaction operation={operation} />
    <OutsidePaymentNotice business={business} />
    {business && <BusinessRoles group={group.data} />}
    <ProposalForm userId={userId} group={group.data} basis={active} latest={latest} onReview={setBasis} operation={operation}
      onRefresh={() => void position.refetch()} returnTo={returnTo} groupReturn={groupReturn} />
  </div>
}

function GroupSettlementProposePage() {
  const { groupId } = useParams()
  const location = useLocation()
  const [search] = useSearchParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  const positionId = search.get('position') ?? ''
  const memberId = search.get('member') ?? ''
  if (id === null || parseGroupId(positionId) === null || parseGroupId(memberId) === null) {
    return <div className="space-y-6"><PageHeader title="Record a payment" /><NotFound description="Choose a balance from the settle-up page first." /></div>
  }
  const groupReturn = location.state?.groupReturn === '?tab=balances' ? '?tab=balances' : ''
  return <Propose key={`${id}:${positionId}:${memberId}`} userId={userId} groupId={id} positionId={positionId} memberId={memberId}
    groupReturn={groupReturn} />
}

export default GroupSettlementProposePage
