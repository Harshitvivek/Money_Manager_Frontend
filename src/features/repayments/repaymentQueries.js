import { getRepayment, listOutstanding, listRepayments } from '../../api/repayment.api.js'
import { ApiError } from '../../api/errors.js'

export const repaymentKeys = {
  all: ['repayments'],
  outstanding: (params) => ['repayments', 'outstanding', params],
  list: (page, originalId) => ['repayments', 'list', originalId || 'all', page],
  detail: (id) => ['repayments', 'detail', id],
  loan: (id) => ['repayments', 'loan', id],
}

export const outstandingOptions = (params) => ({
  queryKey: repaymentKeys.outstanding(params), queryFn: ({ signal }) => listOutstanding({ params, signal }), retry: 1,
})
export const repaymentListOptions = (page, originalId) => ({
  queryKey: repaymentKeys.list(page, originalId), queryFn: ({ signal }) => listRepayments({ page, originalId, signal }), retry: 1,
})
export const repaymentDetailOptions = (id) => ({
  queryKey: repaymentKeys.detail(id), queryFn: ({ signal }) => getRepayment(id, { signal }), retry: 1,
})

export async function getCurrentLoan(loan, signal) {
  let page = 0
  for (;;) {
    const result = await listOutstanding({
      params: { type: loan.type, personAccountId: loan.personAccountId, page, size: 100 }, signal,
    })
    if (result.page !== page) throw new ApiError('The service returned an unexpected outstanding page.')
    const match = result.items.find((item) => item.originalTransactionId === loan.originalTransactionId)
    if (match) {
      if (match.type !== loan.type || match.personAccountId !== loan.personAccountId) {
        throw new ApiError('The selected loan has changed. Refresh the outstanding list.')
      }
      return match
    }
    page += 1
    if (page >= result.totalPages) break
  }
  throw new ApiError('This loan is no longer available. Refresh the outstanding list.')
}
