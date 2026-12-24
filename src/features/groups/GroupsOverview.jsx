import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { Inbox, Plus, UsersRound } from 'lucide-react'
import { acceptInvitation, createGroup, declineInvitation } from '../../api/groupMembership.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Textarea from '../../components/common/Textarea.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import DashboardAmount from '../dashboard/DashboardAmount.jsx'
import ActionError from './ActionError.jsx'
import { netDirection } from './groupExpenseFormat.js'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import {
  createGroupBody, createGroupSchema, groupQueries, groupTypeInfo, keyedWrite, membershipStatusLabels,
  readPendingWrite, roleLabels,
} from './groupRules.js'
import { joinPath, parseInviteCode, stashInvite } from './inviteCode.js'
import { useGroupAction } from './useGroupAction.js'

const invitationStatus = {
  PENDING: ['Pending', 'positive'], ACCEPTED: ['Accepted', 'neutral'], DECLINED: ['Declined', 'neutral'],
  REVOKED: ['Revoked', 'negative'], EXPIRED: ['Expired', 'negative'],
}

function InvitationInbox({ userId, writable }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupQueries.inbox(userId, page))
  const navigate = useNavigate()
  const action = useGroupAction()

  const accept = (invitation) => action.run(() => acceptInvitation(invitation.id, invitation.revision),
    { onSuccess: (result) => navigate(`/groups/${result.group.id}`) })
  const decline = (invitation) => action.run(() => declineInvitation(invitation.id, invitation.revision))

  return <Card>
    <SectionHeader title="Invitations" description="Invitations sent to your username or user code. Joining is always your choice." />
    <DashboardResult query={query} label="invitations">{(data) => data.items.length === 0
      ? <EmptyState icon={Inbox} title="No invitations" description="When someone invites you to a group, it appears here." />
      : <>
        {action.error && <div className="px-5 pt-4 sm:px-6"><ActionError message={action.error} /></div>}
        <ul className="divide-y divide-line">{data.items.map((invitation) => {
          const [label, variant] = invitationStatus[invitation.status]
          return <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="font-semibold text-ink">{invitation.groupName}</p>
              <p className="text-sm text-muted">
                {groupTypeInfo[invitation.groupType].label} · from @{invitation.inviter.username} ·{' '}
                {invitation.status === 'PENDING' ? <>expires <DateDisplay value={invitation.expiresAt} /></> : <DateDisplay value={invitation.createdAt} />}
              </p>
            </div>
            {invitation.status === 'PENDING' && writable
              ? <div className="flex gap-2">
                <Button variant="secondary" disabled={action.pending} onClick={() => void decline(invitation)}>Decline</Button>
                <Button disabled={action.pending} onClick={() => void accept(invitation)}>Accept and join</Button>
              </div>
              : <Badge variant={variant}>{label}</Badge>}
          </li>
        })}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

function JoinWithCode() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState(null)
  function submit(event) {
    event.preventDefault()
    const code = parseInviteCode(value)
    if (!code || !stashInvite(code)) {
      setError('Paste the full invite link or the code that starts with G-.')
      return
    }
    setValue('')
    navigate(joinPath)
  }
  return <Card id="join-group" className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-ink">Join with an invite code</h2>
    <p className="mt-1 text-sm text-muted">You will see the group before deciding to join.</p>
    <form className="mt-4 flex flex-wrap items-start gap-3" noValidate onSubmit={submit}>
      <div className="min-w-0 flex-1 basis-64">
        <Input label="Invite link or code" value={value} error={error ?? undefined} autoComplete="off" autoCapitalize="none"
          autoCorrect="off" spellCheck={false} onChange={(event) => { setValue(event.target.value); setError(null) }} />
      </div>
      <Button type="submit" variant="secondary" className="sm:mt-7">Preview group</Button>
    </form>
  </Card>
}

function CreateGroupDialog({ userId, open, onClose }) {
  const navigate = useNavigate()
  const [pendingRecord] = useState(() => readPendingWrite(userId, 'create'))
  const action = useGroupAction()
  const { register, handleSubmit, control, formState: { errors } } = useForm({
    resolver: zodResolver(createGroupSchema),
    defaultValues: pendingRecord
      ? { name: pendingRecord.body.name ?? '', description: pendingRecord.body.description ?? '', type: pendingRecord.body.type ?? '' }
      : { name: '', description: '', type: '' },
  })
  const type = useWatch({ control, name: 'type' })

  const submit = (values) => {
    const body = createGroupBody(values)
    return action.run(() => keyedWrite({
      userId, scope: 'create', intent: JSON.stringify(body), body, send: (saved, key) => createGroup(saved, key),
    }), { onSuccess: (group) => navigate(`/groups/${group.id}`) })
  }

  return <Modal open={open} onClose={() => { if (!action.pending) onClose() }} title="Create a group">
    <form id="create-group" className="space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
      {pendingRecord && !action.error && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">
        An earlier attempt to create <strong>{pendingRecord.body.name}</strong> may not have finished. Submit the same
        details again to finish it safely without creating a duplicate.
      </p>}
      <ActionError message={action.error} />
      <Input label="Group name" required maxLength={100} error={errors.name?.message} {...register('name')} />
      <Textarea label="Description (optional)" maxLength={500} error={errors.description?.message} {...register('description')} />
      <fieldset>
        <legend className="text-sm font-medium text-ink">Group type</legend>
        <div className="mt-2 grid gap-3">
          {Object.entries(groupTypeInfo).map(([value, info]) => <label key={value}
            className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${type === value ? 'border-brand bg-brand-soft' : 'border-line'}`}>
            <input type="radio" value={value} className="mt-1 accent-brand" {...register('type')} />
            <span><span className="block font-semibold text-ink">{info.label}</span>
              <span className="block text-sm text-muted">{info.description}</span></span>
          </label>)}
        </div>
        {errors.type && <p className="mt-2 text-sm text-negative">{errors.type.message}</p>}
      </fieldset>
      <p className="text-sm text-muted">Currency is INR. The group type and currency cannot be changed after the group is created.</p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" disabled={action.pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={action.pending}>{action.pending ? 'Creating…' : 'Create group'}</Button>
      </div>
    </form>
  </Modal>
}

function GroupList({ userId, writable, onCreate }) {
  const [page, setPage] = useState(0)
  const query = useQuery(groupQueries.overview(userId, page))
  return <Card>
    <SectionHeader title="Your groups" description="Groups you belong to now or belonged to before."
      action={writable && <div className="flex flex-wrap gap-2"><Button onClick={onCreate}><Plus size={16} aria-hidden="true" /> Create group</Button>
        <a href="#join-group" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold hover:bg-canvas">Join group</a></div>} />
    <DashboardResult query={query} label="groups">{(data) => data.items.length === 0
      ? <EmptyState icon={UsersRound} title="No groups yet"
        description={writable ? 'Create a group or accept an invitation to get started.' : 'You are not in any groups.'} />
      : <>
        <ul className="divide-y divide-line">{data.items.map(({ group, netOutstanding, latestActivity }) => {
          const me = group.myMembership
          const balance = netDirection(netOutstanding)
          return <li key={group.id}>
            <Link to={`/groups/${group.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-canvas sm:px-6">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{group.name}</span>
                <span className="block text-sm text-muted">{groupTypeInfo[group.type].label} · {group.currency}</span>
                {latestActivity && <span className="block truncate text-sm text-muted">
                  {latestActivity.kind === 'SETTLEMENT' ? 'Payment update' : latestActivity.kind === 'CREATED' ? 'Expense posted'
                    : latestActivity.kind === 'CORRECTED' ? 'Expense corrected' : 'Expense reversed'}
                  {latestActivity.description && ` · ${latestActivity.description}`} · <DateDisplay value={latestActivity.createdAt} />
                </span>}
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className="text-sm font-semibold">{balance.sign === 0 ? 'Net balance ' : balance.sign > 0 ? 'Net owed to you ' : 'Net you owe '}
                  <DashboardAmount amount={balance.amount} tone={balance.sign > 0 ? 'positive' : balance.sign < 0 ? 'negative' : 'neutral'} /></span>
                <span className="flex flex-wrap justify-end gap-2">
                {group.status === 'ARCHIVED' && <Badge>Archived</Badge>}
                {me.status === 'ACTIVE' ? <Badge variant="positive">{roleLabels[me.role]}</Badge>
                  : <Badge variant="negative">{membershipStatusLabels[me.status]}</Badge>}
                </span>
              </span>
            </Link>
          </li>
        })}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
  </Card>
}

function GroupsOverview({ userId, writable }) {
  const [creating, setCreating] = useState(false)
  return <div className="space-y-6">
    {!writable && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">
      Creating and joining groups is not available right now. You can still view your groups.
    </p>}
    <GroupList userId={userId} writable={writable} onCreate={() => setCreating(true)} />
    <InvitationInbox userId={userId} writable={writable} />
    {writable && <JoinWithCode />}
    <AnimatePresence>{creating && <CreateGroupDialog key="create" userId={userId} open onClose={() => setCreating(false)} />}</AnimatePresence>
  </div>
}

export default GroupsOverview
