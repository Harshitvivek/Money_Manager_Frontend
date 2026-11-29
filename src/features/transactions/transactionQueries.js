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
    client.invalidateQueries({ queryKey: ['reports'] }),
  ])
}
