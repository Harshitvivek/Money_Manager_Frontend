import { useEffect, useRef } from 'react'
import { ArrowLeftRight, Ellipsis, LayoutDashboard, UsersRound, X } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'

function MobileNavigation({ open, onOpen, onClose, groupWorkspace }) {
  const dialogRef = useRef(null)
  const { pathname } = useLocation()
  const moreActive = !['/dashboard', '/transactions', '/groups'].some((path) => pathname === path || pathname.startsWith(`${path}/`))

  useEffect(() => {
    const dialog = dialogRef.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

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
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="motion-panel fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(20rem,85vw)] max-w-none overflow-visible bg-white p-0 md:hidden"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close navigation"
        className="absolute right-3 top-3 grid size-11 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
      >
        <X size={20} aria-hidden="true" />
      </button>
      <Sidebar onNavigate={onClose} more />
    </dialog>
  </>
}

export default MobileNavigation
