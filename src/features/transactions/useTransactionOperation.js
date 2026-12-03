import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/auth.store.js'
import { confirmedSettlementPosition, rememberConfirmedBalance, rememberConfirmedFeed } from '../groups/groupMotion.js'
import { groupSettlementQueries } from '../groups/groupSettlementQueries.js'
import { executeTransaction, readPendingOperation, resolvePendingOperation } from './pendingOperation.js'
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
  const [recoveryMessage, setRecoveryMessage] = useState(null)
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
    setRecoveryMessage(null)
    setCacheError(null)
    let invalidate = false
    let refreshCapabilities = false
    let projectionSucceeded = false
    let groupWriteSucceeded = false
    // The operation being sent: the new input, or the saved record a retry resends.
    const target = input ?? snapshot(userId).pending
    try {
      const result = await executeTransaction(String(userId), input)
      if (target?.kind?.startsWith('group-')) {
        groupWriteSucceeded = true
        rememberConfirmedFeed(userId, target, result)
      }
      if (target?.kind === 'group-settlement-respond') {
        const options = groupSettlementQueries.detail(userId, target.groupId, target.settlementId)
        let settlement = client.getQueryData(options.queryKey)
        if (!settlement && target.action === 'confirm' && result.resourceType === 'GROUP_SETTLEMENT'
            && result.resourceId === target.settlementId && result.receiptId) {
          try {
            settlement = await client.fetchQuery(options)
          } catch {
            setCacheError('The payment was confirmed, but its balance details could not be refreshed. Reload the page.')
          }
        }
        const positionId = confirmedSettlementPosition(target, result, settlement)
        if (positionId) rememberConfirmedBalance(userId, target.groupId, positionId, target.payload.expectedPositionRevision)
      }
      invalidate = true
      projectionSucceeded = target?.kind?.startsWith('group-projection-') === true
        || (target?.kind === 'group-expense-create' && Boolean(target.payload.myPersonalPosting))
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
          if (groupWriteSucceeded) await client.invalidateQueries({
            queryKey: ['group-financial-feed', String(userId), String(target.groupId)], exact: true, refetchType: 'none',
          })
          if (refreshCapabilities) await client.invalidateQueries({ queryKey: ['capabilities'] })
        } catch {
          setCacheError('The transaction request finished, but some data could not be refreshed. Reload the page.')
        }
      }
      running.current = false
      setBusy(false)
    }
  }
  const retry = async () => {
    try {
      const result = await run()
      setRecoveryMessage('The original operation was confirmed.')
      return result
    } catch (error) {
      setRetryError(error.message)
      return null
    }
  }
  const resolve = async () => {
    if (running.current || storageError) return
    running.current = true
    setBusy(true)
    setRetryError(null)
    setRecoveryMessage(null)
    try {
      const outcome = await resolvePendingOperation(String(userId))
      setRecoveryMessage(outcome === 'NOT_APPLIED'
        ? 'The operation was not applied and cannot be submitted later. You can start a new operation.'
        : pending?.ambiguousIdentifiers
          ? 'A result is recorded for this key. Contact support with the request key; the original identifiers cannot be recovered safely in this browser.'
          : 'A result is recorded for this key. Retry the original operation to verify its payload and recover the result.')
    } catch (error) {
      setRetryError(error.message)
    } finally {
      sync()
      running.current = false
      setBusy(false)
    }
  }
  return { pending, storageError, busy, retryError, recoveryMessage, cacheError, run, retry, resolve }
}

export default useTransactionOperation
