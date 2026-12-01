import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ReceiptText } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { CategoryField, ParticipantPicker, Row } from './GroupExpenseFields.jsx'
import { emptyExpenseForm, expenseFormSchema, expensePayload, mapExpenseFieldErrors, mergeParticipants, previewPayload } from './groupExpenseForm.js'
import { memberLabel } from './groupExpenseFormat.js'
import { expenseKindOf, expensePostingEnabled, groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, isStale, parseGroupId } from './groupRules.js'
import { useDebounced } from './useDebounced.js'

const noMembers = []

const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />

function PreviewBody({ preview, me }) {
  if (preview.expenseKind === 'BUSINESS') {
    const claim = preview.businessClaim
    return <div className="space-y-2">
      <Row label="Business spend increases by">{amountOf(preview.amount)}</Row>
      <Row label={`${claim.business.name} (the business) will owe you`}>{amountOf(claim.amount)}</Row>
      <p className="text-xs text-muted">Recorded immediately when you post. No colleague owes any part of it.</p>
    </div>
  }
  const mine = (id) => id === String(me.id)
  return <div className="space-y-3">
    <Row label="Total">{amountOf(preview.amount)}</Row>
    <ul className="divide-y divide-line rounded-xl border border-line">{preview.allocations.map((item) => <li key={item.membershipId}
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
      <span className="min-w-0 break-words">{mine(item.membershipId) ? 'You' : memberLabel(item.member)}
        {item.percentage != null && <span className="text-muted"> · {item.percentage}%</span>}</span>
      <span className="break-all text-right font-semibold">{amountOf(item.amount)}
        {item.remainderAwarded && <span className="ml-1 text-xs font-normal text-muted">(+1 paisa)</span>}</span>
    </li>)}</ul>
    {preview.rounding && <p className="text-xs text-muted">{preview.rounding.explanation}</p>}
    <Row label="Your own share">{amountOf(preview.payerShare)}</Row>
    {preview.obligations.length === 0
      ? <p className="text-muted">Nobody will owe you anything for this expense.</p>
      : <div className="space-y-1"><p className="font-medium">Debts this creates (owed to you, inside this group only)</p>
        <ul className="space-y-1">{preview.obligations.map((item) => <li key={item.debtor.membershipId} className="flex flex-wrap justify-between gap-x-3">
          <span className="min-w-0 break-words text-muted">{memberLabel(item.debtor)} owes you</span><span className="break-all font-semibold">{amountOf(item.amount)}</span>
        </li>)}</ul></div>}
  </div>
}

function PreviewPanel({ query, settled, current, expectedRevision, me }) {
  let content
  if (!current) content = <p className="text-muted">Complete the form to see the exact result calculated by the server.</p>
  else if (settled !== current || (query.isFetching && !query.isError)) content = <p className="text-muted" aria-live="polite">Calculating…</p>
  else if (query.isError) {
    const fields = mapExpenseFieldErrors(query.error?.errors).map(([, text]) => text)
    content = <div role="alert" className="space-y-1 text-negative"><p>{groupErrorMessage(query.error)}</p>{fields.map((text) => <p key={text}>{text}</p>)}</div>
  } else if (query.data && query.data.groupRevision !== expectedRevision) {
    content = <p role="alert" className="text-negative">This group changed while you were filling in the form. The latest details are loading; review the form before posting.</p>
  } else if (query.data) content = <PreviewBody preview={query.data} me={me} />
  return <section aria-label="Server preview" className="space-y-3 rounded-xl bg-canvas p-4 text-sm">
    <h2 className="font-semibold">Preview</h2>
    {content}
    <p className="text-xs text-muted">The preview reserves nothing. Posting checks everything again.</p>
  </section>
}


function ExpenseForm({ userId, group, members, categories, operation }) {
  const navigate = useNavigate()
  const me = group.myMembership
  const kind = expenseKindOf(group)
  const form = useForm({ resolver: zodResolver(expenseFormSchema), defaultValues: emptyExpenseForm(kind, members) })
  const { control, register, handleSubmit, setError, setValue, getValues, formState: { errors, isDirty } } = form
  const values = useWatch({ control })
  const [message, setMessage] = useState(null)
  const [notice, setNotice] = useState(null)
  const [seenMembers, setSeenMembers] = useState(members)
  const lock = useRef(false)

  if (seenMembers !== members) {
    setSeenMembers(members)
    const { dropped } = mergeParticipants(getValues('participants'), members)
    if (dropped.length > 0) setNotice(`${dropped.length} selected member${dropped.length === 1 ? ' is' : 's are'} no longer active and ${dropped.length === 1 ? 'was' : 'were'} removed from the split. Review the shares.`)
  }

  // Keep the rows aligned with the latest active members (for example after a stale-membership rejection).
  useEffect(() => {
    if (kind !== 'SHARED') return
    setValue('participants', mergeParticipants(getValues('participants'), members).participants)
  }, [kind, members, getValues, setValue])

  const current = previewPayload({ ...values, participants: values.participants ?? [] }, group.revision)
  const currentKey = current ? JSON.stringify(current) : null
  const settledKey = useDebounced(currentKey, 400)
  const settled = useMemo(() => (settledKey ? JSON.parse(settledKey) : null), [settledKey])
  const preview = useQuery(groupExpenseQueries.preview(userId, group.id, settled))
  const previewReady = Boolean(current && settledKey === currentKey && preview.data && !preview.isFetching && !preview.isError
    && preview.data.groupRevision === group.revision)
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)

  async function submit(formValues) {
    if (lock.current || !previewReady) return
    lock.current = true
    setMessage(null)
    try {
      const ack = await operation.run({ kind: 'group-expense-create', groupId: String(group.id), expenseKind: kind, payload: expensePayload(formValues, group.revision) })
      navigate(`/groups/${group.id}/expenses/${ack.resourceId}`, { replace: true })
    } catch (failure) {
      const fields = mapExpenseFieldErrors(failure.errors)
      for (const [field, text] of fields) setError(field, { type: 'server', message: text })
      const uncertain = !failure.status || failure.status >= 500 || failure.status === 408 || failure.status === 429
      const text = failure.status ? groupErrorMessage(failure) : failure.message
      setMessage(uncertain
        ? 'The result is unknown. Use “Retry original operation” above; do not post this expense again as a new one.'
        : `${text}${isStale(failure) && !/latest details have been loaded/.test(text) ? ' The latest group details and members have been loaded.' : ''}`)
    } finally {
      lock.current = false
    }
  }

  return <form data-financial-form="true" data-dirty={isDirty} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
    <Card className="space-y-4 p-5 sm:p-6">
      {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
      {notice && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">{notice}</p>}
      <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
        {kind === 'BUSINESS'
          ? <>You are the claimant: record only work costs you paid yourself. The business will owe you the full amount.</>
          : <>You are the payer: record only what you paid yourself. Another member cannot be entered as the payer.</>}
        {' '}Recording here does not move money in any of your personal accounts or change your personal reports.
      </p>
      <Input label="Amount (INR)" inputMode="decimal" required autoComplete="off" {...register('amount')} error={errors.amount?.message} />
      <Input label="Date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      <Textarea label="Description" required maxLength={500} {...register('description')} error={errors.description?.message} className="min-h-20" />
      <CategoryField group={group} categories={categories} register={register} error={errors.groupCategoryId?.message}
        onCreated={(id) => setValue('groupCategoryId', id, { shouldValidate: true })} />
      {kind === 'SHARED' && <ParticipantPicker form={form} values={{ ...values, participants: values.participants ?? [] }} members={members} me={me}
        error={errors.split?.message} />}
    </Card>
    <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
      <PreviewPanel query={preview} settled={settledKey} current={currentKey} expectedRevision={group.revision} me={me} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="flex-1" disabled={blocked || !previewReady}>{operation.busy ? 'Posting…' : kind === 'BUSINESS' ? 'Post work expense' : 'Post expense'}</Button>
        <Link to={`/groups/${group.id}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">Cancel</Link>
      </div>
      {blocked && !operation.busy && <p className="text-sm text-muted">Resolve the saved financial operation shown above before posting a new one.</p>}
    </div>
  </form>
}

function Unavailable({ group, description }) {
  return <Card><EmptyState icon={ReceiptText} title="You can't add expenses here" description={description}
    action={<Link to={group ? `/groups/${group.id}` : '/groups'} className="font-semibold text-brand hover:text-brand-dark">Back to group</Link>} /></Card>
}

function CreateExpense({ userId, groupId }) {
  const group = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useQuery(capabilitiesOptions())
  const operation = useTransactionOperation()
  const shared = group.data?.type === 'SHARED_EXPENSES'
  const members = useQuery({ ...groupExpenseQueries.activeMembers(userId, groupId), enabled: shared && group.data?.myMembership.status === 'ACTIVE' })
  const categories = useQuery({ ...groupExpenseQueries.categories(userId, groupId), enabled: group.data?.myMembership.status === 'ACTIVE' })
  const title = group.data?.type === 'BUSINESS_EXPENSES' ? 'Add work expense' : 'Add shared expense'
  const header = <PageHeader eyebrow={group.data ? <Link to={`/groups/${groupId}`} className="hover:text-ink">{group.data.name}</Link> : 'Groups'} title={title} />
  if (group.isPending || capabilities.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading group" className="h-32 w-full" /></div>
  if (group.isError && !group.data) return <div className="space-y-6">{header}<Unavailable description={groupErrorMessage(group.error)} /></div>
  const data = group.data
  let reason = null
  if (data.myMembership.status !== 'ACTIVE') reason = 'Only active members can add expenses. Your past participation is still visible in the group.'
  else if (data.status !== 'ACTIVE') reason = 'This group is archived. Nothing new can be added until the owner restores it.'
  else if (!expensePostingEnabled(capabilities.data, data)) reason = 'Recording expenses in this kind of group is not available right now.'
  const loading = (shared && members.isPending) || categories.isPending
  const failed = (shared && members.isError && !members.data) || (categories.isError && !categories.data)
  return <div className="space-y-6">
    {header}
    <PendingTransaction operation={operation} />
    {reason ? <Unavailable group={data} description={reason} />
      : loading ? <SkeletonLoader label="Loading members and categories" className="h-64 w-full" />
        : failed ? <Card><EmptyState icon={ReceiptText} title="Unable to load the form" description="Members or categories could not be loaded."
          action={<Button variant="secondary" onClick={() => { void members.refetch(); void categories.refetch() }}>Retry</Button>} /></Card>
          : <>
            {shared && members.data.truncated && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">This group has more than 1,000 active members; only the first 1,000 can be selected here.</p>}
            <ExpenseForm userId={userId} group={data} members={shared ? members.data.items : noMembers} categories={categories.data} operation={operation} />
          </>}
  </div>
}

function GroupExpenseCreatePage() {
  const { groupId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null) return <div className="space-y-6"><PageHeader title="Add expense" /><Unavailable description="This group does not exist or you are not a member." /></div>
  return <CreateExpense key={id} userId={userId} groupId={id} />
}

export default GroupExpenseCreatePage
