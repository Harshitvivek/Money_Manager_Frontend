import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, BarChart3, History, ReceiptText, UsersRound } from 'lucide-react'
import { archiveGroup, leaveGroup, restoreGroup } from '../../api/groupMembership.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import ActionError from './ActionError.jsx'
import { BalancesPanel, ExpensesPanel, PositionsPanel } from './GroupExpenses.jsx'
import { expensePostingEnabled } from './groupExpenseQueries.js'
import { InvitationsPanel, InviteLinksPanel, MembersPanel } from './GroupManagement.jsx'
import { SettlementsPanel } from './GroupSettlements.jsx'
import { settlementsEnabled } from './groupSettlementRules.js'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import {
  activityText, groupErrorMessage, groupQueries, groupTypeInfo, membershipEnabled, membershipStatusLabels, parseGroupId,
  permissions, roleLabels,
} from './groupRules.js'
import { useGroupAction } from './useGroupAction.js'

const backLink = <Link to="/groups" className="font-semibold text-brand hover:text-brand-dark">Back to Groups</Link>

function Summary({ group }) {
  const me = group.myMembership
  return <Card className="space-y-4 p-5 sm:p-6">
    <div className="flex flex-wrap gap-2">
      <Badge>{groupTypeInfo[group.type].label}</Badge><Badge>{group.currency}</Badge>
      {group.status === 'ARCHIVED' && <Badge variant="negative">Archived</Badge>}
      <Badge variant={me.status === 'ACTIVE' ? 'positive' : 'negative'}>
        {me.status === 'ACTIVE' ? `You: ${roleLabels[me.role]}` : `You: ${membershipStatusLabels[me.status]}`}</Badge>
    </div>
    {group.description && <p className="text-sm leading-6 text-ink">{group.description}</p>}
    <p className="text-sm text-muted">{groupTypeInfo[group.type].description}</p>
    <p className="text-sm text-muted">Created <DateDisplay value={group.createdAt} />
      {group.archivedAt && <> · archived <DateDisplay value={group.archivedAt} /></>}</p>
  </Card>
}

function GroupPending() {
  const operation = useTransactionOperation()
  return <PendingTransaction operation={operation} />
}

function FinancialPanels({ userId, group, canPost, settlementsOn, restricted = false }) {
  return <>
    <ExpensesPanel userId={userId} group={group} canPost={canPost} restricted={restricted} />
    <SettlementsPanel userId={userId} group={group} enabled={settlementsOn} />
    <BalancesPanel userId={userId} group={group} settlementsOn={settlementsOn} />
    {group.type === 'SHARED_EXPENSES' && <PositionsPanel userId={userId} group={group} />}
  </>
}

function ActivityPanel({ userId, group, restricted }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupQueries.activity(userId, group.id, page))
  return <Card>
    <SectionHeader title={restricted ? 'Your membership history' : 'Activity'}
      description={restricted ? 'Only events about your own membership are shown.' : undefined} />
    <DashboardResult query={query} label="activity">{(data) => data.items.length === 0
      ? <EmptyState icon={History} title="No activity to show" description="Group changes will appear here." />
      : <>
        <ul className="divide-y divide-line">{data.items.map((event) => <li key={event.id}
          className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-6">
          <span className="text-sm text-ink">{activityText(event)}</span>
          <span className="text-sm text-muted"><DateDisplay value={event.createdAt}
            options={{ year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }} /></span>
        </li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

const lifecycle = {
  leave: {
    title: 'Leave group', confirm: 'Leave group', destructive: true,
    text: 'You will stop seeing new activity and cannot add anything to this group. Your history, any balances and settlements are kept, and you can still view your own past participation. To return you will need a new invitation.',
    send: (group) => leaveGroup(group.id, { expectedGroupRevision: group.revision, expectedMemberRevision: group.myMembership.revision }),
  },
  archive: {
    title: 'Archive group', confirm: 'Archive group', destructive: true,
    text: 'Nobody can invite people, change members or add new activity while the group is archived. Pending invitations and active invite links are revoked. All history is kept and you can restore the group at any time. Nothing is deleted.',
    send: (group) => archiveGroup(group.id, group.revision),
  },
  restore: {
    title: 'Restore group', confirm: 'Restore group',
    text: 'Members will be able to invite people and change membership again. Invitations and links revoked by archiving stay revoked; create new ones if needed.',
    send: (group) => restoreGroup(group.id, group.revision),
  },
}

function LifecyclePanel({ group, writable }) {
  const me = group.myMembership
  const navigate = useNavigate()
  const [pending, setPending] = useState(null)
  const action = useGroupAction()
  if (!writable) return null
  const available = ['leave', 'archive', 'restore'].filter((kind) => permissions[kind](me, group))
  const ownerMustTransfer = me.role === 'OWNER' && group.status === 'ACTIVE'
  if (available.length === 0 && !ownerMustTransfer) return null
  const confirm = () => action.run(() => lifecycle[pending].send(group), {
    onSuccess: () => { const kind = pending; setPending(null); if (kind === 'leave') navigate('/groups') },
  })
  return <Card className="space-y-3 p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-ink">Manage membership</h2>
    {ownerMustTransfer && <p className="text-sm text-muted">As the owner you can't leave. Transfer ownership to another active member first.</p>}
    <div className="flex flex-wrap gap-3">{available.map((kind) => <Button key={kind}
      variant={lifecycle[kind].destructive ? 'danger' : 'primary'} onClick={() => setPending(kind)}>{lifecycle[kind].title}</Button>)}</div>
    {pending && <ConfirmDialog open title={lifecycle[pending].title} confirmLabel={lifecycle[pending].confirm}
      destructive={lifecycle[pending].destructive} pending={action.pending} onConfirm={() => void confirm()}
      onClose={() => { if (!action.pending) { setPending(null); action.clearError() } }}>
      <p>{lifecycle[pending].text}</p>
      {action.error && <div className="mt-3"><ActionError message={action.error} /></div>}
    </ConfirmDialog>}
  </Card>
}

function FormerMemberView({ userId, group, settlementsOn }) {
  const me = group.myMembership
  return <div className="space-y-6">
    <GroupPending />
    <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">
      You {me.status === 'LEFT' ? 'left' : 'were removed from'} this group on <DateDisplay value={me.leftAt} />. You can see
      your own past participation only. Your history{group.type === 'SHARED_EXPENSES' ? ', balances and settlements are' : ' and reimbursement claims are'} kept.
    </p>
    <Summary group={group} />
    <GroupReportsLink groupId={group.id} />
    <Card className="space-y-2 p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-ink">Your membership</h2>
      <p className="text-sm text-muted">Role when you {me.status === 'LEFT' ? 'left' : 'were removed'}: {roleLabels[me.role]}</p>
      <p className="text-sm text-muted">First joined <DateDisplay value={me.firstJoinedAt} /></p>
      <p className="text-sm text-muted">{me.status === 'REMOVED'
        ? 'To return, ask the owner or an admin to invite you directly.'
        : 'To return, accept a new invitation or invite link.'}</p>
    </Card>
    <FinancialPanels userId={userId} group={group} canPost={false} settlementsOn={settlementsOn} restricted />
    <ActivityPanel userId={userId} group={group} restricted />
  </div>
}

function ActiveMemberView({ userId, group, writable, canPost, settlementsOn }) {
  const me = group.myMembership
  return <div className="space-y-6">
    <GroupPending />
    {group.status === 'ARCHIVED' && <p role="status" className="flex items-start gap-2 rounded-xl bg-canvas p-3 text-sm text-ink">
      <Archive size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      This group is archived. History stays available, but nothing new can be added until the owner restores it.
      {settlementsOn && ' Payments for existing balances can still be recorded and confirmed.'}
    </p>}
    {!writable && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">Group changes are not available right now. You can still view this group.</p>}
    <Summary group={group} />
    <GroupReportsLink groupId={group.id} />
    <FinancialPanels userId={userId} group={group} canPost={canPost} settlementsOn={settlementsOn} />
    <MembersPanel userId={userId} group={group} writable={writable} />
    {permissions.viewManagement(me) && <>
      <InvitationsPanel userId={userId} group={group} writable={writable} />
      <InviteLinksPanel userId={userId} group={group} writable={writable} />
    </>}
    <ActivityPanel userId={userId} group={group} />
    <LifecyclePanel group={group} writable={writable} />
  </div>
}

function GroupReportsLink({ groupId }) {
  const capabilities = useQuery(capabilitiesOptions())
  if (capabilities.data?.groupReports !== true) return null
  return <Card className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
    <div><h2 className="font-semibold text-ink">Group reports</h2>
      <p className="mt-1 text-sm text-muted">Explore group spend, categories, member shares and expense history.</p></div>
    <Link to={`/groups/${groupId}/reports`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
      <BarChart3 size={17} aria-hidden="true" /> View reports
    </Link>
  </Card>
}

function GroupDetail({ userId, groupId }) {
  const query = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useQuery(capabilitiesOptions())
  const writable = membershipEnabled(capabilities.data)
  const settlementsOn = settlementsEnabled(capabilities.data)
  if (query.isPending) return <div className="space-y-6"><PageHeader title="Group" /><SkeletonLoader label="Loading group" className="h-32 w-full" /></div>
  if (query.isError && !query.data) {
    const status = query.error?.status
    return <div className="space-y-6"><PageHeader title="Group" />
      <Card><EmptyState icon={UsersRound} title={status === 404 || status === 403 ? 'Group not available' : 'Unable to load group'}
        description={groupErrorMessage(query.error)}
        action={status >= 400 && status < 500 ? backLink : <Button variant="secondary" onClick={() => void query.refetch()}>Retry</Button>} /></Card>
    </div>
  }
  const group = query.data
  return <div className="space-y-6">
    <PageHeader eyebrow={<Link to="/groups" className="hover:text-ink">Groups</Link>} title={group.name} />
    {query.isError && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">Could not refresh this group. Showing the last loaded details.</p>}
    {group.myMembership.status === 'ACTIVE'
      ? <ActiveMemberView userId={userId} group={group} writable={writable}
        canPost={group.status === 'ACTIVE' && expensePostingEnabled(capabilities.data, group)} settlementsOn={settlementsOn} />
      : <FormerMemberView userId={userId} group={group} settlementsOn={settlementsOn} />}
  </div>
}

function GroupDetailPage() {
  const { groupId } = useParams()
  const userId = useAuthStore((state) => state.user?.id)
  const id = parseGroupId(groupId)
  if (id === null) {
    return <div className="space-y-6"><PageHeader title="Group" />
      <Card><EmptyState icon={UsersRound} title="Group not available" description="This group does not exist or you are not a member." action={backLink} /></Card>
    </div>
  }
  return <GroupDetail key={id} userId={userId} groupId={id} />
}

export default GroupDetailPage
