import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const LoginPage = lazy(() => import('./LoginPage.jsx'))
const RegisterPage = lazy(() => import('./RegisterPage.jsx'))

export function LoginRoute() {
  return <Suspense fallback={<PageLoader />}><LoginPage /></Suspense>
}

export function RegisterRoute() {
  return <Suspense fallback={<PageLoader />}><RegisterPage /></Suspense>
}
