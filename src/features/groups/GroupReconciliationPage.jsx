import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { History, RefreshCw, Wallet } from 'lucide-react'
import { getGroupSettlement, getGroupSettlementCompensation } from '../../api/groupSettlement.api.js'
import { getProjectionSettlementSource } from '../../api/groupProjection.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Select from '../../components/common/Select.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { groupProjectionQueries, groupProjectionKeys } from './groupProjectionQueries.js'
import { groupErrorMessage, groupQueries } from './groupRules.js'
import { privateOptionPage, privateOptions } from './groupPrivateOptions.js'
import PrivatePartyAccounts from './PrivatePartyAccounts.jsx'
import PagedOptionSelect from './PagedOptionSelect.jsx'

const pageSize = 20
const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />
const privateAccountKey = (kind, membershipId) => `${kind}:${membershipId ?? ''}`
const projectionEnabled = (capabilities) => capabilities?.groupPersonalProjection === true
const isZeroAmount = (value) => /^0(?:\.0{1,2})?$/.test(String(value))

function sourceText(item, group, expense, settlement, compensation) {
  if (item.sourceKind === 'EXPENSE' && expense) return `${expense.expenseKind === 'BUSINESS' ? 'Work expense' : 'Shared expense'}: ${expense.description}`
  if (item.sourceKind === 'SETTLEMENT' && settlement) {
    return `${group?.type === 'BUSINESS_EXPENSES' ? 'Confirmed reimbursement' : 'Confirmed payment'} · ${settlement.transactionDate}`
  }
  if (item.sourceKind === 'COMPENSATION' && compensation) return `Correction to confirmed payment #${compensation.settlementId}`
  return item.sourceKind === 'EXPENSE' ? `Group expense #${item.sourceId}`
    : item.sourceKind === 'SETTLEMENT' ? `Confirmed receipt #${item.sourceId}` : `Payment correction #${item.sourceId}`
}

function sourceHref(item, settlement, compensation) {
  if (item.sourceKind === 'EXPENSE') return `/groups/${item.groupId}/expenses/${item.sourceId}`
  if (item.sourceKind === 'SETTLEMENT' && settlement) return `/groups/${item.groupId}/settlements/${settlement.id}`
  if (item.sourceKind === 'COMPENSATION' && compensation) return `/groups/${item.groupId}/settlements/${compensation.settlementId}`
  return `/groups/${item.groupId}`
}

function mapParties(item, group, expense, settlement) {
  if (!group?.myMembership) return []
  if (item.sourceKind === 'EXPENSE' && expense) {
    if (expense.expenseKind === 'BUSINESS') {
      const businessId = expense.businessClaim?.business?.businessEntityId
      return businessId ? [{ partyKind: 'BUSINESS', membershipId: null, key: privateAccountKey('BUSINESS', null),
        label: `${expense.businessClaim.business.name} (business)` }] : []
    }
    const mine = String(group.myMembership.id)
    if (String(expense.authorMembershipId) === mine) {
      return expense.allocations.filter((allocation) => allocation.membershipId !== mine && !isZeroAmount(allocation.amount))
        .map((allocation) => ({ partyKind: 'MEMBER', membershipId: allocation.membershipId,
          key: privateAccountKey('MEMBER', allocation.membershipId),
          label: `${allocation.member.displayName || `@${allocation.member.username}`} (group member)` }))
    }
    const own = expense.allocations.find((allocation) => allocation.membershipId === mine)
    if (!own || isZeroAmount(own.amount)) return []
    return [{ partyKind: 'MEMBER', membershipId: expense.authorMembershipId,
      key: privateAccountKey('MEMBER', expense.authorMembershipId),
      label: `${expense.author.displayName || `@${expense.author.username}`} (payer)` }]
  }
  if ((item.sourceKind === 'SETTLEMENT' || item.sourceKind === 'COMPENSATION') && settlement?.receipt) {
    const { debtor, creditor } = settlement.receipt
    const ownMembership = String(group.myMembership.id)
    const other = debtor?.membershipId === ownMembership ? creditor : debtor
    if (other?.kind === 'BUSINESS') {
      return [{ partyKind: 'BUSINESS', membershipId: null, key: privateAccountKey('BUSINESS', null),
        label: `${other.name} (business)` }]
    }
    if (other?.membershipId) {
      return [{ partyKind: 'MEMBER', membershipId: other.membershipId,
        key: privateAccountKey('MEMBER', other.membershipId),
        label: `${other.displayName || `@${other.username}`} (counterparty)` }]
    }
  }
  return []
}

function Preview({ query, request, sourceRevision, options, linkedSource }) {
  if (!request) return <p className="text-sm text-muted">Choose your private accounts and category to request an exact preview from the server.</p>
  if (query.isPending || query.isFetching) return <p role="status" className="text-sm text-muted">Getting the latest private-ledger preview…</p>
  if (query.isError) return <div role="alert" className="space-y-2 text-sm text-negative">
    <p>{groupErrorMessage(query.error)}</p>
    <p>No private posting has been accepted. Review the current source and retry, or leave it group-only for now.</p>
  </div>
  const preview = query.data
  if (preview.sourceRevision !== sourceRevision) return <p role="alert" className="text-sm text-negative">
    The source changed after preview. Reload it and review the new private effects before accepting.
  </p>
  const accountName = (id) => options.find((account) => account.id === id)?.name ?? `Private account #${id}`
  const moneyId = request.moneyAccountId
  return <div className="space-y-3 text-sm">
    <p className="font-medium">Linked source: {linkedSource}</p>
    <p>This server-calculated preview changes only your private ledger; it does not change the group record or another member's books.</p>
    {preview.sourceKind === 'EXPENSE' && <p><span className="text-muted">Your personal expense:</span> {amountOf(preview.expenseAmount)}</p>}
    {moneyId && <p><span className="text-muted">Movement in {accountName(moneyId)}:</span> {amountOf(preview.moneyChange)}</p>}
    {preview.privateEffects.filter((effect) => effect.accountId !== moneyId).length > 0 && <div>
      <p className="font-medium">Private account effects</p>
      <ul className="mt-1 space-y-1">
        {preview.privateEffects.filter((effect) => effect.accountId !== moneyId).map((effect, index) => <li key={`${effect.accountId}:${index}`} className="flex flex-wrap justify-between gap-2">
          <span>{accountName(effect.accountId)}{options.find((account) => account.id === effect.accountId)?.accountGroup === 'PERSON'
            ? effect.change.startsWith('-') ? ' · payable' : ' · receivable' : ''}</span>
          <span className="font-semibold">{amountOf(effect.change)}</span>
        </li>)}
      </ul>
    </div>}
    {preview.notices.map((notice) => <p key={notice} className="text-muted">{notice}</p>)}
  </div>
}

function ProjectionEditor({ userId, item, group, expense, settlement, compensation, operation, refresh }) {
  const client = useQueryClient()
  const [mode, setMode] = useState('')
  const [moneyAccountId, setMoneyAccountId] = useState('')
  const [expenseCategoryId, setExpenseCategoryId] = useState('')
  const [partyAccounts, setPartyAccounts] = useState({})
  const [showEditor, setShowEditor] = useState(item.state !== 'CURRENT'
    && (item.sourceKind !== 'COMPENSATION' || item.projectionRevision != null))
  const [createError, setCreateError] = useState(null)
  const [notice, setNotice] = useState(null)
  const sourceKind = item.sourceKind
  const isExpense = sourceKind === 'EXPENSE'
  const isCompensation = sourceKind === 'COMPENSATION'
  const mine = group?.myMembership
  const business = group?.type === 'BUSINESS_EXPENSES'
  const payer = isExpense && !business && String(expense?.authorMembershipId) === String(mine?.id)
  const ownShare = isExpense && !business
    ? expense?.allocations.find((allocation) => allocation.membershipId === String(mine?.id))?.amount ?? '0.00'
    : '0.00'
  const needsMoney = isExpense ? payer || (business && mode === 'PAYER_LINKED') : true
  const needsCategory = isExpense && !business && !isZeroAmount(ownShare)
  const parties = useMemo(() => mapParties(item, group, expense, settlement),
    [item, group, expense, settlement])
  const sourceReady = isExpense ? Boolean(expense && group)
    : Boolean(settlement?.receipt && group && (!isCompensation || compensation))
  const options = privateOptions(userId, showEditor && sourceReady, item.groupId, {
    money: needsMoney, person: parties.length > 0, category: needsCategory,
  })
  const money = useQuery(options.money)
  const person = useQuery(options.person)
  const categories = useQuery(options.categories)
  const projectionRevision = item.projectionRevision
  const sourceRevision = isExpense ? expense?.revision : isCompensation ? compensation?.revision : 0
  const receiptRevision = settlement?.compensationHead?.revision

  const request = useMemo(() => {
    if (!showEditor || !sourceReady || (isExpense && sourceRevision == null)) return null
    if (isExpense) {
      const selectedMode = business ? mode : payer ? 'PAYER_LINKED' : 'PARTICIPANT_SHARE'
      if (!selectedMode) return null
      if (!business && payer && !moneyAccountId) return null
      if (business && selectedMode === 'PAYER_LINKED' && !moneyAccountId) return null
      if (needsCategory && !expenseCategoryId) return null
      if (parties.some((party) => !partyAccounts[party.key])) return null
      return {
        expectedSourceRevision: sourceRevision, expectedProjectionRevision: projectionRevision,
        mode: selectedMode,
        ...(expenseCategoryId ? { expenseCategoryId } : {}),
        ...(moneyAccountId ? { moneyAccountId } : {}),
        partyMappings: parties.map((party) => ({
          partyKind: party.partyKind, ...(party.membershipId ? { membershipId: party.membershipId } : {}),
          personAccountId: partyAccounts[party.key],
        })),
      }
    }
    if (!settlement?.receipt || receiptRevision == null || !moneyAccountId || parties.some((party) => !partyAccounts[party.key])) return null
    return {
      expectedSourceRevision: sourceRevision, expectedProjectionRevision: projectionRevision,
      expectedReceiptRevision: receiptRevision, moneyAccountId,
      partyMappings: parties.map((party) => ({
        partyKind: party.partyKind, ...(party.membershipId ? { membershipId: party.membershipId } : {}),
        personAccountId: partyAccounts[party.key],
      })),
    }
  }, [showEditor, sourceReady, isExpense, sourceRevision, projectionRevision, business, payer, mode, moneyAccountId,
    needsCategory, expenseCategoryId, parties, partyAccounts, settlement?.receipt, receiptRevision])
  const preview = useQuery({
    ...(isExpense
      ? groupProjectionQueries.expensePreview(userId, item.sourceId, request)
      : isCompensation ? groupProjectionQueries.compensationPreview(userId, item.sourceId, request)
        : groupProjectionQueries.settlementPreview(userId, item.sourceId, request)),
    enabled: Boolean(request),
  })
  const currentPreview = Boolean(request && preview.data && !preview.isFetching && !preview.isError
    && preview.data.sourceRevision === sourceRevision)
  const optionsPending = showEditor && ((needsMoney && money.isPending) || (parties.length > 0 && person.isPending)
    || (needsCategory && categories.isPending))
  const optionsError = showEditor && ((needsMoney && money.isError) || (parties.length > 0 && person.isError)
    || (needsCategory && categories.isError))
  const blocked = operation.busy || Boolean((operation.pending && !operation.pending.definitive) || operation.storageError)
  const receiptSettled = !isExpense && settlement?.state === 'CONFIRMED'
  const canOpen = sourceReady && (isExpense || receiptSettled)

  async function accept() {
    if (!request || !currentPreview || blocked) return
    setNotice(null)
    try {
      await operation.run({
        kind: isExpense ? 'group-projection-expense' : isCompensation ? 'group-projection-compensation' : 'group-projection-settlement',
        groupId: String(item.groupId),
        ...(isExpense ? { expenseId: String(item.sourceId) }
          : isCompensation ? { compensationId: String(item.sourceId) } : { receiptId: String(item.sourceId) }),
        payload: request,
      })
      setShowEditor(false)
      setNotice('Private reconciliation recorded. The confirmed group record remains unchanged.')
      await client.invalidateQueries({ queryKey: groupProjectionKeys.all(userId) })
    } catch (error) {
      setNotice(null)
      if (error.errorCode === 'PROJECTION_STALE' || error.status === 409) {
        await Promise.all([refresh(), ...(needsMoney ? [money.refetch()] : []),
          ...(parties.length > 0 ? [person.refetch()] : []), ...(needsCategory ? [categories.refetch()] : [])])
      }
      setCreateError(error.message || 'The private reconciliation was not accepted.')
    }
  }

  if (!canOpen) return <p className="text-sm text-muted">
    {isExpense ? 'This expense does not currently have a full source view available for private reconciliation.'
      : 'Only a confirmed receipt can be linked to a personal ledger.'}
  </p>
  if (item.state === 'CURRENT' && (isCompensation || item.acceptedSourceRevision === item.latestSourceRevision)
      && !(item.pendingItems ?? []).some((pending) => pending.kind === 'COMPENSATION' && pending.status !== 'ACCEPTED')) {
    return <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">
      Your private projection is current for this source. Group balances and private account reconciliation remain separate.
    </p>
  }
  if (isCompensation && item.projectionRevision == null) return <p className="text-sm text-muted">
    First link the original confirmed receipt in your private backlog. Its preview includes any corrections already confirmed.
  </p>
  return <div className="space-y-4">
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">{notice}</p>}
    {item.state === 'REVIEW_REQUIRED' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      This source changed after your last accepted projection. Review the latest source and your private adjustment; earlier accepted entries remain in your ledger.
    </p>}
    {sourceKind === 'SETTLEMENT' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      The group receipt is already confirmed. This separate action records only your side in your private ledger; it does not confirm or change the group payment.
      {group.type === 'BUSINESS_EXPENSES' && ' Business reimbursement is not personal income or a second expense.'}
    </p>}
    {isCompensation && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      This confirmed correction changes only your own private side when accepted. The original group receipt remains unchanged.
    </p>}
    {sourceKind === 'EXPENSE' && business && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      The business claim stays in the group. Your personal expense is zero; optionally link the payment or record only the private receivable.
    </p>}
    {showEditor ? <div className="space-y-4 rounded-xl border border-line p-4">
      <h3 className="font-semibold">Your private projection</h3>
      {optionsPending && <SkeletonLoader label="Loading your private accounts and categories" className="h-20 w-full" />}
      {optionsError && <p role="alert" className="text-sm text-negative">
        Your private account or category options could not be loaded. No group or private ledger was changed.
        <button type="button" className="ml-1 underline" onClick={() => { void money.refetch(); void person.refetch(); void categories.refetch() }}>Retry</button>
      </p>}
      {!optionsPending && !optionsError && <>
        {isExpense && business && <Select label="How should this claim appear in your private books?" value={mode}
          onChange={(event) => { setMode(event.target.value); setMoneyAccountId('') }}>
          <option value="">Choose an option</option>
          <option value="PAYER_LINKED">Link the personal payment and business receivable</option>
          <option value="BUSINESS_RECEIVABLE_ONLY">Record only the business receivable</option>
        </Select>}
        {needsMoney && <PagedOptionSelect label="Your active money account" value={moneyAccountId}
          onChange={setMoneyAccountId} query={(params) => privateOptionPage(userId, 'MONEY', params)}
          itemLabel={(account) => account.name} emptyLabel="Choose your account" />}
        {isExpense && !business && needsCategory && <PagedOptionSelect label="Your private expense category" value={expenseCategoryId}
          onChange={setExpenseCategoryId} query={(params) => privateOptionPage(userId, 'CATEGORY', params)}
          itemLabel={(category) => category.name} emptyLabel="Choose your category" />}
        {needsCategory && categories.data?.length === 0 && <p className="text-sm text-muted">
          Create an expense category in <Link className="font-semibold text-brand" to="/categories">Categories</Link> before accepting this private projection.
        </p>}
        {needsMoney && money.data?.length === 0 && <p className="text-sm text-muted">
          Create a money account in <Link className="font-semibold text-brand" to="/accounts">Accounts</Link> before linking a payment.
        </p>}
        <PrivatePartyAccounts userId={userId} parties={parties} selections={partyAccounts} person={person}
          onChange={(key, value) => setPartyAccounts((current) => ({ ...current, [key]: value }))} />
        <section aria-label="Private preview" className="space-y-3 rounded-xl bg-canvas p-4">
          <h4 className="font-semibold">Server preview</h4>
          <Preview query={preview} request={request} sourceRevision={sourceRevision}
            options={[...(money.data ?? []), ...(person.data ?? [])]} linkedSource={sourceText(item, group, expense, settlement, compensation)} />
        </section>
        {createError && <p role="alert" className="text-sm text-negative">{createError}</p>}
        <div className="flex flex-wrap gap-2">
          <Button className="w-full sm:w-auto" disabled={!currentPreview || blocked} onClick={() => void accept()}>
            {operation.busy ? 'Saving privately…' : 'Accept private projection'}
          </Button>
          <Button variant="secondary" disabled={blocked} onClick={() => { setShowEditor(false); setCreateError(null) }}>Keep group-only for now</Button>
          <Button variant="secondary" disabled={optionsPending} onClick={() => {
            void refresh()
            void preview.refetch()
            if (needsMoney) void money.refetch()
            if (parties.length > 0) void person.refetch()
            if (needsCategory) void categories.refetch()
          }}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh source and options
          </Button>
        </div>
      </>}
    </div> : <Button variant="secondary" onClick={() => setShowEditor(true)}>
      <Wallet size={16} aria-hidden="true" /> Review private account effects
    </Button>}
  </div>
}

function ReconciliationDetails({ userId, item, operation, refreshBacklog }) {
  const group = useQuery({ ...groupQueries.detail(userId, item.groupId), enabled: Boolean(item.groupId) })
  const expense = useQuery({
    ...groupExpenseQueries.detail(userId, item.groupId, item.sourceId),
    enabled: item.sourceKind === 'EXPENSE',
  })
  const settlementLookup = useQuery({
    queryKey: ['groups', String(userId), 'receipt-lookup', String(item.groupId), String(item.sourceId)],
    queryFn: async ({ signal }) => {
      const source = await getProjectionSettlementSource(item.sourceId, { signal })
      if (source.groupId !== item.groupId) throw new Error('The receipt belongs to a different group.')
      return getGroupSettlement(source.groupId, source.settlementId, { signal })
    },
    enabled: item.sourceKind === 'SETTLEMENT',
    retry: 1,
  })
  const settlement = settlementLookup.data
  const compensation = useQuery({
    queryKey: ['groups', String(userId), 'compensation', String(item.groupId), String(item.sourceId)],
    queryFn: ({ signal }) => getGroupSettlementCompensation(item.groupId, item.sourceId, { signal }),
    enabled: item.sourceKind === 'COMPENSATION',
    retry: 1,
  })
  const compensationSettlement = useQuery({
    queryKey: ['groups', String(userId), 'compensation-settlement', String(item.groupId), String(compensation.data?.settlementId)],
    queryFn: ({ signal }) => getGroupSettlement(item.groupId, compensation.data.settlementId, { signal }),
    enabled: item.sourceKind === 'COMPENSATION' && Boolean(compensation.data?.settlementId),
    retry: 1,
  })
  const sourceSettlement = item.sourceKind === 'COMPENSATION' ? compensationSettlement.data : settlement
  const loading = group.isPending || (item.sourceKind === 'EXPENSE' && expense.isPending)
    || (item.sourceKind === 'SETTLEMENT' && settlementLookup.isPending)
    || (item.sourceKind === 'COMPENSATION' && (compensation.isPending || (compensation.data && compensationSettlement.isPending)))
  const source = item.sourceKind === 'EXPENSE' ? expense.data : sourceSettlement
  const href = sourceHref(item, sourceSettlement, compensation.data)
  const sourceError = expense.error ?? settlementLookup.error ?? compensation.error ?? compensationSettlement.error ?? group.error
  const retrySource = () => Promise.all([
    group.refetch(),
    ...(item.sourceKind === 'EXPENSE' ? [expense.refetch()] : []),
    ...(item.sourceKind === 'SETTLEMENT' ? [settlementLookup.refetch()] : []),
    ...(item.sourceKind === 'COMPENSATION' ? [compensation.refetch()] : []),
    ...(item.sourceKind === 'COMPENSATION' && compensation.data ? [compensationSettlement.refetch()] : []),
  ])
  return <div className="space-y-3">
    {loading && <SkeletonLoader label="Loading source details" className="h-16 w-full" />}
    {!loading && sourceError && <div role="alert" className="space-y-2 text-sm text-negative">
      <p>Source details could not be loaded. {groupErrorMessage(sourceError)}</p>
      {settlementLookup.isError && <p>Receipt lookup requires the updated backend and access as a receipt party.</p>}
      <Button variant="secondary" onClick={() => void retrySource()}>Retry source details</Button>
    </div>}
    {!loading && source && group.data && <>
      <p className="text-sm text-muted">{sourceText(item, group.data, expense.data, settlement, compensation.data)} · {group.data.name}</p>
      <Link className="inline-block font-semibold text-brand hover:text-brand-dark" to={href}>Open group source</Link>
      {item.sourceKind === 'SETTLEMENT' && settlement.receipt?.allocations?.some((line) => line.expenseId) && <div className="flex flex-wrap gap-3 text-sm">
        {settlement.receipt.allocations.filter((line) => line.expenseId).map((line) => <Link key={line.line}
          className="font-semibold text-brand hover:text-brand-dark" to={`/groups/${item.groupId}/expenses/${line.expenseId}`}>
          Related expense #{line.expenseId}
        </Link>)}
      </div>}
      <ProjectionEditor userId={userId} item={item} group={group.data} expense={expense.data} settlement={sourceSettlement}
        compensation={compensation.data}
        operation={operation} refresh={async () => {
          await Promise.all([
            group.refetch(),
            ...(item.sourceKind === 'EXPENSE' ? [expense.refetch()] : []),
            ...(item.sourceKind === 'SETTLEMENT' ? [settlementLookup.refetch()] : []),
            ...(item.sourceKind === 'COMPENSATION' ? [compensation.refetch(), compensationSettlement.refetch()] : []),
            refreshBacklog(),
          ])
        }} />
    </>}
  </div>
}

function ReconciliationEntry({ userId, item, operation, refreshBacklog }) {
  const [showDetails, setShowDetails] = useState(false)
  const stateLabel = item.state === 'CURRENT' ? 'Private projection current'
      : item.state === 'REVIEW_REQUIRED' ? 'Private review needed'
        : item.state === 'AWAITING_ACCOUNT' ? 'Waiting for your account choice' : 'Not yet linked to your private ledger'
  return <li className="space-y-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-ink">{item.sourceLabel ?? sourceText(item)}</p>
        <p className="mt-1 text-sm text-muted">{item.groupName ?? `Group #${item.groupId}`}</p>
        <p className="mt-1 text-sm text-muted">{stateLabel}</p>
      </div>
      <Badge variant={item.state === 'CURRENT' ? 'positive' : item.state === 'REVIEW_REQUIRED' ? 'negative' : 'neutral'}>
        {item.state.replaceAll('_', ' ')}
      </Badge>
    </div>
    <details className="text-sm text-muted">
      <summary className="cursor-pointer">Revision history</summary>
      <p>Accepted revision: {item.acceptedSourceRevision ?? 'none'} · Current group revision: {item.latestSourceRevision ?? 'unknown'}</p>
      <ul>{item.pendingItems.map((event) => <li key={`${event.kind}:${event.sourceRevision}`}>
        {event.kind.replaceAll('_', ' ')} · revision {event.sourceRevision} · {event.status.replaceAll('_', ' ')}
        {event.privateError ? ` · ${event.privateError}` : ''}
      </li>)}</ul>
    </details>
    {!showDetails && <Button variant="secondary" onClick={() => setShowDetails(true)}>
      <Wallet size={16} aria-hidden="true" /> Review source and private account effects
    </Button>}
    {showDetails && <ReconciliationDetails userId={userId} item={item} operation={operation} refreshBacklog={refreshBacklog} />}
  </li>
}

function ReconciliationList({ userId, operation }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupProjectionQueries.list(userId, { page, size: pageSize }))
  const items = query.data?.items ?? []
  if (query.isPending) return <SkeletonLoader label="Loading reconciliation backlog" className="h-40 w-full" />
  if (query.isError && !query.data) return <Card className="space-y-3 p-5">
    <p role="alert" className="text-sm text-negative">{groupErrorMessage(query.error)}</p>
    <Button variant="secondary" onClick={() => void query.refetch()}>Retry</Button>
  </Card>
  if (items.length === 0) return <Card><EmptyState icon={History} title="Nothing to reconcile"
    description="Group expenses, confirmed receipts and corrections that need your private review will appear here. Group-only records stay valid." /></Card>
  return <Card>
    {query.isError && <p role="alert" className="border-b border-line p-4 text-sm text-negative">Could not refresh the backlog; showing the last loaded page.</p>}
    <ul className="divide-y divide-line">{items.map((item) => <ReconciliationEntry
      key={`${item.sourceKind}:${item.sourceId}`} userId={userId} item={item} operation={operation} refreshBacklog={() => query.refetch()} />)}</ul>
    <div className="flex items-center justify-between gap-3 border-t border-line p-4">
      <Button variant="secondary" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Previous</Button>
      <span className="text-sm text-muted">{page + 1} / {Math.max(1, query.data?.totalPages ?? 1)}</span>
      <Button variant="secondary" disabled={page + 1 >= (query.data?.totalPages ?? 1)} onClick={() => setPage((value) => value + 1)}>Next</Button>
    </div>
  </Card>
}

function GroupReconciliationPage() {
  const userId = useAuthStore((state) => state.user?.id)
  const capabilities = useCapabilities()
  const operation = useTransactionOperation()
  if (capabilities.isPending) return <div className="space-y-6"><PageHeader title="Personal reconciliation" /><SkeletonLoader label="Loading capability" className="h-32 w-full" /></div>
  if (!projectionEnabled(capabilities.data)) return <div className="space-y-6">
    <PageHeader title="Personal reconciliation" />
    <Card><EmptyState icon={Wallet} title="Private group linking isn't available"
      description="Your group records continue to work without personal account linking. Nothing has been added to your private ledger."
      action={<Link className="font-semibold text-brand" to="/groups">Back to Groups</Link>} /></Card>
  </div>
  return <div className="space-y-6">
    <PageHeader eyebrow={<Link to="/groups" className="hover:text-ink">Groups</Link>} title="Personal reconciliation"
      description="Review group sources and choose whether to link your own private accounts. Group balances and private ledger balances are separate." />
    <PendingTransaction operation={operation} />
    {operation.cacheError && !operation.pending && <p role="alert" className="text-sm text-negative">{operation.cacheError}</p>}
    <p className="rounded-xl bg-canvas p-4 text-sm text-ink">
      Group-only is always valid. A confirmed group payment is not personally settled in your ledger until you accept a preview that records your own account movement.
      Only your own account and category choices are shown here.
    </p>
    <ReconciliationList userId={userId} operation={operation} />
  </div>
}

export default GroupReconciliationPage
