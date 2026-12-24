import { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react'
import { animate } from 'motion/mini'
import { AnimatePresence, useIsPresent, usePresence, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'

function ModalSurface({ open, onClose, title, children, footer, footerClassName = '', sheet = false, wide = false,
  className = '', mobileHeader, fitViewport = false }) {
  const dialogRef = useRef(null)
  const returnRef = useRef(null)
  const [present, safeToRemove] = usePresence()
  const reducedMotion = useReducedMotion()
  const titleId = useId()

  const restoreFocus = useCallback(() => {
    const saved = returnRef.current
    returnRef.current = null
    if (saved?.location !== window.location.href || !saved.element?.isConnected) return
    const active = document.activeElement
    if (active === document.body || active === saved.element || dialogRef.current?.contains(active)) {
      saved.element.focus({ preventScroll: true })
    }
  }, [])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const visible = open && present
    const mobileSheet = window.matchMedia('(max-width: 767px)').matches && (sheet || fitViewport)
    const offset = reducedMotion ? 0 : mobileSheet ? 40 : 12
    if (visible && !dialog.open) {
      returnRef.current = { element: document.activeElement, location: window.location.href }
      dialog.style.opacity = reducedMotion ? '1' : '0'
      dialog.style.transform = `translateY(${offset}px)`
      dialog.showModal()
    }
    if (!dialog.open) {
      if (!present) safeToRemove?.()
      return undefined
    }
    let active = true
    const animation = animate(dialog, {
      opacity: visible ? 1 : 0,
      transform: `translateY(${visible ? 0 : offset}px)`,
    }, {
      duration: reducedMotion ? 0 : visible ? mobileSheet ? 0.3 : 0.24 : 0.18,
      ease: visible ? [0.16, 1, 0.3, 1] : [0.4, 0, 1, 1],
    })
    animation.then(() => {
      if (!active || visible) return
      dialog.close()
      restoreFocus()
      if (!present) safeToRemove?.()
    })
    return () => { active = false; animation.stop() }
  }, [open, present, reducedMotion, sheet, fitViewport, safeToRemove, restoreFocus])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    return () => {
      if (dialog.open) dialog.close()
      restoreFocus()
    }
  }, [restoreFocus])

  useEffect(() => {
    const viewport = window.visualViewport
    if (!open || !fitViewport || !viewport) return undefined
    const dialog = dialogRef.current
    const update = () => {
      dialog.style.setProperty('--sheet-height', `${viewport.height}px`)
      dialog.style.setProperty('--sheet-top', `${viewport.offsetTop}px`)
      dialog.style.setProperty('--sheet-bottom', `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      for (const name of ['--sheet-height', '--sheet-top', '--sheet-bottom']) dialog.style.removeProperty(name)
    }
  }, [open, fitViewport])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      inert={!open || !present || undefined}
      data-motion-closing={!open || !present || undefined}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (open && present) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (open && present) onClose()
        }
      }}
      onClick={(event) => {
        if (open && present && event.target === event.currentTarget) onClose()
      }}
      className={`${sheet
        ? 'motion-panel m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-panel border border-line bg-surface p-0 pb-[env(safe-area-inset-bottom)] text-ink shadow-panel sm:m-auto sm:w-[calc(100%-2rem)] sm:max-w-lg sm:rounded-panel'
        : `motion-panel m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto rounded-panel border border-line bg-surface p-0 text-ink shadow-panel`} ${className}`}
    >
      {mobileHeader}
      <div className="modal-header flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="modal-body px-6 py-5">{children}</div>
      {footer && <div className={`modal-footer flex flex-wrap justify-end gap-3 border-t border-line px-6 py-4 ${footerClassName}`}>{footer}</div>}
    </dialog>
  )
}

function Modal(props) {
  const present = useIsPresent()
  return <AnimatePresence propagate>
    {props.open && present && <ModalSurface key="dialog" {...props} />}
  </AnimatePresence>
}

export default Modal
