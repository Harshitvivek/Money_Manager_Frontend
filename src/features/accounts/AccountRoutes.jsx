import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const AccountsPage = lazy(() => import('./AccountsPage.jsx'))
const AccountDetailPage = lazy(() => import('./AccountDetailPage.jsx'))

export function AccountsRoute() {
  return <Suspense fallback={<PageLoader />}><AccountsPage /></Suspense>
}

export function AccountDetailRoute() {
  return <Suspense fallback={<PageLoader />}><AccountDetailPage /></Suspense>
}
