import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

function Modal({ open, onClose, title, children, footer, footerClassName = '', sheet = false, wide = false }) {
  const dialogRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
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
      className={sheet
        ? 'motion-panel m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-panel border border-line bg-surface p-0 pb-[env(safe-area-inset-bottom)] text-ink shadow-panel sm:m-auto sm:w-[calc(100%-2rem)] sm:max-w-lg sm:rounded-panel'
        : `motion-panel m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto rounded-panel border border-line bg-surface p-0 text-ink shadow-panel`}
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
      {footer && <div className={`flex flex-wrap justify-end gap-3 border-t border-line px-6 py-4 ${footerClassName}`}>{footer}</div>}
    </dialog>
  )
}

export default Modal
