import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { registerRequest } from '../../api/auth.api.js'
import Button from '../../components/common/Button.jsx'
import MobileNumberInput from './MobileNumberInput.jsx'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { registrationSchema } from '../../schemas/auth.schema.js'
import { useAuthStore } from '../../store/auth.store.js'
import AuthLayout from './AuthLayout.jsx'
import { showAuthError } from './authErrors.js'

function RegisterPage() {
  const [error, setErrorMessage] = useState(null)
  const [pending, setPending] = useState(false)
  const submission = useRef(null)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const navigate = useNavigate()
  const from = useLocation().state?.from
  const returnState = typeof from === 'string' ? { from } : {}
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(registrationSchema),
    defaultValues: { mobileNumber: '', password: '', confirmPassword: '' },
  })

  useEffect(() => () => submission.current?.abort(), [])

  if (isAuthenticated) return <Navigate to="/dashboard" replace />

  async function onSubmit(credentials) {
    if (submission.current) return
    const controller = new AbortController()
    submission.current = controller
    setPending(true)
    setErrorMessage(null)
    try {
      await registerRequest(credentials, { signal: controller.signal })
      if (!controller.signal.aborted) {
        navigate('/login', { replace: true, state: { registrationSuccess: true, ...returnState } })
      }
    } catch (registrationError) {
      if (!controller.signal.aborted) {
        setErrorMessage(showAuthError(registrationError, setError, ['mobileNumber', 'password', 'confirmPassword']))
      }
    } finally {
      if (!controller.signal.aborted) setPending(false)
      submission.current = null
    }
  }

  return (
    <AuthLayout title="Create your account" description="Start building a clearer picture of your finances.">
      {error && <p role="alert" className="mt-5 rounded-xl bg-negative-soft p-3 text-sm text-negative">{error}</p>}
      <form onSubmit={(event) => void handleSubmit(onSubmit)(event)} noValidate className="mt-6 space-y-5">
        <MobileNumberInput error={errors.mobileNumber?.message} {...register('mobileNumber')} />
        <PasswordInput label="Password" autoComplete="new-password" required maxLength={100} hint="Use at least 12 characters with uppercase, lowercase, and a digit; maximum 72 UTF-8 bytes." error={errors.password?.message} {...register('password', { deps: 'confirmPassword' })} />
        <PasswordInput label="Confirm password" autoComplete="new-password" required maxLength={100} error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" className="w-full" disabled={pending}>{pending ? 'Creating account…' : 'Create account'}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to="/login" state={typeof from === 'string' ? { from } : undefined} className="font-semibold text-brand hover:text-brand-dark">Sign in</Link>
      </p>
    </AuthLayout>
  )
}

export default RegisterPage
