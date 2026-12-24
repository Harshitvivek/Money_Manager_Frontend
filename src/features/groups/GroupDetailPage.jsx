import { useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, ArrowLeft, Briefcase, History, MoreHorizontal, Plus, UsersRound } from 'lucide-react'
import groupSuitcase from '../../assets/group-suitcase.webp'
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
import { useCapabilities } from '../personal/personalQueries.js'
import PendingTransaction from '../transactions/PendingTransaction.jsx'
import useTransactionOperation from '../transactions/useTransactionOperation.js'
import ActionError from './ActionError.jsx'
import { ExpensesPanel } from './GroupExpenses.jsx'
import { ExpenseQuickDialog } from './GroupExpenseDetailPage.jsx'
import { PaymentDecisions, YourBalances } from './GroupBalances.jsx'
import GroupFinancialActivity from './GroupFinancialActivity.jsx'
import { expensePostingEnabled } from './groupExpenseQueries.js'
import { rememberExpenseFocus } from './groupExpenseNavigation.js'
import { InvitationsPanel, InviteLinksPanel, MembersPanel } from './GroupManagement.jsx'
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
    <AnimatePresence>{pending && <ConfirmDialog key="membership" open title={lifecycle[pending].title} confirmLabel={lifecycle[pending].confirm}
      destructive={lifecycle[pending].destructive} pending={action.pending} onConfirm={() => void confirm()}
      onClose={() => { if (!action.pending) { setPending(null); action.clearError() } }}>
      <p>{lifecycle[pending].text}</p>
      {action.error && <div className="mt-3"><ActionError message={action.error} /></div>}
    </ConfirmDialog>}</AnimatePresence>
  </Card>
}

const tabs = ['activity', 'balances', 'expenses', 'members']

function GroupSidebar({ userId, groupId }) {
  const [page, setPage] = useState(0)
  const query = useQuery({ ...groupQueries.list(userId, page), enabled: true })
  return <aside className="hidden xl:block">
    <Card>
      <div className="border-b border-line p-4 font-semibold"><Link to="/groups">Your groups</Link></div>
      <DashboardResult query={query} label="groups">{(data) => <>
        <ul>{data.items.map((item) => <li key={item.id}><Link to={`/groups/${item.id}`}
          aria-current={item.id === groupId ? 'page' : undefined}
          className={`flex min-h-11 items-center truncate px-4 text-sm hover:bg-canvas ${item.id === groupId ? 'bg-brand-soft font-semibold text-brand-dark' : ''}`}>{item.name}</Link></li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}</DashboardResult>
    </Card>
  </aside>
}

function Workspace({ userId, group, writable, canPost, settlementsOn, reportsOn }) {
  const reducedMotion = useReducedMotion()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const expenseSource = useRef(null)
  const tab = [...tabs, 'settings'].includes(params.get('tab')) ? params.get('tab') : 'activity'
  const me = group.myMembership
  const restricted = me.status !== 'ACTIVE'
  const expenseId = parseGroupId(params.get('expense'))
  const groupReturn = `?tab=${tab === 'settings' ? 'activity' : tab}`
  const createExpense = { pathname: `/groups/${group.id}/expenses/new`, search: `?tab=${tab}` }
  const openExpense = (event, id) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
        || !window.matchMedia('(max-width: 639px)').matches) return false
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    expenseSource.current = {
      element: event.currentTarget, expenseId: String(id), tab, x: window.scrollX, y: window.scrollY,
    }
    const next = new URLSearchParams(params)
    next.set('tab', tab)
    next.set('expense', id)
    navigate(`?${next}`)
    return true
  }
  const closeExpense = () => {
    const next = new URLSearchParams(params)
    next.delete('expense')
    navigate(`?${next}`, { replace: true })
  }
  const rememberExpense = () => {
    const key = tab === 'activity' ? `group-feed-position:${userId}:${group.id}` : `group-expenses-position:${userId}:${group.id}`
    sessionStorage.setItem(key, String(window.scrollY))
    if (expenseId && (tab === 'activity' || tab === 'expenses')) rememberExpenseFocus(userId, group.id, tab, expenseId)
  }
  const actionClass = 'flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-sm font-semibold'
  const expenseAction = 'border border-line bg-white text-ink hover:bg-canvas'
  const settlementAction = settlementsOn ? 'bg-brand text-white hover:bg-brand-dark' : 'border border-line bg-white text-ink hover:bg-canvas'
  return <div className="xl:grid xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-6">
    <GroupSidebar userId={userId} groupId={group.id} />
    <div className="min-w-0 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
      <div className="group-masthead -mx-5 px-5 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10 xl:mx-0 xl:rounded-t-xl xl:px-4">
        <div className="flex min-h-11 items-center gap-2">
          <Link to="/groups" aria-label="Back to Groups" className="inline-flex min-h-11 min-w-11 shrink-0 items-center gap-1 rounded-lg text-sm font-semibold text-ink hover:text-brand">
            <ArrowLeft size={20} aria-hidden="true" /><span className="hidden md:inline">Groups</span>
          </Link>
          <div className="hidden flex-1 justify-end gap-2 md:flex">
            {canPost && <Link to={createExpense} className={`${actionClass} ${expenseAction} md:flex-none md:px-4`}>Add expense</Link>}
            <Link to={`/groups/${group.id}/settlements`} className={`${actionClass} ${settlementAction} md:flex-none md:px-4`}>{settlementsOn ? 'Settle' : 'Payments'}</Link>
          </div>
          <details className="relative ml-auto md:ml-0" onKeyDown={(event) => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.preventDefault()
              event.currentTarget.open = false
              event.currentTarget.querySelector('summary')?.focus()
            }
          }}>
            <summary aria-label="Group menu" className="grid size-11 cursor-pointer list-none place-items-center rounded-xl hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
              <MoreHorizontal size={22} aria-hidden="true" />
            </summary>
            <div className="absolute right-0 z-30 w-48 rounded-xl border border-line bg-white p-2 shadow-panel">
              {reportsOn && <Link to={`/groups/${group.id}/reports`} className="flex min-h-11 items-center rounded-lg px-3 hover:bg-canvas"
                onClick={(event) => { event.currentTarget.closest('details').open = false }}>Reports</Link>}
              <Link to="?tab=settings" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-canvas"
                onClick={(event) => { event.currentTarget.closest('details').open = false }}>Group settings</Link>
            </div>
          </details>
        </div>
        <div className="flex min-h-24 items-center justify-between gap-2 pb-3">
          <h1 className="group-workspace-title min-w-0 flex-1 break-words text-[1.875rem] font-medium leading-tight sm:text-[2rem]">{group.name}</h1>
          {group.type === 'SHARED_EXPENSES'
            ? <img src={groupSuitcase} alt="" width="100" height="100" className="size-24 shrink-0 self-end object-contain -translate-y-1" />
            : <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand"><Briefcase size={32} aria-hidden="true" /></span>}
        </div>
      </div>
      <LayoutGroup id={`group-tabs-${group.id}`}>
      <nav aria-label="Group sections" className="group-tabs sticky top-0 z-10 -mx-5 mb-4 grid grid-cols-4 gap-1.5 bg-canvas px-5 py-3 sm:-mx-8 sm:px-8 md:top-18 lg:-mx-10 lg:px-10 xl:mx-0 xl:px-4">
        {tabs.map((name) => <Link key={name} to={`?tab=${name}`} aria-current={tab === name ? 'page' : undefined}
          className="group-tab relative flex min-h-11 min-w-0 items-center justify-center rounded-full text-xs font-semibold capitalize sm:text-sm">
          {tab === name && <motion.span layoutId="selected-tab" aria-hidden="true" className="group-tab-highlight absolute inset-0 rounded-full"
            transition={{ duration: reducedMotion ? 0 : 0.17, ease: [0.2, 0, 0, 1] }} />}
          <span className="relative">{name}</span>
        </Link>)}
      </nav>
      </LayoutGroup>
      <div className="space-y-4">
        <GroupPending />
        {restricted && <p role="status" className="rounded-xl bg-canvas p-3 text-sm">You {me.status === 'LEFT' ? 'left' : 'were removed from'} this group. Only your participation, balances and settlements are visible.</p>}
        {group.status === 'ARCHIVED' && <p role="status" className="flex gap-2 rounded-xl bg-canvas p-3 text-sm"><Archive size={18} aria-hidden="true" />This group is archived. History and existing settlements remain available.</p>}
        {!writable && !restricted && <p role="status" className="rounded-xl bg-canvas p-3 text-sm">Group changes are not available right now. You can still view this group.</p>}
        <section hidden={tab !== 'activity'} aria-label="Activity"><GroupFinancialActivity userId={userId} group={group} active={tab === 'activity'} openExpense={openExpense} /></section>
        <section hidden={tab !== 'balances'} aria-label="Balances" className="space-y-4">
          <PaymentDecisions userId={userId} group={group} active={tab === 'balances'} />
          <YourBalances userId={userId} group={group} enabled={settlementsOn} active={tab === 'balances'} />
          <Link to={`/groups/${group.id}/settlements`} className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 font-semibold text-ink hover:bg-canvas">All payments and history</Link>
        </section>
        <section hidden={tab !== 'expenses'} aria-label="Expenses" className="space-y-4">
          <ExpensesPanel userId={userId} group={group} canPost={false} restricted={restricted} active={tab === 'expenses'} openExpense={openExpense} />
        </section>
        <section hidden={tab !== 'members'} aria-label="Members" className="space-y-4">
          {restricted && <Card className="p-5 text-sm"><p className="font-semibold">Your membership</p>
            <p>{roleLabels[me.role]} · {membershipStatusLabels[me.status]}</p>
            <p className="mt-2 text-muted">The member directory is available only to active members.</p></Card>}
          {!restricted && <MembersPanel userId={userId} group={group} writable={writable} />}
          {permissions.viewManagement(me) && <><InvitationsPanel userId={userId} group={group} writable={writable} />
            <InviteLinksPanel userId={userId} group={group} writable={writable} /></>}
        </section>
        <section hidden={tab !== 'settings'} aria-label="Group settings" className="space-y-4">
          <Summary group={group} />
          <ActivityPanel userId={userId} group={group} restricted={restricted} />
          <LifecyclePanel group={group} writable={writable} />
        </section>
      </div>
      <ExpenseQuickDialog userId={userId} group={group} expenseId={expenseId} onClose={closeExpense}
        groupReturn={groupReturn} remember={rememberExpense} sourceRef={expenseSource} />
      <div className="group-action-bar fixed inset-x-0 bottom-0 z-20 flex gap-2 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        {canPost && <Link to={createExpense} className="group-action group-action-secondary flex min-h-11 flex-1 items-stretch justify-center rounded-full text-sm font-semibold">
          <span className="group-action-face"><Plus size={18} aria-hidden="true" /> Add expense</span></Link>}
        <Link to={`/groups/${group.id}/settlements`} className={`group-action flex min-h-11 flex-1 items-stretch justify-center rounded-full text-sm font-semibold ${settlementsOn ? 'group-action-primary' : 'group-action-secondary'}`}><span className="group-action-face">{settlementsOn ? 'Settle' : 'Payments'}</span></Link>
      </div>
    </div>
  </div>
}

function GroupDetail({ userId, groupId }) {
  const query = useQuery(groupQueries.detail(userId, groupId))
  const capabilities = useCapabilities()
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
  return <div>
    {query.isError && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">Could not refresh this group. Showing the last loaded details.</p>}
    <Workspace userId={userId} group={group} writable={writable}
      canPost={group.myMembership.status === 'ACTIVE' && group.status === 'ACTIVE' && expensePostingEnabled(capabilities.data, group)}
      settlementsOn={settlementsOn} reportsOn={capabilities.data?.groupReports === true} />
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
