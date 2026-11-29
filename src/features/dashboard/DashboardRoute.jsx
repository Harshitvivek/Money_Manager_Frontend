import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const DashboardPage = lazy(() => import('./DashboardPage.jsx'))

function DashboardRoute() {
  return <Suspense fallback={<PageLoader />}><DashboardPage /></Suspense>
}

export default DashboardRoute
