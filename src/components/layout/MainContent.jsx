import { Outlet } from 'react-router-dom'

function MainContent({ bottomNavigation, groupDetail = false }) {
  return (
    <main id="main-content" className={`mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10 ${groupDetail ? 'pb-8 pt-0 sm:pt-0 md:pb-10 md:pt-6' : 'py-8 sm:py-10'} ${bottomNavigation ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10' : ''}`}>
      <Outlet />
    </main>
  )
}

export default MainContent
