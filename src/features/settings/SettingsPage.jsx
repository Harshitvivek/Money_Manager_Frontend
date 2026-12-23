import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { changePasswordRequest } from '../../api/auth.api.js'
import Button from '../../components/common/Button.jsx'
import Card from '../../components/common/Card.jsx'
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { useAuthStore } from '../../store/auth.store.js'
import { showAuthError } from '../auth/authErrors.js'
import { logout, logoutAll } from '../auth/session.js'
import { newPasswordHint, newPasswordSchema } from '../../schemas/auth.schema.js'

const requiredPassword = z.string().max(100, 'Use at most 100 characters.').refine((value) => value.trim().length > 0, 'This field is required.')
const schema = z.object({ currentPassword: requiredPassword, newPassword: newPasswordSchema, confirmPassword: requiredPassword })
  .refine((value) => value.newPassword === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })

function SettingsPage() {
  const [message, setMessage] = useState(null)
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const lock = useRef(false)
  const signingOut = useAuthStore((state) => state.isSigningOut)
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(schema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })
  async function submit(values) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setMessage(null)
    const version = useAuthStore.getState().sessionVersion
    try {
      await changePasswordRequest(values)
      if (useAuthStore.getState().sessionVersion !== version) return
      const revoked = await logout()
      if (revoked) useAuthStore.getState().setNotice('Password changed. Please sign in again.')
    } catch (error) {
      if (error.errorCode === 'INVALID_CREDENTIALS') {
        setError('currentPassword', { type: 'server', message: 'Current password is incorrect.' })
      } else {
        const text = showAuthError(error, setError, ['currentPassword', 'newPassword', 'confirmPassword'])
        if (text) setMessage(error.status == null ? `${text} The password change may have completed; try signing in with your new password if needed.` : text)
      }
    } finally { lock.current = false; setPending(false) }
  }
  function signOut() {
    if (confirm === 'all') void logoutAll()
    else void logout()
    setConfirm(null)
  }
  return <div className="space-y-6"><PageHeader title="Settings" description="Manage your password and sessions." />
    <Card className="p-5 sm:p-6"><h2 className="text-lg font-semibold">Change password</h2>
      <p className="mt-1 text-sm text-muted">Changing your password signs out all devices. You will need to sign in again.</p>
      <form className="mt-5 max-w-lg space-y-4" noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
        {message && <p role="alert" className="rounded-xl bg-negative-soft p-3 text-sm text-negative">{message}</p>}
        <PasswordInput label="Current password" autoComplete="current-password" maxLength={100} required error={errors.currentPassword?.message} {...register('currentPassword')} />
        <PasswordInput label="New password" autoComplete="new-password" minLength={5} maxLength={100} required hint={newPasswordHint} error={errors.newPassword?.message} {...register('newPassword', { deps: 'confirmPassword' })} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" maxLength={100} required error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" disabled={pending || signingOut}>{pending ? 'Changing password…' : 'Change password'}</Button>
      </form>
    </Card>
    <Card className="p-5 sm:p-6"><h2 className="text-lg font-semibold">Sessions</h2>
      <p className="mt-1 text-sm text-muted">Sign out from this browser or invalidate sessions on all devices.</p>
      <div className="mt-5 flex flex-wrap gap-3"><Button variant="secondary" disabled={pending || signingOut} onClick={() => setConfirm('one')}>Logout</Button>
        <Button variant="secondary" disabled={pending || signingOut} onClick={() => setConfirm('all')}>Logout from all sessions</Button></div>
    </Card>
    <ConfirmDialog open={Boolean(confirm)} onClose={() => setConfirm(null)} onConfirm={signOut} title={confirm === 'all' ? 'Logout from all sessions?' : 'Logout?'} confirmLabel="Logout">
      {confirm === 'all' ? 'This invalidates access and refresh sessions on all devices.' : 'This signs you out on this browser.'}
    </ConfirmDialog>
  </div>
}

export default SettingsPage
