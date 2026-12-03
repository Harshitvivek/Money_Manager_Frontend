import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { ShieldCheck, UsersRound } from 'lucide-react'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import EmptyState from '../../components/common/EmptyState.jsx'
import Input from '../../components/common/Input.jsx'
import SkeletonLoader from '../../components/common/SkeletonLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import { useCapabilities } from '../personal/personalQueries.js'
import GroupIdentityCard from './GroupIdentityCard.jsx'
import GroupsOverview from './GroupsOverview.jsx'
import { membershipEnabled } from './groupRules.js'
import {
  activateWithRecovery, activationErrorMessage, activationFormSchema, clearPendingActivation, groupIdentityKey,
  groupIdentityOptions, groupsEnabled, readPendingActivation, usernameInputProps,
} from './groupActivation.js'

function ActivationForm({ userId, onActivated }) {
  const client = useQueryClient()
  const [pendingRecord] = useState(() => readPendingActivation(userId))
  const [message, setMessage] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const lock = useRef(false)
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(activationFormSchema), defaultValues: { username: pendingRecord?.username ?? '' },
  })

  async function submit(values) {
    if (lock.current) return
    lock.current = true
    setSubmitting(true)
    setMessage(null)
    const version = useAuthStore.getState().sessionVersion
    try {
      const identity = await activateWithRecovery(userId, values.username)
      if (useAuthStore.getState().sessionVersion !== version) return
      await client.cancelQueries({ queryKey: groupIdentityKey(userId) })
      client.setQueryData(groupIdentityKey(userId), identity)
      onActivated()
    } catch (error) {
      if (useAuthStore.getState().sessionVersion !== version) return
      const mapped = activationErrorMessage(error)
      if (mapped.username) setError('username', { type: 'server', message: mapped.username }, { shouldFocus: true })
      else setMessage(mapped.form)
      if (error.errorCode === 'GROUP_IDENTITY_IMMUTABLE') void client.invalidateQueries({ queryKey: groupIdentityKey(userId) })
      if (error.errorCode === 'FEATURE_DISABLED') void client.invalidateQueries({ queryKey: ['capabilities'] })
    } finally {
      lock.current = false
      setSubmitting(false)
    }
  }

  return <form className="max-w-lg space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
    {pendingRecord && !message && <p role="status" className="rounded-xl bg-canvas p-3 text-sm text-ink">
      An earlier activation for <strong>@{pendingRecord.username}</strong> may not have finished. Submit it again to
      retry safely; it will not create a second identity.
    </p>}
    {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
    <Input label="Username" required prefix="@" error={errors.username?.message}
      hint="3–30 English letters, digits or underscores, starting with a letter. Not case-sensitive."
      {...usernameInputProps} {...register('username')} />
    <p className="text-sm text-muted">You can't change your username after activation. A user code will be generated for you.</p>
    <Button type="submit" className="w-full sm:w-auto" disabled={submitting}>{submitting ? 'Activating…' : 'Activate Groups'}</Button>
  </form>
}

export function InactiveGroups({ userId, onActivated }) {
  return <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
    <Card className="space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">Activate Groups</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Groups lets you share expenses with people you invite. It is optional and nothing changes until you activate it.
        </p>
      </div>
      <ActivationForm userId={userId} onActivated={onActivated} />
    </Card>
    <Card className="space-y-4 p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
        <ShieldCheck size={20} className="text-brand" aria-hidden="true" /> What others can see
      </h2>
      <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-muted">
        <li>Only your display name, username and user code are visible to people who look you up.</li>
        <li>Your mobile number, money accounts, balances and transactions are never shown.</li>
        <li>People can find you only by your exact username or user code. There is no public directory or search.</li>
        <li>Your username and code help others invite you. They are not passwords and give no access to your account.</li>
      </ul>
      <h3 className="pt-2 text-sm font-semibold text-ink">Username requirements</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
        <li>3 to 30 characters: English letters, digits and underscores.</li>
        <li>Must start with a letter. Letter case is ignored; it is saved in lowercase.</li>
        <li>Some names (for example admin, support or groups) are reserved.</li>
        <li>It cannot be changed after activation.</li>
      </ul>
    </Card>
  </div>
}

function ActiveGroups({ userId, identity, justActivated, writable, projection }) {
  // An uncertain activation that actually succeeded leaves a saved key; the confirmed identity resolves it.
  useEffect(() => { clearPendingActivation(userId) }, [userId])
  return <div className="space-y-6">
    <Card className="p-5 sm:p-6">
      {justActivated && <p role="status" className="mb-5 rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Groups is active. Copy your user code, then create or join a group below.</p>}
      <details open={justActivated || undefined}>
        <summary className="min-h-11 cursor-pointer text-lg font-semibold text-ink">Your Groups identity</summary>
        <GroupIdentityCard identity={identity} />
      </details>
      {projection && <Link to="/groups/reconciliation" className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas">
        Review personal reconciliation
      </Link>}
    </Card>
    <GroupsOverview userId={userId} writable={writable} />
  </div>
}

function GroupsPage() {
  const userId = useAuthStore((state) => state.user?.id)
  const capabilities = useCapabilities()
  const enabled = groupsEnabled(capabilities.data)
  const identity = useQuery({ ...groupIdentityOptions(userId), enabled })
  const [justActivated, setJustActivated] = useState(false)

  if (capabilities.isPending) {
    return <div className="space-y-6"><PageHeader title="Groups" /><SkeletonLoader label="Loading Groups" className="h-32 w-full" /></div>
  }
  if (capabilities.isError) {
    return <div className="space-y-6"><PageHeader title="Groups" />
      <Card><div role="alert"><EmptyState icon={UsersRound} title="Unable to check Groups availability"
        description={capabilities.error?.errorCode === 'INVALID_CAPABILITIES_RESPONSE'
          ? 'The feature availability response was invalid. Please try again.'
          : 'Feature availability could not be checked. Please try again.'}
        action={<Button variant="secondary" disabled={capabilities.isFetching}
          onClick={() => void capabilities.refetch()}>{capabilities.isFetching ? 'Checking…' : 'Retry'}</Button>} /></div></Card>
    </div>
  }
  if (!enabled) {
    return <div className="space-y-6"><PageHeader title="Groups" />
      <Card><EmptyState icon={UsersRound} title="Groups isn't available"
        description="Groups is not enabled for this service yet."
        action={<Link to="/dashboard" className="font-semibold text-brand hover:text-brand-dark">Back to dashboard</Link>} /></Card>
    </div>
  }
  return <div className="space-y-6">
    <PageHeader title="Groups" description="Share expenses with people you invite. Your personal finances stay private." />
    <DashboardResult query={identity} label="Groups identity">{(data) => data.activated
      ? <ActiveGroups userId={userId} identity={data} justActivated={justActivated} writable={membershipEnabled(capabilities.data)}
        projection={capabilities.data?.groupPersonalProjection === true} />
      : <InactiveGroups userId={userId} onActivated={() => setJustActivated(true)} />}
    </DashboardResult>
  </div>
}

export default GroupsPage
