import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { Plus, RefreshCw } from 'lucide-react'
import { Link, useLocation, useNavigationType, useViewTransitionState } from 'react-router-dom'
import Button from '../../components/common/Button.jsx'
import PageLoader from '../../components/common/PageLoader.jsx'
import PageHeader from '../../components/layout/PageHeader.jsx'
import { takeDashboardHandoff } from '../auth/signInHandoff.js'
import { dashboardKeys } from './dashboardKeys.js'

const DashboardPrefetch = lazy(() => import('./DashboardPrefetch.jsx'))

// Cut a rounded opening in the login snapshot. The dashboard behind it stays hit-testable.
function loginMask(left, top, right, bottom, radius) {
  // Cubic corners keep the same path commands even when the final radius is zero.
  const c = radius * 0.55228475
  const path = [
    `M0 0 H${window.innerWidth} V${window.innerHeight} H0 Z`,
    `M${left + radius} ${top} H${right - radius} c${c} 0 ${radius} ${radius - c} ${radius} ${radius}`,
    `V${bottom - radius} c0 ${c} ${c - radius} ${radius} ${-radius} ${radius}`,
    `H${left + radius} c${-c} 0 ${-radius} ${c - radius} ${-radius} ${-radius}`,
    `V${top + radius} c0 ${-c} ${radius - c} ${-radius} ${radius} ${-radius} Z`,
  ]
  return `path(evenodd, "${path.join(' ')}")`
}

function useSignInReveal() {
  const { state, key } = useLocation()
  const token = state?.dashboardHandoff
  const navigationType = useNavigationType()
  const transitioning = useViewTransitionState('/login')
  const handoff = useRef(null)

  useLayoutEffect(() => {
    if (navigationType !== 'REPLACE' || !state?.fromSignIn) return
    window.scrollTo({ left: 0, top: 0, behavior: 'instant' })
    document.getElementById('main-content')?.focus({ preventScroll: true })
  }, [key, navigationType, state])

  // The shell is ready before the lazy page. Reuse the snapshot on Strict Mode's effect replay.
  useLayoutEffect(() => {
    if (!token || navigationType !== 'REPLACE' || !transitioning) {
      handoff.current = null
      return
    }
    if (handoff.current?.token !== token) {
      const origin = takeDashboardHandoff(token, navigationType)
      if (!origin) return
      handoff.current = { token, origin }
    }
    const { top, left, width, height, borderRadius, backgroundColor } = handoff.current.origin
    const root = document.documentElement
    const right = left + width
    const bottom = top + height
    const radius = Math.min(parseFloat(borderRadius), width / 2, height / 2)
    root.style.setProperty('--signin-mask', loginMask(left, top, right, bottom, radius))
    root.style.setProperty('--signin-open', loginMask(0, 0, window.innerWidth, window.innerHeight, 0))
    root.style.setProperty('--signin-clip', `inset(${top}px calc(100% - ${right}px) calc(100% - ${bottom}px) ${left}px round ${borderRadius})`)
    root.style.setProperty('--signin-tint', backgroundColor)
    root.classList.add('signin-reveal')
    return () => {
      root.classList.remove('signin-reveal')
      root.style.removeProperty('--signin-mask')
      root.style.removeProperty('--signin-open')
      root.style.removeProperty('--signin-clip')
      root.style.removeProperty('--signin-tint')
    }
  }, [token, navigationType, transitioning])
}

function DashboardRoute() {
  useSignInReveal()
  const client = useQueryClient()
  const fetching = useIsFetching({ queryKey: dashboardKeys.all })
  const [DashboardPage, setDashboardPage] = useState(null)
  const [ready, setReady] = useState(false)

  // Commit the loaded page immediately instead of waiting for Suspense's fallback throttle.
  useEffect(() => {
    let active = true
    import('./DashboardPage.jsx').then(
      (module) => { if (active) setDashboardPage(() => module.default) },
      (error) => { if (active) setDashboardPage(() => { throw error }) },
    )
    return () => { active = false }
  }, [])

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Your overview"
        title="A clearer view of your money"
        description="A snapshot of your accounts, activity, and outstanding loans."
        actions={<><Link to="/transactions" state={{ addTransaction: true }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus size={18} aria-hidden="true" />Add transaction</Link>
          <Button variant="secondary" disabled={!DashboardPage || fetching > 0} onClick={() => void client.invalidateQueries({ queryKey: dashboardKeys.all })}><RefreshCw size={17} aria-hidden="true" />{fetching > 0 ? 'Refreshing…' : 'Refresh'}</Button></>}
      />
      {!ready && <Suspense fallback={null}><DashboardPrefetch /></Suspense>}
      {DashboardPage ? <DashboardPage onReady={setReady} /> : (
        <div>
          <PageLoader label="Loading your dashboard" />
          <p className="text-center text-sm text-muted" aria-hidden="true">Loading your dashboard…</p>
        </div>
      )}
    </div>
  )
}

export default DashboardRoute
