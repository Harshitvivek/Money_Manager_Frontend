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
import { capabilitiesOptions } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { CategoryField, ParticipantPicker } from './GroupExpenseFields.jsx'
import { BalanceText, ObligationChanges, VersionSummary } from './GroupExpenseHistory.jsx'
import {
  correctionMembers, correctionPayload, expenseFormSchema, formFromExpense, mapExpenseFieldErrors, mergeParticipants,
  previewPayload, reasonSchema, reversalPayload,
} from './groupExpenseForm.js'
import { owesBack } from './groupExpenseFormat.js'
import { canChangeExpense, groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, isStale, parseGroupId } from './groupRules.js'
import { useDebounced } from './useDebounced.js'

const expenseIdPattern = /^[1-9]\d{0,17}$/
const noMembers = []
const conflictCodes = new Set(['REVISION_CONFLICT', 'GROUP_EXPENSE_REVERSED', 'GROUP_WRITE_CONFLICT'])

/** Message for a failed correction/reversal; the caller has already reloaded the group and expense. */
function failureMessage(failure) {
  const uncertain = !failure.status || failure.status >= 500 || failure.status === 408 || failure.status === 429
  if (uncertain) return 'The result is unknown. Use “Retry original operation” above; do not submit this change again as a new one.'
  if (failure.errorCode === 'REVISION_CONFLICT') {
    return 'This expense or its group changed since you opened it (perhaps in another tab). The latest version has been loaded; review it before trying again.'
  }
  const text = failure.status ? groupErrorMessage(failure) : failure.message
  return `${text}${isStale(failure) && !/latest details have been loaded/.test(text) ? ' The latest group details have been loaded.' : ''}`
}

function ChangePreview({ preview, me, business }) {
  const credit = preview.positions.some((position) => owesBack(position, me))
  return <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><h3 className="font-medium">Before (revision {preview.before.revision})</h3>
        <VersionSummary version={preview.before} me={me} business={business} /></div>
      <div className="space-y-2"><h3 className="font-medium">After</h3>
        {preview.after ? <VersionSummary version={preview.after} me={me} business={business} />
          : <p className="text-muted">Reversed: the expense stays in the history with status “Reversed” and stops counting in totals.</p>}</div>
    </div>
    {preview.rounding && <p className="text-xs text-muted">{preview.rounding.explanation}</p>}
    <div className="space-y-1"><h3 className="font-medium">Adjustments that will be appended</h3>
      <ObligationChanges items={preview.adjustments} me={me} empty="No balance changes: only the details change." /></div>
    {preview.positions.length > 0 && <div className="space-y-1"><h3 className="font-medium">Outstanding balances (all expenses)</h3>
      <ul className="space-y-2">{preview.positions.map((position, index) => <li key={position.positionId ?? `new-${index}`}
        className="rounded-xl border border-line p-3">
        <p><span className="text-muted">Now: </span><BalanceText balance={position.before} me={me} /></p>
        <p><span className="text-muted">After: </span><BalanceText balance={position.after} me={me} /></p>
      </li>)}</ul></div>}
    {credit && <p role="status" className="rounded-xl bg-negative-soft p-3 text-negative">
      After this change you will owe money back: earlier payments or offsetting expenses already covered more than the new amount.
      This is recorded as a balance in the other direction, not deleted or capped.</p>}
  </div>
}

function PreviewSection({ query, ready, stale, children }) {
  let content
  if (stale) content = <p className="text-muted" aria-live="polite">Calculating…</p>
  else if (query.isError) {
    const fields = mapExpenseFieldErrors(query.error?.errors).map(([, text]) => text)
    content = <div role="alert" className="space-y-1 text-negative"><p>{groupErrorMessage(query.error)}</p>{fields.map((text) => <p key={text}>{text}</p>)}</div>
  } else if (query.data && !ready) {
    content = <p role="alert" className="text-negative">This expense or group changed. The latest details are loading; review before submitting.</p>
  } else content = children
  return <section aria-label="Server preview" className="space-y-3 rounded-xl bg-canvas p-4 text-sm">
    <h2 className="font-semibold">Preview</h2>
    {content}
    <p className="text-xs text-muted">Calculated by the server. It reserves nothing; submitting checks everything again. No personal account or report changes.</p>
  </section>
}

function ReasonField({ value, onChange, error }) {
  return <Textarea label="Reason (shown in the history to everyone who can see this expense)" required maxLength={500} value={value}
    onChange={(event) => onChange(event.target.value)} error={error} className="min-h-20" />
}

function CorrectionForm({ userId, group, expense, members, categories, operation, onFailure }) {
  const navigate = useNavigate()
  const me = group.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const [defaults] = useState(() => formFromExpense(expense, members))
  const form = useForm({ resolver: zodResolver(expenseFormSchema), defaultValues: defaults })
  const { control, register, handleSubmit, setError, setValue, getValues, formState: { errors, isDirty } } = form
  const values = useWatch({ control })
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [seenMembers, setSeenMembers] = useState(members)
  const lock = useRef(false)

  if (seenMembers !== members) {
    setSeenMembers(members)
    const { dropped } = mergeParticipants(getValues('participants'), members)
    if (dropped.length > 0) setNotice(`${dropped.length} selected member${dropped.length === 1 ? ' is' : 's are'} no longer available and ${dropped.length === 1 ? 'was' : 'were'} removed from the split. Review the shares.`)
  }
  useEffect(() => {
    if (business) return
    setValue('participants', mergeParticipants(getValues('participants'), members).participants)
  }, [business, members, getValues, setValue])

  const revisions = { groupRevision: group.revision, expenseRevision: expense.revision }
  const local = previewPayload({ ...values, participants: values.participants ?? [] }, group.revision)
  const enteredKey = local ? JSON.stringify(correctionPayload({ ...values, participants: values.participants ?? [] }, revisions)) : null
  // Nothing to preview until something differs from the current version (the server would only reject it as unchanged).
  const unchanged = enteredKey !== null && enteredKey === JSON.stringify(correctionPayload(defaults, revisions))
  const currentKey = unchanged ? null : enteredKey
  const settledKey = useDebounced(currentKey, 400)
  const settled = useMemo(() => (settledKey ? JSON.parse(settledKey) : null), [settledKey])
  const preview = useQuery(groupExpenseQueries.changePreview(userId, group.id, expense.id, settled))
  const fresh = Boolean(preview.data && preview.data.groupRevision === group.revision && preview.data.expectedRevision === expense.revision)
  const ready = Boolean(currentKey && settledKey === currentKey && fresh && !preview.isFetching && !preview.isError)
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)

  async function submit(formValues) {
    if (lock.current || !ready) return
    const parsedReason = reasonSchema.safeParse(reason)
    if (!parsedReason.success) { setReasonError(parsedReason.error.issues[0].message); return }
    setReasonError(null)
    lock.current = true
    try {
      await operation.run({
        kind: 'group-expense-correct', groupId: String(group.id), expenseId: String(expense.id), expenseKind: expense.expenseKind,
        payload: correctionPayload(formValues, { ...revisions, reason: parsedReason.data }),
      })
      navigate(`/groups/${group.id}/expenses/${expense.id}`, { replace: true })
    } catch (failure) {
      for (const [field, text] of mapExpenseFieldErrors(failure.errors)) {
        if (field === 'reason') setReasonError(text)
        else if (field !== 'root') setError(field, { type: 'server', message: text })
      }
      onFailure(failure)
    } finally {
      lock.current = false
    }
  }

  return <form data-financial-form="true" data-dirty={isDirty || reason.length > 0} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
    <Card className="space-y-4 p-5 sm:p-6">
      {notice && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">{notice}</p>}
      <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
        You are correcting revision {expense.revision}. Enter the complete corrected expense. The current version stays in the
        history, and only the differences in what people owe are appended. {business ? 'You remain the claimant.' : 'You remain the payer.'}
      </p>
      <Input label="Amount (INR)" inputMode="decimal" required autoComplete="off" {...register('amount')} error={errors.amount?.message} />
      <Input label="Date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      <Textarea label="Description" required maxLength={500} {...register('description')} error={errors.description?.message} className="min-h-20" />
      <CategoryField group={group} categories={categories} register={register} error={errors.groupCategoryId?.message}
        onCreated={(id) => setValue('groupCategoryId', id, { shouldValidate: true })} />
      {!business && <ParticipantPicker form={form} values={{ ...values, participants: values.participants ?? [] }} members={members} me={me}
        error={errors.split?.message} note="Members who have left can stay in or be dropped from this expense, but cannot be added." />}
      <ReasonField value={reason} onChange={setReason} error={reasonError} />
    </Card>
    <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
      <PreviewSection query={preview} ready={fresh} stale={Boolean(currentKey) && (settledKey !== currentKey || (preview.isFetching && !preview.isError))}>
        {!currentKey ? <p className="text-muted">{unchanged ? 'Change at least one detail to see exactly what will be appended.' : 'Complete the form to see the exact before and after.'}</p>
          : preview.data && <ChangePreview preview={preview.data} me={me} business={business} />}
      </PreviewSection>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="flex-1" disabled={blocked || !ready}>{operation.busy ? 'Saving…' : 'Save correction'}</Button>
        <Link to={`/groups/${group.id}/expenses/${expense.id}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">Cancel</Link>
      </div>
      {blocked && !operation.busy && <p className="text-sm text-muted">Resolve the saved financial operation shown above first.</p>}
    </div>
  </form>
}

function ReversalForm({ userId, group, expense, operation, onFailure }) {
  const navigate = useNavigate()
  const me = group.myMembership
  const revisions = { groupRevision: group.revision, expenseRevision: expense.revision }
  const preview = useQuery(groupExpenseQueries.changePreview(userId, group.id, expense.id, reversalPayload(revisions)))
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState(null)
  const lock = useRef(false)
  const fresh = Boolean(preview.data && preview.data.groupRevision === group.revision && preview.data.expectedRevision === expense.revision)
  const ready = fresh && !preview.isFetching && !preview.isError
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)

  async function submit(event) {
    event.preventDefault()
    if (lock.current || !ready) return
    const parsedReason = reasonSchema.safeParse(reason)
    if (!parsedReason.success) { setReasonError(parsedReason.error.issues[0].message); return }
    setReasonError(null)
    lock.current = true
    try {
      await operation.run({
        kind: 'group-expense-reverse', groupId: String(group.id), expenseId: String(expense.id), expenseKind: expense.expenseKind,
        payload: reversalPayload({ ...revisions, reason: parsedReason.data }),
      })
      navigate(`/groups/${group.id}/expenses/${expense.id}`, { replace: true })
    } catch (failure) {
      if (typeof failure.errors?.reason === 'string') setReasonError(failure.errors.reason)
      onFailure(failure)
    } finally {
      lock.current = false
    }
  }

  return <form data-financial-form="true" data-dirty={reason.length > 0} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]" noValidate onSubmit={(event) => void submit(event)}>
    <Card className="space-y-4 p-5 sm:p-6">
      <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
        Reversing cancels every balance this expense created. It is not a deletion: the expense and all its versions stay
        visible to everyone who could see them, marked “Reversed”. A reversed expense cannot be corrected or posted again.
      </p>
      <ReasonField value={reason} onChange={setReason} error={reasonError} />
    </Card>
    <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
      <PreviewSection query={preview} ready={fresh} stale={preview.isPending || (preview.isFetching && !preview.isError)}>
        {preview.data && <ChangePreview preview={preview.data} me={me} business={expense.expenseKind === 'BUSINESS'} />}
      </PreviewSection>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="danger" className="flex-1" disabled={blocked || !ready}>{operation.busy ? 'Reversing…' : 'Reverse expense'}</Button>
        <Link to={`/groups/${group.id}/expenses/${expense.id}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">Cancel</Link>
      </div>
      {blocked && !operation.busy && <p className="text-sm text-muted">Resolve the saved financial operation shown above first.</p>}
    </div>
  </form>
}

function Unavailable({ groupId, expenseId, description }) {
  return <Card><EmptyState icon={ReceiptText} title="You can't change this expense" description={description}
    action={<Link to={expenseId ? `/groups/${groupId}/expenses/${expenseId}` : '/groups'} className="font-semibold text-brand hover:text-brand-dark">Back to expense</Link>} /></Card>
}

function denial(group, expense, capabilities) {
  const me = group.myMembership
  if (String(me.id) !== String(expense.authorMembershipId)) return 'Only the member who posted this expense can correct or reverse it. Owners and admins cannot change another member’s expense.'
  if (me.status !== 'ACTIVE') return 'You are no longer an active member, so you cannot change this expense. Its history stays visible.'
  if (group.status !== 'ACTIVE') return 'This group is archived. Expenses cannot be changed until the owner restores it.'
  if (expense.status === 'REVERSED') return 'This expense has already been reversed. Its history stays visible.'
  if (!canChangeExpense(capabilities, group, expense)) return 'Changing expenses in this kind of group is not available right now.'
  return null
}

function ChangeExpense({ userId, groupId, expenseId, mode }) {
  const group = useQuery(groupQueries.detail(userId, groupId))
  const expense = useQuery(groupExpenseQueries.detail(userId, groupId, expenseId))
  const capabilities = useQuery(capabilitiesOptions())
  const operation = useTransactionOperation()
  const [message, setMessage] = useState(null)
  const correcting = mode === 'correct'
  const shared = expense.data?.expenseKind === 'SHARED'
  const allowed = Boolean(group.data && expense.data && canChangeExpense(capabilities.data, group.data, expense.data))
  const members = useQuery({ ...groupExpenseQueries.activeMembers(userId, groupId), enabled: correcting && shared && allowed })
  const categories = useQuery({ ...groupExpenseQueries.categories(userId, groupId), enabled: correcting && allowed })
  const allMembers = useMemo(() => (members.data && expense.data ? correctionMembers(members.data.items, expense.data) : noMembers),
    [members.data, expense.data])
  // The current category stays selectable even if it was deactivated since; the server allows keeping it.
  const categoryOptions = useMemo(() => {
    if (!categories.data || !expense.data?.groupCategory) return categories.data
    if (categories.data.items.some((item) => String(item.id) === String(expense.data.groupCategory.id))) return categories.data
    return { ...categories.data, items: [...categories.data.items, expense.data.groupCategory] }
  }, [categories.data, expense.data])

  const title = correcting ? 'Correct expense' : 'Reverse expense'
  const header = <PageHeader eyebrow={group.data ? <Link to={`/groups/${groupId}`} className="hover:text-ink">{group.data.name}</Link> : 'Groups'} title={title} />
  if (group.isPending || expense.isPending || capabilities.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading expense" className="h-32 w-full" /></div>
  if ((group.isError && !group.data) || (expense.isError && !expense.data)) {
    return <div className="space-y-6">{header}<Unavailable groupId={groupId} description={groupErrorMessage(group.error ?? expense.error)} /></div>
  }
  const reason = denial(group.data, expense.data, capabilities.data)
  const onFailure = (failure) => {
    setMessage(failureMessage(failure))
    if (conflictCodes.has(failure.errorCode)) void Promise.all([group.refetch(), expense.refetch()])
  }
  const loading = correcting && ((shared && members.isPending) || categories.isPending)
  const failed = correcting && ((shared && members.isError && !members.data) || (categories.isError && !categories.data))
  // Keyed by the revisions: after a conflict the form restarts from the latest version instead of the stale one.
  const formKey = `${expense.data.revision}:${group.data.status}`
  return <div className="space-y-6">
    {header}
    <PendingTransaction operation={operation} />
    {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
    {reason ? <Unavailable groupId={groupId} expenseId={expenseId} description={reason} />
      : loading ? <SkeletonLoader label="Loading members and categories" className="h-64 w-full" />
        : failed ? <Card><EmptyState icon={ReceiptText} title="Unable to load the form" description="Members or categories could not be loaded."
          action={<Button variant="secondary" onClick={() => { void members.refetch(); void categories.refetch() }}>Retry</Button>} /></Card>
          : correcting
            ? <CorrectionForm key={formKey} userId={userId} group={group.data} expense={expense.data} members={shared ? allMembers : noMembers}
              categories={categoryOptions} operation={operation} onFailure={onFailure} />
            : <ReversalForm key={formKey} userId={userId} group={group.data} expense={expense.data} operation={operation} onFailure={onFailure} />}
  </div>
}

function GroupExpenseChangePage({ mode }) {
  const { groupId, expenseId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null || !expenseIdPattern.test(expenseId ?? '')) {
    return <div className="space-y-6"><PageHeader title={mode === 'correct' ? 'Correct expense' : 'Reverse expense'} />
      <Unavailable description="This expense does not exist or you cannot see it." /></div>
  }
  return <ChangeExpense key={`${id}:${expenseId}:${mode}`} userId={userId} groupId={id} expenseId={expenseId} mode={mode} />
}

export default GroupExpenseChangePage
