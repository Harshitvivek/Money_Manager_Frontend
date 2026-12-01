import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ReceiptText } from 'lucide-react'
import Badge from '../../components/common/Badge.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import { RevisionHistory } from './GroupExpenseHistory.jsx'
import { expenseStatusLabels, isMe, memberLabel, splitLabels } from './groupExpenseFormat.js'
import { canChangeExpense, groupExpenseQueries } from './groupExpenseQueries.js'
import { groupErrorMessage, groupQueries, parseGroupId } from './groupRules.js'

const expenseIdPattern = /^[1-9]\d{0,17}$/

function Field({ label, children }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words font-medium text-ink">{children}</dd></div>
}

const actionClass = 'inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2 text-sm font-semibold'

function ExpenseDetail({ userId, expense, group, capabilities }) {
  const me = group?.myMembership
  const business = expense.expenseKind === 'BUSINESS'
  const slice = expense.visibility === 'PERSONAL_SLICE'
  const changeable = canChangeExpense(capabilities, group, expense)
  const base = `/groups/${expense.groupId}/expenses/${expense.id}`
  return <div className="space-y-6">
    {expense.status === 'REVERSED' && <p role="status" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">
      This expense was reversed. It no longer counts in totals or balances; its record and every version stay in the history below.</p>}
    {changeable && <div className="flex flex-wrap gap-3">
      <Link to={`${base}/correct`} className={`${actionClass} border-line bg-white text-ink hover:bg-canvas`}>Correct expense</Link>
      <Link to={`${base}/reverse`} className={`${actionClass} border-negative bg-white text-negative hover:bg-negative-soft`}>Reverse expense</Link>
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
      <dl className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount">{expense.amount != null ? <DashboardAmount amount={expense.amount} tone="neutral" /> : 'Only your part is shown'}</Field>
        <Field label={business ? 'Claimed by (paid by)' : 'Paid by'}>{isMe(expense.authorMembershipId, me) ? 'You' : memberLabel(expense.author)}</Field>
        <Field label="Category">{expense.groupCategory?.name ?? 'No category'}</Field>
        {!business && expense.splitMethod && <Field label="Split">{splitLabels[expense.splitMethod]}</Field>}
        <Field label="Recorded"><DateDisplay value={expense.createdAt} /></Field>
        <Field label="Revision">{expense.revision}</Field>
      </dl>
      {slice && <p className="rounded-xl bg-canvas p-3 text-sm text-muted">You are no longer an active member, so only your own part of this expense is shown.</p>}
      {capabilities?.groupPersonalProjection === true && <p className="text-sm">
        <Link to="/groups/reconciliation" className="font-semibold text-brand hover:text-brand-dark">Review your private reconciliation</Link>
        <span className="text-muted"> · Your account choices are visible only to you.</span>
      </p>}
    </Card>
    {business && expense.businessClaim && <Card className="space-y-2 p-5 text-sm sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Business claim</h2>
      <p>{expense.businessClaim.business.name} (the business) owes {isMe(expense.businessClaim.claimantMembershipId, me) ? 'you' : memberLabel(expense.businessClaim.claimant)}{' '}
        <span className="break-all font-semibold"><DashboardAmount amount={expense.businessClaim.amount} tone="neutral" /></span>.</p>
      <p className="text-muted">Colleagues owe nothing for this expense. It was recorded immediately; reimbursement is not available in this release.</p>
    </Card>}
    {!business && <Card>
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
    </Card>}
    <RevisionHistory userId={userId} groupId={expense.groupId} expense={expense} me={me} />
    <p className="text-sm text-muted">Recording, correcting or reversing a group expense does not change any personal account or report.
      Only the member who posted it can correct or reverse it, while they are an active member of an unarchived group;
      owners and admins cannot change other members’ expenses. Every change is appended to the history.</p>
  </div>
}

function ExpenseView({ userId, groupId, expenseId }) {
  const group = useQuery(groupQueries.detail(userId, groupId))
  const expense = useQuery(groupExpenseQueries.detail(userId, groupId, expenseId))
  const capabilities = useQuery(capabilitiesOptions())
  const back = <Link to={`/groups/${groupId}`} className="font-semibold text-brand hover:text-brand-dark">Back to group</Link>
  return <div className="space-y-6">
    <PageHeader eyebrow={group.data ? <Link to={`/groups/${groupId}`} className="hover:text-ink">{group.data.name}</Link> : 'Groups'} title="Expense details" />
    {expense.isPending ? <SkeletonLoader label="Loading expense" className="h-48 w-full" />
      : expense.isError && !expense.data
        ? <Card><EmptyState icon={ReceiptText} title="Expense unavailable" description={groupErrorMessage(expense.error)} action={back} /></Card>
        : <ExpenseDetail userId={userId} expense={expense.data} group={group.data} capabilities={capabilities.data} />}
  </div>
}

function GroupExpenseDetailPage() {
  const { groupId, expenseId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null || !expenseIdPattern.test(expenseId ?? '')) {
    return <div className="space-y-6"><PageHeader title="Expense details" />
      <Card><EmptyState icon={ReceiptText} title="Expense unavailable" description="This expense does not exist or you cannot see it." /></Card></div>
  }
  return <ExpenseView key={`${id}:${expenseId}`} userId={userId} groupId={id} expenseId={expenseId} />
}

export default GroupExpenseDetailPage
