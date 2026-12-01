import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import MobileNumberInput from './MobileNumberInput.jsx'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { loginSchema } from '../../schemas/auth.schema.js'
import { useAuthStore } from '../../store/auth.store.js'
import AuthLayout from './AuthLayout.jsx'
import { showAuthError } from './authErrors.js'
import { login, logout } from './session.js'
import { safeReturnPath } from '../../app/returnPath.js'

function LoginPage() {
  const [error, setErrorMessage] = useState(null)
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isSigningOut = useAuthStore((state) => state.isSigningOut)
  const logoutFailed = useAuthStore((state) => state.logoutFailed)
  const notice = useAuthStore((state) => state.notice)
  const location = useLocation()
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { mobileNumber: '', password: '' },
  })

  if (isAuthenticated) return <Navigate to={safeReturnPath(location.state?.from)} replace />

  async function onSubmit(credentials) {
    if (submitting.current || isSigningOut) return
    submitting.current = true
    setPending(true)
    setErrorMessage(null)
    try {
      await login(credentials)
    } catch (loginError) {
      setErrorMessage(showAuthError(loginError, setError, ['mobileNumber', 'password']))
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <AuthLayout title="Welcome back" description="Sign in to your financial workspace.">
      {location.state?.registrationSuccess && <p role="status" className="mt-5 rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Account created. You can now sign in.</p>}
      {notice && <p role="alert" className="mt-5 rounded-xl bg-negative-soft p-3 text-sm text-negative">{notice}</p>}
      {logoutFailed && <Button variant="secondary" className="mt-3" disabled={isSigningOut} onClick={() => void logout()}>Retry sign-out</Button>}
      {error && <p role="alert" className="mt-5 rounded-xl bg-negative-soft p-3 text-sm text-negative">{error}</p>}
      <form onSubmit={(event) => void handleSubmit(onSubmit)(event)} noValidate className="mt-6 space-y-5">
        <MobileNumberInput error={errors.mobileNumber?.message} {...register('mobileNumber')} />
        <PasswordInput label="Password" autoComplete="current-password" required maxLength={100} error={errors.password?.message} {...register('password')} />
        <Button type="submit" className="w-full" disabled={pending || isSigningOut}>
          {isSigningOut ? 'Signing out…' : pending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to Money Manager?{' '}
        <Link to="/register" state={location.state?.from ? { from: location.state.from } : undefined} className="font-semibold text-brand hover:text-brand-dark">Create an account</Link>
      </p>
    </AuthLayout>
  )
}

export default LoginPage
