import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import Button from './Button.jsx'
import { hasUnsavedFinancialForm } from '../../app/pwaUpdate.js'

function PwaUpdatePrompt() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW()
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const root = document.getElementById('root')
    if (!root) return undefined

    const refresh = () => setHasUnsaved(hasUnsavedFinancialForm(root.querySelectorAll('form[data-financial-form="true"]')))
    const observer = new MutationObserver(refresh)
    observer.observe(root, { attributes: true, attributeFilter: ['data-dirty'], childList: true, subtree: true })
    refresh()
    return () => observer.disconnect()
  }, [])

  async function applyUpdate() {
    if (hasUnsaved || updating) return
    setError(null)
    setUpdating(true)
    try {
      await updateServiceWorker(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The update could not be applied. Please try again.')
      setUpdating(false)
    }
  }

  if (!needRefresh) return null

  return <aside role="status" aria-live="polite" className="border-b border-line bg-white px-4 py-3 shadow-sm">
    <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-ink">An app update is ready</p>
        <p className="text-muted">
          {hasUnsaved
            ? 'Save or cancel your financial changes before updating. The update is paused while this form is unsaved.'
            : 'Updating reloads the app. Save or cancel any work before continuing.'}
        </p>
        {error && <p role="alert" className="mt-1 text-negative">{error}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button onClick={() => void applyUpdate()} disabled={hasUnsaved || updating}>
          {updating ? 'Updating…' : 'Reload to update'}
        </Button>
        <Button variant="secondary" onClick={() => setNeedRefresh(false)}>Later</Button>
      </div>
    </div>
  </aside>
}

export default PwaUpdatePrompt
