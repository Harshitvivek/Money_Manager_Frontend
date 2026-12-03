import { Outlet } from 'react-router-dom'

function MainContent({ bottomNavigation }) {
  return (
    <main id="main-content" className={`mx-auto w-full max-w-7xl px-5 py-8 sm:px-8 sm:py-10 lg:px-10 ${bottomNavigation ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10' : ''}`}>
      <Outlet />
    </main>
  )
}

export default MainContent
