import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { getCurrentUser, updateCurrentUser } from '../../api/user.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import DateDisplay from '../../components/common/DateDisplay.jsx'
import Input from '../../components/common/Input.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import DashboardResult from '../dashboard/DashboardResult.jsx'
import GroupIdentityCard from '../groups/GroupIdentityCard.jsx'
import { groupIdentityOptions, groupsEnabled } from '../groups/groupActivation.js'
import { capabilitiesOptions } from '../personal/personalQueries.js'

const schema = z.object({ displayName: z.string().trim().min(1, 'Enter a display name.').max(100, 'Use at most 100 characters.') })

function ProfileEditor({ user, onCancel, onSaved }) {
  const [message, setMessage] = useState(null)
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { displayName: user.displayName || '' } })
  async function submit(values) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage(null)
    const version = useAuthStore.getState().sessionVersion
    try {
      const updated = await updateCurrentUser(values.displayName)
      if (useAuthStore.getState().sessionVersion !== version) return
      if (String(updated.id) !== String(user.id)) throw new Error('The service returned a different user profile.')
      await onSaved(updated, version)
    } catch (error) {
      if (typeof error.errors?.displayName === 'string') setError('displayName', { type: 'server', message: error.errors.displayName })
      else setMessage(error.message)
    } finally { lock.current = false; setPending(false) }
  }
  return <form className="mt-5 max-w-lg space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
    {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
    <Input label="Display name" required maxLength={100} error={errors.displayName?.message} {...register('displayName')} />
    <div className="flex flex-wrap gap-3"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button><Button variant="secondary" disabled={pending} onClick={onCancel}>Cancel</Button></div>
  </form>
}

function GroupIdentitySection({ userId }) {
  const capabilities = useQuery(capabilitiesOptions())
  const enabled = groupsEnabled(capabilities.data)
  const identity = useQuery({ ...groupIdentityOptions(userId), enabled })
  if (!enabled) return null
  return <Card className="p-5 sm:p-6">
    <h2 className="mb-4 text-lg font-semibold text-ink">Groups identity</h2>
    <DashboardResult query={identity} label="Groups identity">{(data) => data.activated
      ? <GroupIdentityCard identity={data} />
      : <p className="text-sm leading-6 text-muted">Groups is not active on your account. <Link to="/groups" className="font-semibold text-brand hover:text-brand-dark">Learn about Groups and activate it</Link> when you're ready.</p>}
    </DashboardResult>
  </Card>
}

function ProfilePage() {
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const client = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const key = ['profile', String(userId)]
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => getCurrentUser({ signal }), retry: 1 })
  async function onSaved(user, version) {
    await client.cancelQueries({ queryKey: key })
    if (useAuthStore.getState().sessionVersion !== version) return
    client.setQueryData(key, user)
    useAuthStore.getState().setAuthenticated(user)
    setEditing(false)
    setSaved(true)
  }
  return <div className="space-y-6"><PageHeader title="Profile" description="View your account details and update your display name." />
    <Card className="p-5 sm:p-6"><DashboardResult query={query} label="profile">{(user) => <>
      {saved && <p role="status" className="mb-5 rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Profile updated.</p>}
      <dl className="grid gap-5 sm:grid-cols-2">
        <div><dt className="text-sm text-muted">Display name</dt><dd className="mt-1 break-words font-semibold">{user.displayName || 'Not set'}</dd></div>
        <div><dt className="text-sm text-muted">Mobile number</dt><dd className="mt-1">{user.mobileNumber || '—'}</dd></div>
        <div><dt className="text-sm text-muted">Status</dt><dd className="mt-1">{user.status || '—'}</dd></div>
        <div><dt className="text-sm text-muted">Member since</dt><dd className="mt-1"><DateDisplay value={user.createdAt} /></dd></div>
      </dl>
      {editing ? <ProfileEditor user={user} onCancel={() => setEditing(false)} onSaved={onSaved} /> :
        <Button className="mt-6" variant="secondary" onClick={() => { setSaved(false); setEditing(true) }}>Edit display name</Button>}
    </>}</DashboardResult></Card>
    <GroupIdentitySection userId={userId} />
  </div>
}

export default ProfilePage
