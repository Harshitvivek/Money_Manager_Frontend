import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Link2, MailPlus, UsersRound } from 'lucide-react'
import {
  changeMemberRole, createInviteLink, inviteMember, lookupGroupUser, removeMember, revokeInvitation, revokeInviteLink,
  rotateInviteLink, transferOwnership,
} from '../../api/groupMembership.api.js'
import Badge from '../../components/common/Badge.jsx'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import Modal from '../../components/common/Modal.jsx'
import Select from '../../components/common/Select.jsx'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import ActionError from './ActionError.jsx'
import { CopyField } from './GroupIdentityCard.jsx'
import { PageControls, SectionHeader } from './GroupSection.jsx'
import {
  groupQueries, isUncertain, keyedWrite, lookupTarget, membershipStatusLabels, newRequestId, permissions,
  readPendingWrite, roleLabels,
} from './groupRules.js'
import { inviteLinkUrl } from './inviteCode.js'
import { useGroupAction } from './useGroupAction.js'
import { useDebounced } from './useDebounced.js'

const name = (person) => person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`

const memberActions = {
  promote: {
    title: 'Make admin', confirm: 'Make admin',
    text: (m) => `${name(m)} will be able to invite people, manage invite links and remove ordinary members. They cannot remove or demote you or other admins.`,
    send: (group, m) => changeMemberRole(group.id, m.id, { expectedGroupRevision: group.revision, expectedMemberRevision: m.revision, role: 'ADMIN' }),
  },
  demote: {
    title: 'Remove admin role', confirm: 'Make member',
    text: (m) => `${name(m)} will become an ordinary member and can no longer manage members or invitations.`,
    send: (group, m) => changeMemberRole(group.id, m.id, { expectedGroupRevision: group.revision, expectedMemberRevision: m.revision, role: 'MEMBER' }),
  },
  transfer: {
    title: 'Transfer ownership', confirm: 'Transfer ownership', destructive: true,
    text: (m) => `${name(m)} becomes the owner and you become an admin. Only the new owner can archive or restore the group, manage admins or transfer ownership again.`,
    send: (group, m) => transferOwnership(group.id, { expectedGroupRevision: group.revision, expectedMemberRevision: m.revision, newOwnerMembershipId: m.id }),
  },
  remove: {
    title: 'Remove member', confirm: 'Remove member', destructive: true,
    text: (m) => `${name(m)} will no longer see new group activity. Their history, balances and settlements are kept, and they can still view their own past participation. They can return only if the owner or an admin invites them directly.`,
    send: (group, m) => removeMember(group.id, m.id, { expectedGroupRevision: group.revision, expectedMemberRevision: m.revision }),
  },
}

export function MembersPanel({ userId, group, writable }) {
  const me = group.myMembership
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pending, setPending] = useState(null)
  const term = useDebounced(search.trim(), 300)
  const query = useQuery(groupQueries.members(userId, group.id, status || null, page, term))
  const action = useGroupAction()
  const close = () => { if (!action.pending) { setPending(null); action.clearError() } }
  const confirm = () => action.run(() => memberActions[pending.kind].send(group, pending.member), { onSuccess: () => setPending(null) })

  const controls = (member) => {
    if (!writable) return []
    const list = []
    if (permissions.changeRole(me, member, group)) list.push(member.role === 'ADMIN' ? 'demote' : 'promote')
    if (permissions.transfer(me, member, group)) list.push('transfer')
    if (permissions.remove(me, member, group)) list.push('remove')
    return list
  }

  return <Card>
    <SectionHeader title="Members" action={<div className="w-40">
      <Select label="Show" value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }}>
        <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="LEFT">Left</option><option value="REMOVED">Removed</option>
      </Select></div>} />
    <div className="border-b border-line px-5 py-4"><Input label="Search members" type="search" value={search} maxLength={100}
      onChange={(event) => { setSearch(event.target.value); setPage(0) }} /></div>
    <DashboardResult query={query} label="members">{(data) => data.items.length === 0
      ? <EmptyState icon={UsersRound} title="No matching members"
        description="Try another search or membership status." />
      : <>
        <ul className="divide-y divide-line">{data.items.map((member) => {
          const actions = controls(member)
          return <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{member.displayName ?? `@${member.username}`}
                {member.id === me.id && <span className="font-normal text-muted"> (you)</span>}</p>
              <p className="text-sm text-muted">@{member.username} · {member.status === 'ACTIVE'
                ? <>joined <DateDisplay value={member.joinedAt} /></>
                : <>{member.status === 'LEFT' ? 'left' : 'removed'} <DateDisplay value={member.leftAt} /></>}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={member.role === 'MEMBER' ? 'neutral' : 'positive'}>{roleLabels[member.role]}</Badge>
              <Badge>{membershipStatusLabels[member.status]}</Badge>
              {actions.length > 0 && <details onKeyDown={(event) => {
                if (event.key === 'Escape' && event.currentTarget.open) {
                  event.preventDefault()
                  event.currentTarget.open = false
                  event.currentTarget.querySelector('summary')?.focus()
                }
              }}>
                <summary aria-label={`Manage ${name(member)}`} className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-canvas [&::-webkit-details-marker]:hidden">
                  Manage <ChevronDown size={16} aria-hidden="true" />
                </summary>
                <div className="flex flex-wrap gap-2 pt-2">{actions.map((kind) =>
                  <Button key={kind} variant={memberActions[kind].destructive ? 'ghost' : 'secondary'}
                    onClick={() => setPending({ kind, member })}>{memberActions[kind].title}</Button>)}</div>
              </details>}
            </div>
          </li>
        })}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
    <AnimatePresence>{pending && <ConfirmDialog key="member" open onClose={close} onConfirm={() => void confirm()} title={memberActions[pending.kind].title}
      confirmLabel={memberActions[pending.kind].confirm} destructive={memberActions[pending.kind].destructive} pending={action.pending}>
      <p>{memberActions[pending.kind].text(pending.member)}</p>
      {action.error && <div className="mt-3"><ActionError message={action.error} /></div>}
    </ConfirmDialog>}</AnimatePresence>
  </Card>
}

const invitationLabels = { PENDING: 'Pending', ACCEPTED: 'Accepted', DECLINED: 'Declined', REVOKED: 'Revoked', EXPIRED: 'Expired' }

function InviteForm({ userId, group }) {
  const scope = `invite:${group.id}`
  const [kind, setKind] = useState('USERNAME')
  const [value, setValue] = useState('')
  const [inputError, setInputError] = useState(null)
  const [person, setPerson] = useState(null)
  const [sent, setSent] = useState(null)
  const [pendingRecord, setPendingRecord] = useState(() => readPendingWrite(userId, scope))
  const lookup = useGroupAction()
  const invite = useGroupAction()

  function find(event) {
    event.preventDefault()
    setSent(null)
    setPerson(null)
    const target = lookupTarget(kind, value)
    if (!target) {
      setInputError(kind === 'USERNAME' ? 'Enter an exact username (3–30 letters, digits or underscores).' : 'Enter the full 27-character user code starting with U.')
      return
    }
    void lookup.run(() => lookupGroupUser(target.kind, target.value), { onSuccess: setPerson })
  }

  // Retries send the saved body with the saved key, so the backend replays rather than duplicates.
  const send = (intent, body, label) => invite.run(() => keyedWrite({
    userId, scope, intent, body, send: (saved, key) => inviteMember(group.id, saved, key),
  }), {
    onSuccess: () => { setSent(label); setPerson(null); setValue(''); setPendingRecord(null) },
    onError: (error) => { if (!isUncertain(error)) setPendingRecord(null) },
  })

  function sendInvite() {
    const body = { expectedGroupRevision: group.revision, target: { kind: 'GROUP_USER_REF', value: person.groupUserRef } }
    void send(JSON.stringify({ ref: person.groupUserRef, label: `@${person.username}` }), body, `@${person.username}`)
  }

  function retryPending() {
    let label = 'the earlier invitation'
    try { label = JSON.parse(pendingRecord.intent).label ?? label } catch { /* keep generic label */ }
    void send(pendingRecord.intent, pendingRecord.body, label)
  }

  return <div className="space-y-4 px-5 py-4 sm:px-6">
    {pendingRecord && <div role="status" className="space-y-2 rounded-xl bg-canvas p-3 text-sm text-ink">
      {pendingRecord.ambiguousIdentifier
        ? <p>An older invitation has an ambiguous group identifier. Contact support before sending another invitation. Request key: {pendingRecord.key}</p>
        : <><p>An earlier invitation may not have finished sending. Retry it safely; it will not send a duplicate.</p>
          <Button variant="secondary" disabled={invite.pending} onClick={retryPending}>Retry earlier invitation</Button></>}
    </div>}
    {sent && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Invitation sent to {sent}. It expires in 7 days.</p>}
    <form className="flex flex-wrap items-start gap-3" noValidate onSubmit={find}>
      <div className="w-full sm:w-40">
        <Select label="Find by" value={kind} onChange={(event) => { setKind(event.target.value); setInputError(null); setPerson(null) }}>
          <option value="USERNAME">Username</option><option value="USER_CODE">User code</option>
        </Select>
      </div>
      <div className="min-w-0 flex-1 basis-56">
        <Input label={kind === 'USERNAME' ? 'Exact username' : 'Exact user code'} value={value} error={inputError ?? undefined}
          prefix={kind === 'USERNAME' ? '@' : undefined} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(event) => { setValue(event.target.value); setInputError(null); setPerson(null) }} />
      </div>
      <Button type="submit" variant="secondary" className="sm:mt-7" disabled={lookup.pending}>{lookup.pending ? 'Finding…' : 'Find person'}</Button>
    </form>
    <ActionError message={lookup.error} />
    {person && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
      <div className="min-w-0"><p className="font-semibold text-ink">{person.displayName ?? `@${person.username}`}</p>
        <p className="text-sm text-muted">@{person.username} · {person.userCode}</p></div>
      <Button disabled={invite.pending} onClick={sendInvite}>{invite.pending ? 'Sending…' : 'Send invitation'}</Button>
    </div>}
    <ActionError message={invite.error} />
  </div>
}

export function InvitationsPanel({ userId, group, writable }) {
  const [page, setPage] = useState(0)
  const [revoking, setRevoking] = useState(null)
  const query = useQuery(groupQueries.invitations(userId, group.id, page))
  const action = useGroupAction()
  const canManage = writable && permissions.manage(group.myMembership, group)
  const revoke = () => action.run(() => revokeInvitation(group.id, revoking.id,
    { expectedGroupRevision: group.revision, expectedRevision: revoking.revision }), { onSuccess: () => setRevoking(null) })

  return <Card>
    <SectionHeader title="Invitations" description="Invite people by their exact username or user code. They must accept before joining." />
    {canManage && <InviteForm userId={userId} group={group} />}
    <DashboardResult query={query} label="invitations">{(data) => data.items.length === 0
      ? <EmptyState icon={MailPlus} title="No invitations sent" description="Invitations you and other admins send appear here." />
      : <>
        <ul className="divide-y divide-line border-t border-line">{data.items.map((invitation) => <li key={invitation.id}
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div className="min-w-0"><p className="font-semibold text-ink">{name(invitation.target)}</p>
            <p className="text-sm text-muted">by @{invitation.inviter.username} · {invitation.status === 'PENDING'
              ? <>expires <DateDisplay value={invitation.expiresAt} /></> : <DateDisplay value={invitation.respondedAt ?? invitation.createdAt} />}</p></div>
          <div className="flex items-center gap-2">
            <Badge variant={invitation.status === 'PENDING' ? 'positive' : 'neutral'}>{invitationLabels[invitation.status]}</Badge>
            {canManage && invitation.status === 'PENDING' && <Button variant="ghost" onClick={() => setRevoking(invitation)}>Revoke</Button>}
          </div>
        </li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
    <AnimatePresence>{revoking && <ConfirmDialog key="invitation" open title="Revoke invitation" confirmLabel="Revoke" destructive pending={action.pending}
      onClose={() => { if (!action.pending) { setRevoking(null); action.clearError() } }} onConfirm={() => void revoke()}>
      <p>{name(revoking.target)} will no longer be able to accept this invitation.</p>
      {action.error && <div className="mt-3"><ActionError message={action.error} /></div>}
    </ConfirmDialog>}</AnimatePresence>
  </Card>
}

const linkLabels = { ACTIVE: 'Active', REVOKED: 'Revoked', EXPIRED: 'Expired' }

export function InviteLinksPanel({ userId, group, writable }) {
  const [page, setPage] = useState(0)
  const [confirming, setConfirming] = useState(null)
  // The new code exists only here, and only until the dialog is closed.
  const [created, setCreated] = useState(null)
  const query = useQuery(groupQueries.links(userId, group.id, page))
  const action = useGroupAction()
  const canManage = writable && permissions.manage(group.myMembership, group)

  const uncertainNote = (error) => isUncertain(error)
    ? ' If a new link appears in the list, its code cannot be shown again: revoke it and create another.' : ''
  const [extra, setExtra] = useState('')
  const run = (send) => {
    setExtra('')
    return action.run(send, {
      onSuccess: (result) => { setConfirming(null); if (result?.code) setCreated(result.code) },
      onError: (error) => setExtra(uncertainNote(error)),
    })
  }
  const create = () => run(() => createInviteLink(group.id, { expectedGroupRevision: group.revision, clientRequestId: newRequestId() }))
  const confirm = () => run(() => confirming.kind === 'rotate'
    ? rotateInviteLink(group.id, confirming.link.id, { expectedGroupRevision: group.revision, expectedRevision: confirming.link.revision, clientRequestId: newRequestId() })
    : revokeInviteLink(group.id, confirming.link.id, { expectedGroupRevision: group.revision, expectedRevision: confirming.link.revision }))

  return <Card>
    <SectionHeader title="Invite links" description="Anyone with an active link can ask to join after previewing the group. Links expire after 7 days. Removed members cannot rejoin with a link."
      action={canManage && <Button variant="secondary" disabled={action.pending} onClick={() => void create()}>
        <Link2 size={16} aria-hidden="true" /> Create invite link</Button>} />
    {!confirming && action.error && <div className="px-5 pt-4 sm:px-6"><ActionError message={`${action.error}${extra}`} /></div>}
    <DashboardResult query={query} label="invite links">{(data) => data.items.length === 0
      ? <EmptyState icon={Link2} title="No invite links" description="Create a link to share with people you want to invite." />
      : <>
        <ul className="divide-y divide-line">{data.items.map((link) => <li key={link.id}
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div className="min-w-0"><p className="font-semibold text-ink">Invite link #{link.id}</p>
            <p className="text-sm text-muted">created <DateDisplay value={link.createdAt} /> · {link.status === 'ACTIVE'
              ? <>expires <DateDisplay value={link.expiresAt} /></> : link.status === 'REVOKED' ? <>revoked <DateDisplay value={link.revokedAt} /></> : 'expired'}</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={link.status === 'ACTIVE' ? 'positive' : 'neutral'}>{linkLabels[link.status]}</Badge>
            {canManage && link.status === 'ACTIVE' && <>
              <Button variant="secondary" onClick={() => setConfirming({ kind: 'rotate', link })}>Replace</Button>
              <Button variant="ghost" onClick={() => setConfirming({ kind: 'revoke', link })}>Revoke</Button>
            </>}
          </div>
        </li>)}</ul>
        <PageControls data={data} page={page} onPageChange={setPage} />
      </>}
    </DashboardResult>
    <AnimatePresence mode="wait">
    {confirming && <ConfirmDialog key="confirm" open title={confirming.kind === 'rotate' ? 'Replace invite link' : 'Revoke invite link'}
      confirmLabel={confirming.kind === 'rotate' ? 'Replace link' : 'Revoke link'} destructive pending={action.pending}
      onClose={() => { if (!action.pending) { setConfirming(null); action.clearError() } }} onConfirm={() => void confirm()}>
      <p>{confirming.kind === 'rotate'
        ? 'The current link stops working immediately and a new link is created. Share the new link with people who still need it.'
        : 'This link stops working immediately. People who already joined stay in the group.'}</p>
      {action.error && <div className="mt-3"><ActionError message={`${action.error}${extra}`} /></div>}
    </ConfirmDialog>}
    {created && <Modal key="share" open title="Share this invite link" onClose={() => setCreated(null)}
      footer={<Button onClick={() => setCreated(null)}>Done</Button>}>
      <div className="space-y-4">
        <p role="alert" className="rounded-xl bg-canvas p-3 text-sm text-ink">
          Copy it now. For security, this link is shown only once. Anyone with it can ask to join until it expires or is revoked.
        </p>
        <CopyField label="Invite link" value={inviteLinkUrl(created)} />
        <CopyField label="Invite code" value={created} />
      </div>
    </Modal>}
    </AnimatePresence>
  </Card>
}
