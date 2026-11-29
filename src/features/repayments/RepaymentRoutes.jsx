import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'
const RepaymentsPage = lazy(() => import('./RepaymentsPage.jsx'))
const RepaymentHistoryPage = lazy(() => import('./RepaymentHistoryPage.jsx'))
const RepaymentDetailPage = lazy(() => import('./RepaymentDetailPage.jsx'))
export function RepaymentsRoute() { return <Suspense fallback={<PageLoader />}><RepaymentsPage /></Suspense> }
export function RepaymentHistoryRoute() { return <Suspense fallback={<PageLoader />}><RepaymentHistoryPage /></Suspense> }
export function RepaymentDetailRoute() { return <Suspense fallback={<PageLoader />}><RepaymentDetailPage /></Suspense> }
