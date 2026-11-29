import Button from './Button.jsx'
import Modal from './Modal.jsx'

function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false, pending = false }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>{cancelLabel}</Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} disabled={pending}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-sm leading-6 text-muted">{children}</div>
    </Modal>
  )
}

export default ConfirmDialog
