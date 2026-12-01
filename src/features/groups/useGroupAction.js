import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/auth.store.js'
import { dashboardKeys } from '../dashboard/dashboardKeys.js'
import { groupErrorMessage, groupKeys, isStale } from './groupRules.js'

export function invalidateGroupActionEffects(client, userId) {
  return Promise.all([
    client.invalidateQueries({ queryKey: groupKeys.all(userId) }),
    client.invalidateQueries({ queryKey: dashboardKeys.groupActivity() }),
  ])
}

/**
 * Runs one group write at a time. Successful and stale (conflict/permission) results refresh this user's Groups data,
 * so controls always reflect the backend's latest answer.
 */
export function useGroupAction() {
  const client = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const lock = useRef(false)

  async function run(action, { onSuccess, onError } = {}) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError(null)
    const version = useAuthStore.getState().sessionVersion
    try {
      const result = await action()
      if (useAuthStore.getState().sessionVersion !== version) return
      await invalidateGroupActionEffects(client, userId)
      onSuccess?.(result)
    } catch (failure) {
      if (useAuthStore.getState().sessionVersion !== version) return
      setError(groupErrorMessage(failure))
      if (isStale(failure)) void invalidateGroupActionEffects(client, userId)
      if (failure?.errorCode === 'FEATURE_DISABLED') void client.invalidateQueries({ queryKey: ['capabilities'] })
      onError?.(failure)
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  return { run, pending, error, clearError: () => setError(null), userId }
}
