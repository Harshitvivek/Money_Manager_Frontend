import {
  getCapabilities, getOperationRevisions, getPersonalDebt, getPersonalOperation, listPersonalDebts, previewPersonalOperation,
} from '../../api/personal.api.js'

export const personalKeys = {
  all: ['personal'],
  operation: (id) => ['personal', 'operation', id],
  revisions: (id) => ['personal', 'operation', id, 'revisions'],
  debts: (params) => ['personal', 'debts', params],
  debt: (ref) => ['personal', 'debt', ref],
  preview: (request) => ['personal', 'preview', request],
}

const disabled = { financialContract: 0, personalExpenseOperations: false, personalDebtPayments: false }

/** Features stay hidden when the backend does not advertise them (older backend or capability read failure). */
export const capabilitiesOptions = () => ({
  queryKey: ['capabilities'],
  queryFn: async ({ signal }) => {
    try {
      return await getCapabilities({ signal })
    } catch (error) {
      if (error.cancelled) throw error
      return disabled
    }
  },
  staleTime: 300_000,
  retry: false,
})

export const personalOperationOptions = (id) => ({
  queryKey: personalKeys.operation(id), queryFn: ({ signal }) => getPersonalOperation(id, { signal }), retry: 1,
})
export const operationRevisionsOptions = (id) => ({
  queryKey: personalKeys.revisions(id), queryFn: ({ signal }) => getOperationRevisions(id, { signal }), retry: 1,
})
export const personalDebtsOptions = (params) => ({
  queryKey: personalKeys.debts(params), queryFn: ({ signal }) => listPersonalDebts({ params, signal }), retry: 1,
})
export const personalDebtOptions = (ref) => ({
  queryKey: personalKeys.debt(ref), queryFn: ({ signal }) => getPersonalDebt(ref, { signal }), retry: 1,
})
/** Server preview reflects current balances, so it is never treated as fresh and validation errors are not retried. */
export const operationPreviewOptions = (request) => ({
  queryKey: personalKeys.preview(request), queryFn: ({ signal }) => previewPersonalOperation(request, { signal }),
  retry: false, staleTime: 0, gcTime: 30_000,
})
