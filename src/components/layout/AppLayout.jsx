import { useState } from 'react'
import Header from './Header.jsx'
import MainContent from './MainContent.jsx'
import MobileNavigation from './MobileNavigation.jsx'
import Sidebar from './Sidebar.jsx'

function AppLayout() {
  const [navigationOpen, setNavigationOpen] = useState(false)

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-white lg:block">
        <Sidebar />
      </aside>
      <MobileNavigation open={navigationOpen} onClose={() => setNavigationOpen(false)} />
      <div className="min-h-screen lg:pl-64">
        <Header navigationOpen={navigationOpen} onOpenNavigation={() => setNavigationOpen(true)} />
        <MainContent />
      </div>
    </div>
  )
}

export default AppLayout
