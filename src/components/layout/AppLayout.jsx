import { useEffect, useState } from 'react'
import { useBlocker, useLocation } from 'react-router-dom'
import { hasUnsavedFinancialForm } from '../../app/pwaUpdate.js'
import { clearDashboardHandoff } from '../../features/auth/signInHandoff.js'
import Header from './Header.jsx'
import MainContent from './MainContent.jsx'
import MobileNavigation from './MobileNavigation.jsx'
import Sidebar from './Sidebar.jsx'

function AppLayout() {
  const [navigationOpen, setNavigationOpen] = useState(false)
  const location = useLocation()
  const { pathname } = location
  const groups = pathname === '/groups' || pathname.startsWith('/groups/')
  const groupWorkspace = /^\/groups\/[1-9]\d*(?:\/|$)/.test(pathname)
  const groupDetail = /^\/groups\/[1-9]\d*\/?$/.test(pathname)
  const groupCreate = /^\/groups\/[1-9]\d*\/expenses\/new\/?$/.test(pathname)
  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) =>
    historyAction !== 'REPLACE' && !(historyAction === 'PUSH' && nextLocation.state?.financialWriteCompleted === true)
    && currentLocation.pathname !== nextLocation.pathname
    && hasUnsavedFinancialForm(document.querySelectorAll('form[data-financial-form="true"]')))

  useEffect(() => {
    if (pathname !== '/dashboard' && pathname !== '/dashboard/') clearDashboardHandoff()
  }, [pathname])

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('You have unsaved financial changes. Leave this page?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  useEffect(() => {
    const warn = (event) => {
      if (hasUnsavedFinancialForm(document.querySelectorAll('form[data-financial-form="true"]'))) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  return (
    <div className={`min-h-screen bg-canvas ${groups ? 'groups-theme' : ''}`}>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-20 border-r border-line bg-white md:block lg:w-64">
        <div className="h-full lg:hidden"><Sidebar compact /></div>
        <div className="hidden h-full lg:block"><Sidebar /></div>
      </aside>
      <MobileNavigation open={navigationOpen} onOpen={() => setNavigationOpen(true)} onClose={() => setNavigationOpen(false)} groupWorkspace={groupWorkspace} />
      <div className="min-h-screen md:pl-20 lg:pl-64">
        <Header compactGroupDetail={groupDetail} hideOnMobile={groupCreate} />
        <MainContent bottomNavigation={!groupWorkspace} groupDetail={groupDetail || groupCreate} />
      </div>
    </div>
  )
}

export default AppLayout
