import { useLayoutEffect, useRef } from 'react'
import { animate } from 'motion/mini'
import { useReducedMotion } from 'motion/react'
import { Outlet, useLocation } from 'react-router-dom'
import { shouldFadeNavigation } from './navigationMotion.js'

function MainContent({ bottomNavigation, groupDetail = false }) {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const contentRef = useRef(null)
  const reducedMotion = useReducedMotion()

  useLayoutEffect(() => {
    const previous = previousPath.current
    previousPath.current = pathname
    if (!shouldFadeNavigation(previous, pathname) || reducedMotion) return undefined
    const content = contentRef.current
    const animation = animate(content, { opacity: [0, 1] }, { duration: 0.14, ease: [0.2, 0, 0, 1] })
    animation.then(() => { content.style.removeProperty('opacity') })
    return () => {
      animation.stop()
      content.style.removeProperty('opacity')
    }
  }, [pathname, reducedMotion])

  return (
    <main id="main-content" tabIndex={-1} className={`mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10 ${groupDetail ? 'pb-8 pt-0 sm:pt-0 md:pb-10 md:pt-6' : 'py-8 sm:py-10'} ${bottomNavigation ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10' : ''}`}>
      <div ref={contentRef}><Outlet /></div>
    </main>
  )
}

export default MainContent
