import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { History, RefreshCw, Wallet } from 'lucide-react'
import { createAccount, listAccounts } from '../../api/account.api.js'
import { listCategories } from '../../api/category.api.js'
import { getGroupSettlement, getGroupSettlementCompensation, listGroupSettlements } from '../../api/groupSettlement.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Select from '../../components/common/Select.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import { accountKeys } from '../accounts/accountKeys.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { groupProjectionQueries, groupProjectionKeys } from './groupProjectionQueries.js'
import { groupErrorMessage, groupQueries } from './groupRules.js'

const pageSize = 20
const accountPageSize = 100
const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />
const privateAccountKey = (kind, membershipId) => `${kind}:${membershipId ?? ''}`
const projectionEnabled = (capabilities) => capabilities?.groupPersonalProjection === true
const isZeroAmount = (value) => /^0(?:\.0{1,2})?$/.test(String(value))

async function loadAll(fetchPage, signal, maxPages = 20) {
  const items = []
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(page, signal)
    items.push(...result.items)
    if (page + 1 >= result.totalPages) return items
  }
  throw new Error('Too many private options to load safely. Narrow the account or category list and retry.')
}

async function findSettlementByReceipt(groupId, receiptId, signal) {
  for (let page = 0; ; page += 1) {
    const result = await listGroupSettlements(groupId, { params: { state: 'CONFIRMED', page, size: 100 }, signal })
    const found = result.items.find((item) => item.receiptId === receiptId)
    if (found) return getGroupSettlement(groupId, found.id, { signal })
    if (page + 1 >= result.totalPages) return null
  }
}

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
  if (item.sourceKind === 'SETTLEMENT' && settlement?.receipt) {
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

function privateOptions(userId, enabled, groupId, needed) {
  const moneyParams = { accountGroup: 'MONEY', status: 'ACTIVE', page: 0, size: accountPageSize, sortBy: 'name', sortDirection: 'asc' }
  const personParams = { accountGroup: 'PERSON', status: 'ACTIVE', page: 0, size: accountPageSize, sortBy: 'name', sortDirection: 'asc' }
  const categoryParams = { type: 'EXPENSE', status: 'ACTIVE', page: 0, size: 100, sortBy: 'name', sortDirection: 'asc' }
  const accountQuery = (params, label, needed) => ({
    queryKey: ['accounts', 'group-projection', String(userId), label, params],
    queryFn: async ({ signal }) => loadAll((page, requestSignal) =>
      listAccounts({ params: { ...params, page }, signal: requestSignal }), signal),
    enabled: enabled && needed, retry: 1,
  })
  return {
    money: accountQuery(moneyParams, 'MONEY', needed.money),
    person: accountQuery(personParams, 'PERSON', needed.person),
    categories: {
      queryKey: ['categories', 'group-projection', String(userId), groupId, categoryParams],
      queryFn: async ({ signal }) => loadAll((page, requestSignal) =>
        listCategories({ params: { ...categoryParams, page }, signal: requestSignal }), signal, 10),
      enabled: enabled && needed.category, retry: 1,
    },
  }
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

function ProjectionEditor({ userId, item, group, expense, settlement, operation, refresh }) {
  const client = useQueryClient()
  const [mode, setMode] = useState('')
  const [moneyAccountId, setMoneyAccountId] = useState('')
  const [expenseCategoryId, setExpenseCategoryId] = useState('')
  const [partyAccounts, setPartyAccounts] = useState({})
  const [showEditor, setShowEditor] = useState(false)
  const [createPerson, setCreatePerson] = useState(false)
  const [creatingPerson, setCreatingPerson] = useState(false)
  const [personName, setPersonName] = useState('')
  const [createError, setCreateError] = useState(null)
  const [notice, setNotice] = useState(null)
  const createPersonLock = useRef(false)
  const sourceKind = item.sourceKind
  const isExpense = sourceKind === 'EXPENSE'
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
  const sourceReady = isExpense ? Boolean(expense && group) : Boolean(settlement?.receipt && group)
  const options = privateOptions(userId, showEditor && sourceReady, item.groupId, {
    money: needsMoney, person: parties.length > 0, category: needsCategory,
  })
  const money = useQuery(options.money)
  const person = useQuery(options.person)
  const categories = useQuery(options.categories)
  const projectionRevision = item.projectionRevision
  const sourceRevision = isExpense ? expense?.revision : 0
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
      expectedSourceRevision: 0, expectedProjectionRevision: projectionRevision,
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
  const receiptSettled = sourceKind === 'SETTLEMENT' && settlement?.state === 'CONFIRMED'
  const canOpen = sourceReady && (isExpense || receiptSettled)

  async function createPersonAccount() {
    if (createPersonLock.current) return
    const label = personName.trim()
    if (!label) { setCreateError('Enter a private label for this PERSON account.'); return }
    createPersonLock.current = true
    setCreatingPerson(true)
    setCreateError(null)
    try {
      await createAccount({ name: label, accountGroup: 'PERSON', openingBalance: '0', description: 'Private identity mapping for a group reconciliation' })
      await client.invalidateQueries({ queryKey: accountKeys.all })
      await person.refetch()
      setPersonName('')
      setCreatePerson(false)
    } catch (error) {
      await person.refetch()
      setCreateError(!error.status || error.status >= 500
        ? 'The result of creating this private account is unknown. Refresh your PERSON accounts before trying again.'
        : error.message || 'The private PERSON account could not be created.')
    } finally {
      createPersonLock.current = false
      setCreatingPerson(false)
    }
  }

  async function accept() {
    if (!request || !currentPreview || blocked) return
    setNotice(null)
    try {
      await operation.run({
        kind: isExpense ? 'group-projection-expense' : 'group-projection-settlement',
        groupId: String(item.groupId),
        ...(isExpense ? { expenseId: String(item.sourceId) } : { receiptId: String(item.sourceId) }),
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
  if (item.state === 'CURRENT' && item.acceptedSourceRevision === item.latestSourceRevision
      && !(item.pendingItems ?? []).some((pending) => pending.kind === 'COMPENSATION' && pending.status !== 'ACCEPTED')) {
    return <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">
      Your private projection is current for this source. Group balances and private account reconciliation remain separate.
    </p>
  }
  return <div className="space-y-4">
    {notice && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">{notice}</p>}
    {item.state === 'REVIEW_REQUIRED' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      This source changed after your last accepted projection. Review the latest source and your private adjustment; earlier accepted entries remain in your ledger.
    </p>}
    {sourceKind === 'SETTLEMENT' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      The group receipt is already confirmed. This separate action records only your side in your private ledger; it does not confirm or change the group payment.
      {group.type === 'BUSINESS_EXPENSES' && ' Business reimbursement is not personal income or a second expense.'}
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
        {needsMoney && <Select label="Your active money account" value={moneyAccountId}
          onChange={(event) => setMoneyAccountId(event.target.value)}>
          <option value="">Choose your account</option>
          {moneyAccountId && !(money.data ?? []).some((account) => account.id === moneyAccountId)
            && <option value={moneyAccountId}>Selected account #{moneyAccountId} is unavailable; choose another</option>}
          {(money.data ?? []).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </Select>}
        {isExpense && !business && needsCategory && <Select label="Your private expense category" value={expenseCategoryId}
          onChange={(event) => setExpenseCategoryId(event.target.value)}>
          <option value="">Choose your category</option>
          {expenseCategoryId && !(categories.data ?? []).some((category) => category.id === expenseCategoryId)
            && <option value={expenseCategoryId}>Selected category #{expenseCategoryId} is unavailable; choose another</option>}
          {(categories.data ?? []).filter((category) => category.status === 'ACTIVE' && category.type === 'EXPENSE')
            .map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>}
        {needsCategory && categories.data?.length === 0 && <p className="text-sm text-muted">
          Create an expense category in <Link className="font-semibold text-brand" to="/categories">Categories</Link> before accepting this private projection.
        </p>}
        {needsMoney && money.data?.length === 0 && <p className="text-sm text-muted">
          Create a money account in <Link className="font-semibold text-brand" to="/accounts">Accounts</Link> before linking a payment.
        </p>}
        {parties.map((party) => <Select key={party.key} label={`Your private PERSON account for ${party.label}`}
          value={partyAccounts[party.key] ?? ''} onChange={(event) => setPartyAccounts((current) => ({ ...current, [party.key]: event.target.value }))}>
          <option value="">Choose your account</option>
          {partyAccounts[party.key] && !(person.data ?? []).some((account) => account.id === partyAccounts[party.key])
            && <option value={partyAccounts[party.key]}>Selected account #{partyAccounts[party.key]} is unavailable; choose another</option>}
          {(person.data ?? []).filter((account) => account.status === 'ACTIVE' && account.accountGroup === 'PERSON'
            && (account.id === partyAccounts[party.key] || !Object.entries(partyAccounts).some(([key, value]) => key !== party.key && value === account.id)))
            .map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </Select>)}
        {parties.length > 0 && <div className="space-y-2 rounded-xl bg-canvas p-3">
          <p className="text-sm text-muted">Private PERSON accounts are selected only by you. No matching is done by name and no other member can see these choices.</p>
          <Button variant="secondary" onClick={() => { setCreatePerson((shown) => !shown); setCreateError(null) }}>
            {createPerson ? 'Cancel new identity' : 'Create a private PERSON identity'}
          </Button>
          {createPerson && <div className="space-y-2">
            <Input label="Private label" value={personName} onChange={(event) => setPersonName(event.target.value)}
              maxLength={100} hint="Choose your own label; it does not have to match the group member's name." />
            {createError && <p role="alert" className="text-sm text-negative">{createError}</p>}
            <Button disabled={creatingPerson} onClick={() => void createPersonAccount()}>
              {creatingPerson ? 'Creating…' : 'Create PERSON account'}
            </Button>
          </div>}
        </div>}
        <section aria-label="Private preview" className="space-y-3 rounded-xl bg-canvas p-4">
          <h4 className="font-semibold">Server preview</h4>
          <Preview query={preview} request={request} sourceRevision={sourceRevision}
            options={[...(money.data ?? []), ...(person.data ?? [])]} linkedSource={sourceText(item, group, expense, settlement)} />
        </section>
        {createError && !createPerson && <p role="alert" className="text-sm text-negative">{createError}</p>}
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

function ReconciliationEntry({ userId, item, operation, refreshBacklog }) {
  const group = useQuery({ ...groupQueries.detail(userId, item.groupId), enabled: Boolean(item.groupId) })
  const expense = useQuery({
    ...groupExpenseQueries.detail(userId, item.groupId, item.sourceId),
    enabled: item.sourceKind === 'EXPENSE',
  })
  const settlementLookup = useQuery({
    queryKey: ['groups', String(userId), 'receipt-lookup', String(item.groupId), String(item.sourceId)],
    queryFn: ({ signal }) => findSettlementByReceipt(item.groupId, item.sourceId, signal),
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
  const loading = group.isPending || (item.sourceKind === 'EXPENSE' && expense.isPending)
    || (item.sourceKind === 'SETTLEMENT' && settlementLookup.isPending)
    || (item.sourceKind === 'COMPENSATION' && compensation.isPending)
  const source = item.sourceKind === 'EXPENSE' ? expense.data : settlement
  const href = sourceHref(item, settlement, compensation.data)
  const stateLabel = item.sourceKind === 'COMPENSATION' ? 'Private correction review unavailable'
    : item.state === 'CURRENT' ? 'Private projection current'
      : item.state === 'REVIEW_REQUIRED' ? 'Private review needed'
        : item.state === 'AWAITING_ACCOUNT' ? 'Waiting for your account choice' : 'Not yet linked to your private ledger'
  return <li className="space-y-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium text-ink">{sourceText(item, group.data, expense.data, settlement, compensation.data)}</p>
        {group.data && <p className="mt-1 text-sm text-muted">{group.data.name}</p>}
        <p className="mt-1 text-sm text-muted">{stateLabel}</p>
      </div>
      <Badge variant={item.sourceKind !== 'COMPENSATION' && item.state === 'CURRENT' ? 'positive'
        : item.sourceKind !== 'COMPENSATION' && item.state === 'REVIEW_REQUIRED' ? 'negative' : 'neutral'}>
        {item.sourceKind === 'COMPENSATION' ? 'CORRECTION' : item.state.replaceAll('_', ' ')}
      </Badge>
    </div>
    {loading && <SkeletonLoader label="Loading source details" className="h-16 w-full" />}
    {!loading && item.sourceKind === 'COMPENSATION' && <div className="space-y-2">
      <p className="text-sm text-muted">This correction is confirmed in the group, but the backend does not provide a private preview for compensation yet. No private posting was made.</p>
      {compensation.data && <Link className="font-semibold text-brand hover:text-brand-dark" to={href}>Open confirmed payment</Link>}
      {compensation.isError && <p role="alert" className="text-sm text-negative">The correction could not be loaded. {groupErrorMessage(compensation.error)}</p>}
    </div>}
    {!loading && item.sourceKind !== 'COMPENSATION' && (expense.isError || settlementLookup.isError) && <p role="alert" className="text-sm text-negative">
      Source details could not be loaded. {groupErrorMessage(expense.error ?? settlementLookup.error)}
    </p>}
    {!loading && source && group.data && <>
      <Link className="inline-block font-semibold text-brand hover:text-brand-dark" to={href}>Open group source</Link>
      {item.sourceKind === 'SETTLEMENT' && settlement.receipt?.allocations?.some((line) => line.expenseId) && <div className="flex flex-wrap gap-3 text-sm">
        {settlement.receipt.allocations.filter((line) => line.expenseId).map((line) => <Link key={line.line}
          className="font-semibold text-brand hover:text-brand-dark" to={`/groups/${item.groupId}/expenses/${line.expenseId}`}>
          Related expense #{line.expenseId}
        </Link>)}
      </div>}
      <ProjectionEditor userId={userId} item={item} group={group.data} expense={expense.data} settlement={settlement}
        operation={operation} refresh={async () => {
          await Promise.all([
            group.refetch(),
            ...(item.sourceKind === 'EXPENSE' ? [expense.refetch()] : []),
            ...(item.sourceKind === 'SETTLEMENT' ? [settlementLookup.refetch()] : []),
            refreshBacklog(),
          ])
        }} />
    </>}
    {!loading && !group.data && <p role="alert" className="text-sm text-negative">{groupErrorMessage(group.error)}</p>}
  </li>
}

function ReconciliationList({ userId, operation }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupProjectionQueries.list(userId, { page, size: pageSize }))
  const items = useMemo(() => {
    const seen = new Set()
    return (query.data?.items ?? []).filter((item) => {
      const key = `${item.sourceKind}:${item.sourceId}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [query.data])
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
  const capabilities = useQuery(capabilitiesOptions())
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
