import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'
const TransactionsPage = lazy(() => import('./TransactionsPage.jsx'))
const TransactionDetailPage = lazy(() => import('./TransactionDetailPage.jsx'))
export function TransactionsRoute() { return <Suspense fallback={<PageLoader />}><TransactionsPage /></Suspense> }
export function TransactionDetailRoute() { return <Suspense fallback={<PageLoader />}><TransactionDetailPage /></Suspense> }
