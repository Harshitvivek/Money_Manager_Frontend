import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { Row } from './GroupExpenseFields.jsx'
import { changeKindLabels, isMe, memberLabel, owesPhrase, splitLabels } from './groupExpenseFormat.js'
import { groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage } from './groupRules.js'
import { PageControls, SectionHeader } from './GroupSection.jsx'

const amountOf = (value) => <DashboardAmount amount={value} tone="neutral" />
const eventLabels = {
  EXPENSE_SHARE: 'Share', BUSINESS_CLAIM: 'Claim', SHARE_ADJUSTMENT: 'Share adjustment', CLAIM_ADJUSTMENT: 'Claim adjustment',
}

/** "A owes B 200.00", or settled when nothing is outstanding. */
export function BalanceText({ balance, me }) {
  if (!balance.debtor) return <span>Settled ({amountOf(balance.amount)})</span>
  return <span>{owesPhrase(balance.debtor, balance.creditor, me)} {amountOf(balance.amount)}</span>
}

/** Each change is directional: the debtor owes the creditor this much more (an adjustment can run back to the payer). */
export function ObligationChanges({ items, me, empty = 'No balance changes.' }) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>
  return <ul className="space-y-1 text-sm">{items.map((item, index) => <li key={item.eventId ?? `${item.eventType}-${index}`}
    className="flex flex-wrap justify-between gap-x-3 gap-y-1">
    <span className="min-w-0 break-words"><span className="text-muted">{eventLabels[item.eventType]}: </span>
      {owesPhrase(item.debtor, item.creditor, me)} more</span>
    <span className="break-all font-semibold">{amountOf(item.amount)}</span>
  </li>)}</ul>
}

/** One immutable version of an expense (amount and split are hidden in a former member's personal slice). */
export function VersionSummary({ version, me, business }) {
  return <div className="space-y-2 text-sm">
    <Row label="Amount">{version.amount != null ? amountOf(version.amount) : 'Only your part is shown'}</Row>
    <Row label="Date"><DateDisplay value={version.transactionDate} /></Row>
    <Row label="Description"><span className="break-words font-normal">{version.description}</span></Row>
    <Row label="Category">{version.groupCategory?.name ?? 'No category'}</Row>
    {business && version.businessClaim && <Row label="Business owes the claimant">{amountOf(version.businessClaim.amount)}</Row>}
    {!business && version.splitMethod && <Row label="Split">{splitLabels[version.splitMethod]}</Row>}
    {!business && <ul className="divide-y divide-line rounded-xl border border-line">
      {version.allocations.length === 0 && <li className="px-3 py-2 text-muted">No shares visible to you in this version.</li>}
      {version.allocations.map((item) => <li key={item.membershipId} className="flex flex-wrap justify-between gap-x-3 gap-y-1 px-3 py-2">
        <span className="min-w-0 break-words">{isMe(item.membershipId, me) ? 'You' : memberLabel(item.member)}
          {item.percentage != null && <span className="text-muted"> · {item.percentage}%</span>}</span>
        <span className="break-all font-semibold">{amountOf(item.amount)}</span>
      </li>)}
    </ul>}
  </div>
}

function RevisionItem({ revision, me, business }) {
  return <li className="space-y-3 px-5 py-4 sm:px-6">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="font-semibold text-ink">Revision {revision.revision} · {changeKindLabels[revision.changeKind]}</p>
        <p className="text-sm text-muted">by {isMe(revision.actorMembershipId, me) ? 'you' : memberLabel(revision.actor)} · <DateDisplay value={revision.createdAt} /></p>
      </div>
      <Badge variant={revision.changeKind === 'REVERSED' ? 'negative' : revision.changeKind === 'CORRECTED' ? 'neutral' : 'positive'}>
        {changeKindLabels[revision.changeKind]}</Badge>
    </div>
    {revision.reason && <p className="whitespace-pre-wrap break-words rounded-xl bg-canvas p-3 text-sm">Reason: {revision.reason}</p>}
    {revision.changeKind === 'REVERSED'
      ? <p className="text-sm text-muted">This reversed the version below. Its record stays here; only the balances it created were cancelled.</p>
      : <VersionSummary version={revision.version} me={me} business={business} />}
    {revision.changeKind === 'REVERSED' && <details className="text-sm"><summary className="cursor-pointer text-muted">Reversed version</summary>
      <div className="mt-2"><VersionSummary version={revision.version} me={me} business={business} /></div></details>}
    <div className="space-y-1"><p className="text-sm font-medium">Balance changes in this revision</p>
      <ObligationChanges items={revision.obligationChanges} me={me} /></div>
  </li>
}

/** Append-only revision history, newest first. Former participants receive only their own slice from the server. */
export function RevisionHistory({ userId, groupId, expense, me }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupExpenseQueries.revisions(userId, groupId, expense.id, page))
  const business = expense.expenseKind === 'BUSINESS'
  return <Card>
    <SectionHeader title="History" description="Every posting, correction and reversal is kept. Nothing is edited in place or deleted." />
    {query.isPending ? <div className="p-5"><SkeletonLoader label="Loading history" className="h-24 w-full" /></div>
      : query.isError && !query.data ? <p role="alert" className="px-5 py-4 text-sm text-negative sm:px-6">{groupErrorMessage(query.error)}</p>
        : <>
          {query.data.items[0]?.visibility === 'PERSONAL_SLICE' && <p className="px-5 pt-4 text-sm text-muted sm:px-6">Only your own part of each version is shown.</p>}
          <ul className="divide-y divide-line">{query.data.items.map((revision) => <RevisionItem key={revision.id} revision={revision} me={me} business={business} />)}</ul>
          <PageControls data={query.data} page={page} onPageChange={setPage} />
        </>}
  </Card>
}
