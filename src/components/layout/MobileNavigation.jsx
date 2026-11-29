import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import Sidebar from './Sidebar.jsx'

function MobileNavigation({ open, onClose }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!open) return
    const desktop = window.matchMedia('(min-width: 64rem)')
    const closeOnDesktop = () => {
      if (desktop.matches) onClose()
    }
    desktop.addEventListener('change', closeOnDesktop)
    closeOnDesktop()
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [open, onClose])

  return (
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
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(20rem,85vw)] max-w-none overflow-visible bg-white p-0 lg:hidden"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close navigation"
        className="absolute right-3 top-3 grid size-11 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"
      >
        <X size={20} aria-hidden="true" />
      </button>
      <Sidebar onNavigate={onClose} />
    </dialog>
  )
}

export default MobileNavigation
