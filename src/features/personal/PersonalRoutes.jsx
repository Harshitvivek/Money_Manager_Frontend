import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'
const PersonalOperationPage = lazy(() => import('./PersonalOperationPage.jsx'))
const DebtDetailPage = lazy(() => import('./DebtDetailPage.jsx'))
export function PersonalOperationRoute() { return <Suspense fallback={<PageLoader />}><PersonalOperationPage /></Suspense> }
export function DebtDetailRoute() { return <Suspense fallback={<PageLoader />}><DebtDetailPage /></Suspense> }
