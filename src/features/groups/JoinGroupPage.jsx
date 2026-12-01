import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Link2, UsersRound } from 'lucide-react'
import { acceptInviteLink, previewInviteLink } from '../../api/groupMembership.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { capabilitiesOptions } from '../personal/personalQueries.js'
import ActionError from './ActionError.jsx'
import { groupIdentityOptions, groupsEnabled } from './groupActivation.js'
import { groupErrorMessage, groupKeys, groupTypeInfo, isUncertain, membershipEnabled } from './groupRules.js'
import { InactiveGroups } from './GroupsPage.jsx'
import { captureInvite, clearStashedInvite, joinPath, readStashedInvite } from './inviteCode.js'
import { useGroupAction } from './useGroupAction.js'

/** Errors after which this code can never work for this user, so it is discarded. */
const finalCodes = ['GROUP_INVITATION_NOT_FOUND', 'INVITATION_EXPIRED', 'INVITATION_REVOKED', 'READMISSION_INVITE_REQUIRED']
const isFinal = (error) => finalCodes.includes(error?.errorCode)

function Preview({ userId, code, onDiscard }) {
  const navigate = useNavigate()
  const action = useGroupAction()
  // The cache key never contains the code; the preview is not kept once this page unmounts.
  const query = useQuery({
    queryKey: [...groupKeys.all(userId), 'invite-preview'], queryFn: () => previewInviteLink(code),
    retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: false,
  })
  const failure = query.error
  useEffect(() => { if (isFinal(failure)) clearStashedInvite() }, [failure])

  const accept = () => action.run(() => acceptInviteLink(code), {
    onSuccess: (result) => { clearStashedInvite(); navigate(`/groups/${result.group.id}`, { replace: true }) },
    onError: (error) => { if (isFinal(error)) clearStashedInvite() },
  })

  if (query.isPending) return <Card className="p-6"><SkeletonLoader label="Loading invitation" className="h-24 w-full" /></Card>
  if (failure) {
    return <Card className="space-y-4 p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-ink">This invite can't be used</h2>
      <ActionError message={groupErrorMessage(failure)} />
      <div className="flex flex-wrap gap-3">
        {!isFinal(failure) && isUncertain(failure) && <Button variant="secondary" onClick={() => void query.refetch()}>Try again</Button>}
        <Button variant="secondary" onClick={onDiscard}>Back to Groups</Button>
      </div>
    </Card>
  }

  const preview = query.data
  const status = preview.myMembershipStatus
  return <Card className="space-y-5 p-5 sm:p-6">
    <div>
      <p className="text-sm text-muted">You've been invited to join</p>
      <h2 className="mt-1 text-xl font-semibold text-ink">{preview.groupName}</h2>
      <p className="mt-1 text-sm text-muted">{groupTypeInfo[preview.groupType].label} · invite expires <DateDisplay value={preview.expiresAt} /></p>
    </div>
    <p className="text-sm leading-6 text-muted">{groupTypeInfo[preview.groupType].description}</p>
    {status === 'ACTIVE' && <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">You're already a member of this group.</p>}
    {status === 'LEFT' && <p className="rounded-xl bg-canvas p-3 text-sm text-ink">
      You left this group before. Joining again restores your existing membership; your earlier history and balances are kept.
    </p>}
    {status === 'REMOVED' && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">
      You were removed from this group, so this invite code cannot readmit you. Ask the owner or an admin to invite you
      directly; the invitation will appear in your Groups inbox.
    </p>}
    {status !== 'REMOVED' && status !== 'ACTIVE' && <p className="text-sm text-muted">
      Members can see your display name and username. Your personal accounts and transactions stay private.
    </p>}
    <ActionError message={action.error} />
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" disabled={action.pending} onClick={onDiscard}>{status === 'REMOVED' ? 'Back to Groups' : 'Not now'}</Button>
      {status !== 'REMOVED' && <Button disabled={action.pending} onClick={() => void accept()}>
        {status === 'ACTIVE' ? 'Open group' : action.pending ? 'Joining…' : 'Join group'}
      </Button>}
    </div>
  </Card>
}

function JoinGroupPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const userId = useAuthStore((state) => state.user?.id)
  // Capture once, before the fragment is stripped from the address bar.
  const [code, setCode] = useState(() => { captureInvite(location); return readStashedInvite() })
  const hasHash = Boolean(location.hash)
  useEffect(() => { if (hasHash) navigate(joinPath, { replace: true }) }, [hasHash, navigate])

  const capabilities = useQuery(capabilitiesOptions())
  const enabled = groupsEnabled(capabilities.data)
  const identity = useQuery({ ...groupIdentityOptions(userId), enabled })

  const discard = () => { clearStashedInvite(); setCode(null); navigate('/groups', { replace: true }) }

  let body
  if (capabilities.isPending) body = <SkeletonLoader label="Loading Groups" className="h-32 w-full" />
  else if (!enabled || !membershipEnabled(capabilities.data)) {
    body = <Card><EmptyState icon={UsersRound} title="Joining groups isn't available"
      description="Joining groups is not enabled for this service right now. Keep the invite link and try again later."
      action={<Link to="/dashboard" className="font-semibold text-brand hover:text-brand-dark">Back to dashboard</Link>} /></Card>
  } else if (!code) {
    body = <Card><EmptyState icon={Link2} title="No invite to show"
      description="Open the invite link again, or paste the invite code on the Groups page."
      action={<Link to="/groups" className="font-semibold text-brand hover:text-brand-dark">Go to Groups</Link>} /></Card>
  } else {
    body = <DashboardResult query={identity} label="Groups identity">{(data) => data.activated
      ? <Preview userId={userId} code={code} onDiscard={discard} />
      : <div className="space-y-4">
        <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">
          To join a group, first activate Groups. Your invite is kept for this tab and will open right after.
        </p>
        <InactiveGroups userId={userId} onActivated={() => {}} />
      </div>}
    </DashboardResult>
  }

  return <div className="space-y-6">
    <PageHeader title="Join a group" description="Review the group before you decide." />
    {body}
  </div>
}

export default JoinGroupPage
