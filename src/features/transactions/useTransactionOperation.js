import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/auth.store.js'
import { executeTransaction, readPendingOperation } from './pendingOperation.js'
import { invalidateOperationEffects } from './transactionQueries.js'

function snapshot(userId) {
  try {
    if (typeof userId === 'number' && !Number.isSafeInteger(userId)) throw new Error('Cannot safely identify this user for transaction recovery.')
    if (userId == null) throw new Error('Cannot identify this user for transaction recovery.')
    return { pending: readPendingOperation(String(userId)), storageError: null }
  } catch (error) {
    return { pending: null, storageError: error.message }
  }
}

function useTransactionOperation() {
  const client = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const [saved, setSaved] = useState(() => snapshot(userId))
  const { pending, storageError } = saved
  const [busy, setBusy] = useState(false)
  const [retryError, setRetryError] = useState(null)
  const [cacheError, setCacheError] = useState(null)
  const running = useRef(false)
  const sync = useCallback(() => setSaved(snapshot(userId)), [userId])
  useEffect(() => {
    window.addEventListener('storage', sync)
    window.addEventListener('focus', sync)
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('focus', sync) }
  }, [sync])

  const run = async (input = null) => {
    if (running.current) throw new Error('A transaction is already being submitted.')
    if (storageError) throw new Error(storageError)
    running.current = true
    setBusy(true)
    setRetryError(null)
    setCacheError(null)
    let invalidate = false
    let refreshCapabilities = false
    let projectionSucceeded = false
    // The operation being sent: the new input, or the saved record a retry resends.
    const target = input ?? snapshot(userId).pending
    try {
      const result = await executeTransaction(String(userId), input)
      invalidate = true
      projectionSucceeded = target?.kind?.startsWith('group-projection-') === true
      return result
    } catch (error) {
      invalidate = !error.status || error.status >= 500 || [403, 404, 408, 409, 429].includes(error.status)
      refreshCapabilities = error.errorCode === 'FEATURE_DISABLED'
      throw error
    } finally {
      sync()
      if (invalidate) {
        try {
          await invalidateOperationEffects(client, userId, target, { projectionSucceeded })
          if (refreshCapabilities) await client.invalidateQueries({ queryKey: ['capabilities'] })
        } catch {
          setCacheError('The transaction request finished, but some data could not be refreshed. Reload the page.')
        }
      }
      running.current = false
      setBusy(false)
    }
  }
  const retry = () => { void run().catch((error) => setRetryError(error.message)) }
  return { pending, storageError, busy, retryError, cacheError, run, retry }
}

export default useTransactionOperation
