import { lazy, Suspense } from 'react'
import PageLoader from '../../components/common/PageLoader.jsx'

const ReportsPage = lazy(() => import('./ReportsPage.jsx'))
const ProfilePage = lazy(() => import('../profile/ProfilePage.jsx'))
const SettingsPage = lazy(() => import('../settings/SettingsPage.jsx'))

export function ReportsRoute() { return <Suspense fallback={<PageLoader />}><ReportsPage /></Suspense> }
export function ProfileRoute() { return <Suspense fallback={<PageLoader />}><ProfilePage /></Suspense> }
export function SettingsRoute() { return <Suspense fallback={<PageLoader />}><SettingsPage /></Suspense> }
