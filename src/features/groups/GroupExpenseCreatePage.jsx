import { useEffect, useMemo, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ReceiptText } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { CategoryField, ParticipantPicker, Row } from './GroupExpenseFields.jsx'
import { emptyExpenseForm, expenseFormSchema, expensePayload, mapExpenseFieldErrors, MAX_PARTICIPANTS, previewPayload,
  selectedParticipants, splitMethodLabels } from './groupExpenseForm.js'
import { memberLabel } from './groupExpenseFormat.js'
import { expenseKindOf, expensePostingEnabled, groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, isStale, parseGroupId } from './groupRules.js'
import { groupProjectionQueries } from './groupProjectionQueries.js'
import { privateOptionPage, privateOptions } from './groupPrivateOptions.js'
import PrivatePartyAccounts from './PrivatePartyAccounts.jsx'
import PagedOptionSelect from './PagedOptionSelect.jsx'
import { useDebounced } from './useDebounced.js'

const noMembers = []

const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />

function PreviewBody({ preview, me }) {
  if (preview.expenseKind === 'BUSINESS') {
    const claim = preview.businessClaim
    return <div className="space-y-2">
      <Row label="Employee paid (you)">{amountOf(preview.amount)}</Row>
      <Row label="Business spend increases by">{amountOf(preview.amount)}</Row>
      <Row label={`${claim.business.name} (the business) will owe you`}>{amountOf(claim.amount)}</Row>
      <p className="text-xs text-muted">Recorded immediately when you post. No colleague owes any part of it.</p>
    </div>
  }
  const mine = (id) => id === String(me.id)
  return <div className="space-y-3">
    <Row label="You paid">{amountOf(preview.amount)}</Row>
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
    content = <div role="alert" className="space-y-1 text-negative"><p>{groupErrorMessage(query.error)}</p>{fields.map((text) => <p key={text}>{text}</p>)}
      <Button variant="secondary" onClick={() => void query.refetch()}>Retry preview</Button></div>
  } else if (query.data && query.data.groupRevision !== expectedRevision) {
    content = <p role="alert" className="text-negative">This group changed while you were filling in the form. The latest details are loading; review the form before posting.</p>
  } else if (query.data) content = <PreviewBody preview={query.data} me={me} />
  return <section aria-label="Server preview" className="space-y-3 rounded-xl bg-canvas p-4 text-sm">
    <h2 className="font-semibold">Preview</h2>
    {content}
    <p className="text-xs text-muted">The preview reserves nothing. Posting checks everything again.</p>
  </section>
}


function ExpenseForm({ userId, group, members, memberTotal, operation, personalEnabled, postingReason, retryCapabilities, returnTo }) {
  const navigate = useNavigate()
  const me = group.myMembership
  const kind = expenseKindOf(group)
  const [defaults] = useState(() => {
    const initial = emptyExpenseForm(kind, members)
    if (memberTotal > members.length) initial.participants.forEach((item) => { item.selected = false })
    return initial
  })
  const form = useForm({ resolver: zodResolver(expenseFormSchema), defaultValues: defaults })
  const { control, register, handleSubmit, setError, setValue, formState: { errors, isDirty } } = form
  const values = useWatch({ control })
  const [message, setMessage] = useState(null)
  const [privateChoice, setPrivateChoice] = useState('GROUP_ONLY')
  const [moneyAccountId, setMoneyAccountId] = useState('')
  const [expenseCategoryId, setExpenseCategoryId] = useState('')
  const [partyAccounts, setPartyAccounts] = useState({})
  const [splitOpen, setSplitOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [keyboardOffset, setKeyboardOffset] = useState(0)
  const lock = useRef(false)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return undefined
    const update = () => setKeyboardOffset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop))
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  const current = previewPayload({ ...values, participants: values.participants ?? [] }, group.revision)
  const currentKey = current ? JSON.stringify(current) : null
  const settledKey = useDebounced(currentKey, 400)
  const settled = useMemo(() => (settledKey ? JSON.parse(settledKey) : null), [settledKey])
  const preview = useQuery(groupExpenseQueries.preview(userId, group.id, settled))
  const previewReady = Boolean(current && settledKey === currentKey && preview.data && !preview.isFetching && !preview.isError
    && preview.data.groupRevision === group.revision)
  const linked = privateChoice === 'LINKED'
  const parties = useMemo(() => {
    if (!previewReady) return []
    if (kind === 'BUSINESS') return [{ partyKind: 'BUSINESS', key: 'BUSINESS:',
      label: `${preview.data.businessClaim.business.name} (business)` }]
    return preview.data.obligations.map((obligation) => ({
      partyKind: 'MEMBER', membershipId: obligation.debtor.membershipId, key: `MEMBER:${obligation.debtor.membershipId}`,
      label: `${memberLabel(obligation.debtor)} (group member)`,
    }))
  }, [previewReady, preview.data, kind])
  const needsCategory = kind === 'SHARED' && previewReady && !/^0(?:\.0{1,2})?$/.test(preview.data.payerShare)
  const choices = privateOptions(userId, linked && personalEnabled && previewReady, group.id, {
    money: true, person: parties.length > 0, category: needsCategory,
  })
  const money = useQuery(choices.money)
  const person = useQuery(choices.person)
  const personalCategories = useQuery(choices.categories)
  const optionsPending = linked && personalEnabled && previewReady && (money.isPending || (parties.length > 0 && person.isPending)
    || (needsCategory && personalCategories.isPending))
  const optionsError = linked && personalEnabled && previewReady && (money.isError || (parties.length > 0 && person.isError)
    || (needsCategory && personalCategories.isError))
  const selectedMoney = Boolean(moneyAccountId)
  const selectedCategory = !needsCategory || Boolean(expenseCategoryId)
  const mappingsReady = parties.length <= 50 && parties.every((party) =>
    Boolean(partyAccounts[party.key]))
  const privateDraft = linked && personalEnabled && previewReady && selectedMoney && selectedCategory && mappingsReady ? {
    ...current,
    myPersonalPosting: {
      moneyAccountId,
      ...(needsCategory ? { expenseCategoryId } : {}),
      partyMappings: parties.map((party) => ({
        partyKind: party.partyKind, ...(party.membershipId ? { membershipId: party.membershipId } : {}),
        personAccountId: partyAccounts[party.key],
      })),
    },
  } : null
  const privatePreview = useQuery(groupProjectionQueries.draftPreview(userId, group.id, privateDraft))
  const privateReady = !linked || Boolean(personalEnabled && privateDraft && privatePreview.data && !privatePreview.isFetching
    && !privatePreview.isError && privatePreview.data.groupRevision === group.revision)
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)

  async function submit(formValues) {
    if (lock.current || blocked || postingReason || !previewReady || !privateReady) return
    lock.current = true
    setMessage(null)
    try {
      const payload = expensePayload(formValues, group.revision)
      if (linked) payload.myPersonalPosting = privateDraft.myPersonalPosting
      const ack = await operation.run({ kind: 'group-expense-create', groupId: String(group.id), expenseKind: kind, payload })
      navigate(`/groups/${group.id}/expenses/${ack.resourceId}`, { replace: true, state: { groupExpensePosted: true } })
    } catch (failure) {
      setReviewOpen(false)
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

  const review = <>
    <PreviewPanel query={preview} settled={settledKey} current={currentKey} expectedRevision={group.revision} me={me} />
    {linked && <section aria-label="Private preview" className="space-y-2 rounded-xl bg-canvas p-4 text-sm">
      <h2 className="font-semibold">Your private preview</h2>
      {!personalEnabled ? <p role="alert" className="text-negative">Private linking is unavailable. Your choices are saved in this draft; retry the capability or explicitly choose group-only.</p>
        : !privateDraft ? <p className="text-muted">Choose your private accounts and category for an exact server preview.</p>
          : privatePreview.isPending || privatePreview.isFetching ? <p role="status">Calculating private effects…</p>
            : privatePreview.isError ? <div role="alert" className="space-y-2 text-negative"><p>{groupErrorMessage(privatePreview.error)}. No expense has been posted.</p>
              <Button variant="secondary" onClick={() => void privatePreview.refetch()}>Retry private preview</Button></div>
              : privatePreview.data && <>
                <Row label="Your personal expense">{amountOf(privatePreview.data.expenseAmount)}</Row>
                <Row label="Your money account movement">{amountOf(privatePreview.data.moneyChange)}</Row>
                {privatePreview.data.privateEffects.filter((effect) => effect.accountId !== moneyAccountId).map((effect) =>
                  <Row key={effect.accountId} label={(person.data ?? []).find((account) => account.id === effect.accountId)?.name ?? `Private account #${effect.accountId}`}>
                    {amountOf(effect.change)}
                  </Row>)}
                <p className="text-xs text-muted">This links only your own private ledger to the new group expense. Posting checks the latest balances and membership again.</p>
              </>}
      {(!personalEnabled || privatePreview.isError) && <div className="flex flex-wrap gap-2">
        {!personalEnabled && <Button variant="secondary" onClick={retryCapabilities}>Retry capability</Button>}
        <Button variant="secondary" onClick={() => setPrivateChoice('GROUP_ONLY')}>Use group-only instead</Button>
      </div>}
    </section>}
    {postingReason && <p role="alert" className="text-sm text-negative">{postingReason} Your draft is preserved.
      <button type="button" className="ml-1 underline" onClick={retryCapabilities}>Retry capabilities</button></p>}
    {blocked && !operation.busy && <p className="text-sm text-muted">Resolve the saved financial operation shown above before posting a new one.</p>}
  </>
  const postDisabled = blocked || Boolean(postingReason) || !previewReady || !privateReady
  const postLabel = operation.busy ? 'Posting…' : kind === 'BUSINESS' ? 'Post work expense' : 'Post expense'
  const openReview = handleSubmit(() => setReviewOpen(true), (invalid) => {
    if (invalid.split || invalid.participants) setSplitOpen(true)
  })

  return <form data-financial-form="true" data-dirty={isDirty || linked} className="grid min-h-[calc(100dvh-12rem)] gap-6 pb-28 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pb-0" noValidate onSubmit={(event) => {
    if (splitOpen) { event.preventDefault(); return }
    if (!reviewOpen && !window.matchMedia('(min-width: 1024px)').matches) void openReview(event)
    else void handleSubmit(submit)(event)
  }}>
    <Card className="space-y-4 p-5 sm:p-6">
      {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
      {postingReason && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{postingReason} Your draft is preserved.</p>}
      <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
        {kind === 'BUSINESS'
          ? <>You are the claimant: record only work costs you paid yourself. The business will owe you the full amount.</>
          : <>You are the payer: record only what you paid yourself. Another member cannot be entered as the payer.</>}
        {' '}{linked ? 'Your chosen private posting is included atomically; nothing is posted if it fails.'
          : 'Group-only recording does not move a personal account or change personal reports.'}
      </p>
      <Input label="Amount (INR)" inputMode="decimal" required autoComplete="off" {...register('amount')} error={errors.amount?.message} />
      <Textarea label="Description" required maxLength={500} {...register('description')} error={errors.description?.message} className="min-h-20" />
      <Input label="Date" type="date" required {...register('transactionDate')} error={errors.transactionDate?.message} />
      {kind === 'BUSINESS' && <p className="rounded-xl bg-canvas p-3 text-sm">Employee paid: you. The business owes you the full amount.</p>}
      <CategoryField userId={userId} group={group} value={values.groupCategoryId} error={errors.groupCategoryId?.message}
        onChange={(id) => setValue('groupCategoryId', id, { shouldValidate: true, shouldDirty: true })} />
      {kind === 'SHARED' && <>
        <button type="button" onClick={() => setSplitOpen(true)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line p-4 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          <span><span className="block font-semibold">Split expense</span>
            <span className="text-sm text-muted">{splitMethodLabels[values.method]} · {selectedParticipants(values).length} selected</span></span>
          <span className="text-sm font-semibold text-brand">Edit</span>
        </button>
        {errors.split?.message && <p role="alert" className="text-sm text-negative">{errors.split.message}</p>}
        <Modal open={splitOpen} onClose={() => setSplitOpen(false)} title="Split expense"
          footer={<Button onClick={() => setSplitOpen(false)}>Done</Button>}>
          <ParticipantPicker form={form} values={{ ...values, participants: values.participants ?? [] }} members={members} me={me}
            userId={userId} groupId={group.id} error={errors.split?.message} />
        </Modal>
      </>}
      {(personalEnabled || linked) && <details className="rounded-xl border border-line p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">Your private ledger (optional)</summary>
        <div className="space-y-4">
        <Select label="Personal posting" value={privateChoice} onChange={(event) => setPrivateChoice(event.target.value)}>
          <option value="GROUP_ONLY">Group-only — no personal account movement</option>
          <option value="LINKED" disabled={!personalEnabled}>Link my personal account</option>
        </Select>
        {linked && <>
          <p className="text-sm text-muted">Only you can see these choices. Group and private postings succeed together; choose group-only explicitly if you do not want to link.</p>
          {!personalEnabled && <p role="alert" className="text-sm text-negative">Private linking is unavailable. Retry or explicitly select group-only; your choices remain in the draft.</p>}
          {!previewReady && <p className="text-sm text-muted">Complete the group expense to choose the required private accounts.</p>}
          {optionsPending && <SkeletonLoader label="Loading your private accounts" className="h-20 w-full" />}
          {optionsError && <p role="alert" className="text-sm text-negative">Your private options could not be loaded.
            <button type="button" className="ml-1 underline" onClick={() => { void money.refetch(); void person.refetch(); void personalCategories.refetch() }}>Retry</button>
          </p>}
          {personalEnabled && previewReady && !optionsPending && !optionsError && <>
            <PagedOptionSelect label="Your active money account" value={moneyAccountId} onChange={setMoneyAccountId}
              query={(params) => privateOptionPage(userId, 'MONEY', params)} itemLabel={(account) => account.name} emptyLabel="Choose your account" />
            {needsCategory && <PagedOptionSelect label="Your private expense category" value={expenseCategoryId}
              onChange={setExpenseCategoryId} query={(params) => privateOptionPage(userId, 'CATEGORY', params)}
              itemLabel={(category) => category.name} emptyLabel="Choose your category" />}
            {parties.length > 50 ? <p role="alert" className="text-sm text-negative">Private linking supports at most 50 counterparties. Choose group-only or reduce the split.</p>
              : <PrivatePartyAccounts userId={userId} parties={parties} selections={partyAccounts} person={person}
                onChange={(key, value) => setPartyAccounts((existing) => ({ ...existing, [key]: value }))} />}
            {(money.data ?? []).length === 0 && <p className="text-sm text-muted">Create an active MONEY account in <Link className="font-semibold text-brand" to="/accounts">Accounts</Link> before linking.</p>}
            {needsCategory && (personalCategories.data ?? []).length === 0 && <p className="text-sm text-muted">Create an expense category in <Link className="font-semibold text-brand" to="/categories">Categories</Link> before linking.</p>}
          </>}
        </>}
        </div>
      </details>}
    </Card>
    <div className="hidden space-y-4 lg:sticky lg:top-6 lg:block lg:self-start">
      {review}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="flex-1" disabled={postDisabled}>{postLabel}</Button>
        <Link to={returnTo} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">Cancel</Link>
      </div>
    </div>
    <div className="fixed inset-x-0 z-30 border-t border-line bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-panel lg:hidden"
      style={{ bottom: `${keyboardOffset}px` }}>
      <Button className="w-full" disabled={operation.busy} onClick={() => void openReview()}>
        {operation.busy ? 'Posting…' : 'Review expense'}
      </Button>
    </div>
    <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review expense"
      footerClassName="sticky bottom-0 z-10 bg-white pb-[max(1rem,env(safe-area-inset-bottom))]"
      footer={<><Button variant="secondary" onClick={() => setReviewOpen(false)}>Back to form</Button>
        <Button type="submit" disabled={postDisabled}>{postLabel}</Button></>}>
      <div className="space-y-4">{review}</div>
    </Modal>
  </form>
}

function Unavailable({ group, description }) {
  return <Card><EmptyState icon={ReceiptText} title="You can't add expenses here" description={description}
    action={<Link to={group ? `/groups/${group.id}` : '/groups'} className="font-semibold text-brand hover:text-brand-dark">Back to group</Link>} /></Card>
}

function CreateExpense({ userId, groupId, returnTo }) {
  const navigate = useNavigate()
  const group = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  const shared = group.data?.type === 'SHARED_EXPENSES'
  const members = useQuery({ ...groupExpenseQueries.activeMembers(userId, groupId), enabled: shared && group.data?.myMembership.status === 'ACTIVE' })
  const needsSecondPage = shared && members.data?.totalPages === 2 && members.data.totalElements <= MAX_PARTICIPANTS
  const secondMembers = useQuery({ ...groupExpenseQueries.activeMembers(userId, groupId, { page: 1 }), enabled: Boolean(needsSecondPage) })
  const categories = useQuery({ ...groupExpenseQueries.categories(userId, groupId), enabled: group.data?.myMembership.status === 'ACTIVE' })
  const title = group.data?.type === 'BUSINESS_EXPENSES' ? 'Add work expense' : 'Add shared expense'
  const header = <><Link to={returnTo} className="inline-flex min-h-11 items-center font-semibold text-brand md:hidden">← Back to group</Link>
    <PageHeader eyebrow={group.data ? <Link to={returnTo} className="hover:text-ink">{group.data.name}</Link> : 'Groups'} title={title} /></>
  if (group.isPending || capabilities.isPending) return <div className="space-y-6">{header}<SkeletonLoader label="Loading group" className="h-32 w-full" /></div>
  if (group.isError && !group.data) return <div className="space-y-6">{header}<Unavailable description={groupErrorMessage(group.error)} /></div>
  const data = group.data
  let reason = null
  if (data.myMembership.status !== 'ACTIVE') reason = 'Only active members can add expenses. Your past participation is still visible in the group.'
  else if (data.status !== 'ACTIVE') reason = 'This group is archived. Nothing new can be added until the owner restores it.'
  else if (capabilities.isError) reason = 'Could not verify whether recording expenses is available.'
  else if (!expensePostingEnabled(capabilities.data, data)) reason = 'Recording expenses in this kind of group is not available right now.'
  const active = data.myMembership.status === 'ACTIVE'
  const loading = active && ((shared && members.isPending) || (needsSecondPage && secondMembers.isPending) || categories.isPending)
  const failed = (shared && members.isError && !members.data) || (needsSecondPage && secondMembers.isError && !secondMembers.data)
    || (categories.isError && !categories.data)
  return <div className="space-y-6">
    {header}
    <PendingTransaction operation={operation} onRetrySuccess={(ack, item) => {
      if (item.kind === 'group-expense-create' && item.groupId === String(groupId) && ack.resourceType === 'GROUP_EXPENSE') {
        navigate(`/groups/${groupId}/expenses/${ack.resourceId}`, { replace: true, state: { groupExpensePosted: true } })
      }
    }} />
    {reason && !active && (shared ? !members.data : !categories.data) ? <Unavailable group={data} description={reason} />
      : loading ? <SkeletonLoader label="Loading members and categories" className="h-64 w-full" />
        : failed ? <Card><EmptyState icon={ReceiptText} title="Unable to load the form" description="Members or categories could not be loaded."
          action={<Button variant="secondary" onClick={() => { void members.refetch(); if (needsSecondPage) void secondMembers.refetch(); void categories.refetch() }}>Retry</Button>} /></Card>
          : <>
            {shared && members.data.totalElements > MAX_PARTICIPANTS && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">Choose participants using search or the member pages.</p>}
            <ExpenseForm userId={userId} group={data} members={shared
              ? [...members.data.items, ...(needsSecondPage ? secondMembers.data.items : [])] : noMembers}
              memberTotal={shared ? members.data.totalElements : 0} operation={operation}
              personalEnabled={!capabilities.isError && capabilities.data?.groupPersonalProjection === true}
              postingReason={reason} retryCapabilities={() => void capabilities.refetch()} returnTo={returnTo} />
          </>}
  </div>
}

function GroupExpenseCreatePage() {
  const { groupId } = useParams()
  const location = useLocation()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null) return <div className="space-y-6"><PageHeader title="Add expense" /><Unavailable description="This group does not exist or you are not a member." /></div>
  const tab = new URLSearchParams(location.search).get('tab')
  const returnTo = `/groups/${id}${['activity', 'balances', 'expenses', 'members', 'settings'].includes(tab) ? `?tab=${tab}` : ''}`
  return <CreateExpense key={id} userId={userId} groupId={id} returnTo={returnTo} />
}

export default GroupExpenseCreatePage
