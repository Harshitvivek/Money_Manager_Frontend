import { useEffect, useLayoutEffect, useRef } from 'react'
import { animate } from 'motion/mini'
import { useReducedMotion } from 'motion/react'
import { ArrowLeftRight, Ellipsis, LayoutDashboard, UsersRound, X } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'

function MobileNavigation({ open, onOpen, onClose, groupWorkspace }) {
  const dialogRef = useRef(null)
  const panelRef = useRef(null)
  const backdropRef = useRef(null)
  const returnRef = useRef(null)
  const reducedMotion = useReducedMotion()
  const { pathname } = useLocation()
  const moreActive = !['/dashboard', '/transactions', '/groups'].some((path) => pathname === path || pathname.startsWith(`${path}/`))

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const panel = panelRef.current
    const backdrop = backdropRef.current
    if (open && !dialog.open) {
      returnRef.current = {
        element: document.activeElement, location: window.location.href, x: window.scrollX, y: window.scrollY,
      }
      panel.style.transform = 'translateX(-100%)'
      backdrop.style.opacity = '0'
      dialog.showModal()
    }
    if (!dialog.open) return undefined
    let active = true
    const duration = reducedMotion ? 0 : open ? 0.22 : 0.16
    const options = { duration, ease: [0.2, 0, 0, 1] }
    const panelAnimation = animate(panel, { transform: open ? 'translateX(0%)' : 'translateX(-100%)' }, options)
    const backdropAnimation = animate(backdrop, { opacity: open ? 1 : 0 }, options)
    if (!open) Promise.all([panelAnimation, backdropAnimation]).then(() => {
      if (!active || !dialog.open) return
      dialog.close()
      const saved = returnRef.current
      if (saved?.location === window.location.href) {
        if (saved.element?.isConnected && saved.element.getClientRects().length) saved.element.focus({ preventScroll: true })
        window.scrollTo(saved.x, saved.y)
      }
      returnRef.current = null
    })
    return () => {
      active = false
      panelAnimation.stop()
      backdropAnimation.stop()
    }
  }, [open, reducedMotion])

  useEffect(() => {
    if (!open) return
    const desktop = window.matchMedia('(min-width: 48rem)')
    const closeOnDesktop = () => {
      if (desktop.matches) onClose()
    }
    desktop.addEventListener('change', closeOnDesktop)
    closeOnDesktop()
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [open, onClose])

  return <>
    {!groupWorkspace && <nav aria-label="Primary navigation" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-white px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
      {[
        ['Home', '/dashboard', LayoutDashboard], ['Activity', '/transactions', ArrowLeftRight], ['Groups', '/groups', UsersRound],
      ].map(([label, path, Icon]) => <NavLink key={path} to={path}
        className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${isActive ? 'text-brand-dark' : 'text-muted'}`}>
        <Icon size={20} aria-hidden="true" />{label}
      </NavLink>)}
      <button type="button" onClick={onOpen}
        aria-haspopup="dialog" aria-controls="mobile-navigation" aria-expanded={open}
        aria-current={moreActive ? 'page' : undefined}
        className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${moreActive ? 'text-brand-dark' : 'text-muted'}`}>
        <Ellipsis size={20} aria-hidden="true" />More
      </button>
    </nav>}
    <dialog
      ref={dialogRef}
      id="mobile-navigation"
      aria-label="Mobile navigation"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const elements = [...event.currentTarget.querySelectorAll('a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])')]
          .filter((element) => element.getClientRects().length)
        const first = elements[0]
        const last = elements[elements.length - 1]
        if (!first) return
        if (event.shiftKey && (document.activeElement === first || !event.currentTarget.contains(document.activeElement))) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && (document.activeElement === last || !event.currentTarget.contains(document.activeElement))) {
          event.preventDefault()
          first.focus()
        }
      }}
      className="mobile-navigation-dialog fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 md:hidden"
    >
      <div ref={backdropRef} aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-[rgb(13_31_25_/_48%)]" />
      <div ref={panelRef} className="absolute inset-y-0 left-0 w-[min(20rem,85vw)] bg-white">
        <button
        type="button"
        onClick={onClose}
        aria-label="Close navigation"
        className="absolute right-3 top-3 grid size-11 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
      >
        <X size={20} aria-hidden="true" />
        </button>
        <Sidebar onNavigate={onClose} more />
      </div>
    </dialog>
  </>
}

export default MobileNavigation
