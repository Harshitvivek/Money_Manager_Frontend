import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const GroupsPage = lazy(() => import('./GroupsPage.jsx'))
const GroupWorkspace = lazy(() => import('./GroupWorkspace.jsx'))
const JoinGroupPage = lazy(() => import('./JoinGroupPage.jsx'))
const GroupDetailPage = lazy(() => import('./GroupDetailPage.jsx'))
const GroupReportsPage = lazy(() => import('./GroupReportsPage.jsx'))
const GroupExpenseCreatePage = lazy(() => import('./GroupExpenseCreatePage.jsx'))
const GroupExpenseDetailPage = lazy(() => import('./GroupExpenseDetailPage.jsx'))
const GroupExpenseChangePage = lazy(() => import('./GroupExpenseChangePage.jsx'))
const GroupSettlementsPage = lazy(() => import('./GroupSettlementsPage.jsx'))
const GroupSettlementProposePage = lazy(() => import('./GroupSettlementProposePage.jsx'))
const GroupSettlementDetailPage = lazy(() => import('./GroupSettlementDetailPage.jsx'))
const GroupReconciliationPage = lazy(() => import('./GroupReconciliationPage.jsx'))

export function GroupsRoute() { return <Suspense fallback={<PageLoader />}><GroupsPage /></Suspense> }
export function JoinGroupRoute() { return <Suspense fallback={<PageLoader />}><JoinGroupPage /></Suspense> }
export function GroupDetailRoute() { return <Suspense fallback={<PageLoader />}><GroupDetailPage /></Suspense> }
export function GroupWorkspaceRoute() { return <Suspense fallback={<PageLoader />}><GroupWorkspace><GroupDetailRoute /></GroupWorkspace></Suspense> }
export function GroupReportsRoute() { return <Suspense fallback={<PageLoader />}><GroupReportsPage /></Suspense> }
export function GroupExpenseCreateRoute() { return <Suspense fallback={<PageLoader />}><GroupExpenseCreatePage /></Suspense> }
export function GroupExpenseDetailRoute() { return <Suspense fallback={<PageLoader />}><GroupExpenseDetailPage /></Suspense> }
export function GroupExpenseCorrectRoute() { return <Suspense fallback={<PageLoader />}><GroupExpenseChangePage mode="correct" /></Suspense> }
export function GroupExpenseReverseRoute() { return <Suspense fallback={<PageLoader />}><GroupExpenseChangePage mode="reverse" /></Suspense> }
export function GroupSettlementsRoute() { return <Suspense fallback={<PageLoader />}><GroupSettlementsPage /></Suspense> }
export function GroupSettlementProposeRoute() { return <Suspense fallback={<PageLoader />}><GroupSettlementProposePage /></Suspense> }
export function GroupSettlementDetailRoute() { return <Suspense fallback={<PageLoader />}><GroupSettlementDetailPage /></Suspense> }
export function GroupReconciliationRoute() { return <Suspense fallback={<PageLoader />}><GroupReconciliationPage /></Suspense> }
