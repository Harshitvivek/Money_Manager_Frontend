import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useViewTransitionState } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import MobileNumberInput from './MobileNumberInput.jsx'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { loginSchema } from '../../schemas/auth.schema.js'
import { useAuthStore } from '../../store/auth.store.js'
import AuthLayout from './AuthLayout.jsx'
import { showAuthError } from './authErrors.js'
import { login, logout } from './session.js'
import { safeReturnPath } from '../../app/returnPath.js'
import { clearDashboardHandoff, prepareDashboardHandoff, updateDashboardHandoff } from './signInHandoff.js'

function LoginPage() {
  const [error, setErrorMessage] = useState(null)
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const submitButton = useRef(null)
  const handoffToken = useRef(null)
  const transitioning = useViewTransitionState('/dashboard')
  const mounted = useRef(false)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isSigningOut = useAuthStore((state) => state.isSigningOut)
  const logoutFailed = useAuthStore((state) => state.logoutFailed)
  const notice = useAuthStore((state) => state.notice)
  const location = useLocation()
  const navigate = useNavigate()
  const { register, handleSubmit, setError, formState: { errors } } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { mobileNumber: '', password: '' },
  })

  const destination = safeReturnPath(location.state?.from)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      // The destination consumes the snapshot in its layout effect before this passive cleanup.
      clearDashboardHandoff(handoffToken.current)
    }
  }, [])

  useLayoutEffect(() => {
    const token = handoffToken.current
    if (!transitioning || !token) return
    const measure = () => updateDashboardHandoff(token, submitButton.current)
    measure()
    const controller = new AbortController()
    for (const viewport of [window, window.visualViewport]) {
      viewport?.addEventListener('resize', measure, { signal: controller.signal })
      viewport?.addEventListener('scroll', measure, { signal: controller.signal })
    }
    return () => controller.abort()
  }, [transitioning])

  // During interactive sign-in, keep the form mounted until onSubmit navigates.
  if (isAuthenticated && !pending) return <Navigate to={destination} replace />

  async function onSubmit(credentials) {
    if (submitting.current || isSigningOut) return
    submitting.current = true
    setPending(true)
    setErrorMessage(null)
    try {
      await login(credentials)
    } catch (loginError) {
      submitting.current = false
      if (mounted.current) {
        setErrorMessage(showAuthError(loginError, setError, ['mobileNumber', 'password']))
        setPending(false)
      }
      return
    }
    if (!mounted.current) return
    const token = prepareDashboardHandoff(destination, submitButton.current)
    handoffToken.current = token
    navigate(destination, {
      replace: true,
      state: { fromSignIn: true, dashboardHandoff: token },
      viewTransition: Boolean(token),
    })
  }

  return (
    <AuthLayout split title="Welcome back" description="Sign in to your financial workspace.">
      {location.state?.registrationSuccess && <p role="status" className="mt-5 rounded-xl bg-brand-soft p-3 text-sm text-brand-dark">Account created. You can now sign in.</p>}
      {notice && <p role="alert" className="mt-5 rounded-xl bg-negative-soft p-3 text-sm text-negative">{notice}</p>}
      {logoutFailed && <Button variant="secondary" className="mt-3" disabled={isSigningOut} onClick={() => void logout()}>Retry sign-out</Button>}
      {error && <p role="alert" className="mt-5 rounded-xl bg-negative-soft p-3 text-sm text-negative">{error}</p>}
      <form onSubmit={(event) => void handleSubmit(onSubmit)(event)} noValidate aria-busy={pending} className="mt-8">
        <fieldset disabled={pending || isSigningOut} className="min-w-0 space-y-5">
          <MobileNumberInput error={errors.mobileNumber?.message} {...register('mobileNumber')} />
          <PasswordInput label="Password" autoComplete="current-password" required maxLength={100} error={errors.password?.message} {...register('password')} />
          <Button ref={submitButton} type="submit" className="signin-submit w-full disabled:opacity-100!" disabled={pending || isSigningOut}>
            {isSigningOut ? 'Signing out…' : pending ? 'Signing in…' : 'Sign in'}
            {pending ? <LoaderCircle size={18} aria-hidden="true" className="motion-safe:animate-spin" /> : <ArrowRight size={18} aria-hidden="true" className="signin-submit-arrow" />}
          </Button>
        </fieldset>
      </form>
      <span role="status" className="sr-only">{pending ? 'Signing in…' : ''}</span>
      <p className="mt-6 text-center text-sm text-muted">
        New to Money Manager?{' '}
        <Link to="/register" state={location.state?.from ? { from: location.state.from } : undefined}
          aria-disabled={pending || isSigningOut} tabIndex={pending || isSigningOut ? -1 : undefined}
          onClick={(event) => { if (pending || isSigningOut) event.preventDefault() }}
          className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:text-brand-dark hover:underline">Create an account</Link>
      </p>
    </AuthLayout>
  )
}

export default LoginPage
