import { listTransactions, getTransaction, getRecentTransactions } from '../../api/transaction.api.js'
import { accountKeys } from '../accounts/accountKeys.js'
import { dashboardKeys } from '../dashboard/dashboardKeys.js'

export const transactionKeys = {
  all: ['transactions'],
  list: (params) => ['transactions', 'list', params],
  detail: (id) => ['transactions', 'detail', id],
  recent: () => ['transactions', 'recent'],
}

export const transactionListOptions = (params) => ({
  queryKey: transactionKeys.list(params), queryFn: ({ signal }) => listTransactions({ params, signal }), retry: 1,
})
export const transactionDetailOptions = (id) => ({
  queryKey: transactionKeys.detail(id), queryFn: ({ signal }) => getTransaction(id, { signal }), retry: 1,
})
export const recentTransactionOptions = () => ({
  queryKey: transactionKeys.recent(), queryFn: ({ signal }) => getRecentTransactions({ signal }), retry: 1,
})

export function invalidateTransactionEffects(client) {
  return Promise.all([
    client.invalidateQueries({ queryKey: transactionKeys.all }),
    client.invalidateQueries({ queryKey: [...accountKeys.all, 'balance'] }),
    client.invalidateQueries({ queryKey: [...accountKeys.all, 'statement'] }),
    ...['summary', 'accounts', 'recent', 'monthly', 'outstanding', 'loans'].map((section) => client.invalidateQueries({ queryKey: [...dashboardKeys.all, section] })),
    client.invalidateQueries({ queryKey: ['repayments'] }),
    client.invalidateQueries({ queryKey: ['personal'] }),
    client.invalidateQueries({ queryKey: ['reports'] }),
  ])
}

/**
 * Refreshes group state independently; private queries change only after a linked write actually succeeds.
 */
export function invalidateOperationEffects(client, userId, operation, { projectionSucceeded = false } = {}) {
  if (operation?.kind?.startsWith('group-projection-')) {
    const group = client.invalidateQueries({ queryKey: ['groups', String(userId), 'group', String(operation.groupId)] })
    if (!projectionSucceeded) return group
    return Promise.all([
      group,
      client.invalidateQueries({ queryKey: ['group-projections', String(userId)] }),
      invalidateTransactionEffects(client),
    ])
  }
  if (operation?.kind?.startsWith('group-')) {
    return Promise.all([
      client.invalidateQueries({ queryKey: ['groups', String(userId), 'group', String(operation.groupId)] }),
      client.invalidateQueries({ queryKey: dashboardKeys.groupActivity() }),
      ...(operation.kind === 'group-expense-create'
        ? [client.invalidateQueries({ queryKey: ['group-projections', String(userId)] })] : []),
      ...(projectionSucceeded ? [
        invalidateTransactionEffects(client),
      ] : []),
    ])
  }
  return invalidateTransactionEffects(client)
}
