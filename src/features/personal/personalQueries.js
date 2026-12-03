import { useQuery } from '@tanstack/react-query'
import {
  getCapabilities, getOperationRevisions, getPersonalDebtHistory, getPersonalDebtSummary, getPersonalOperation, listPersonalDebts, previewPersonalOperation,
} from '../../api/personal.api.js'

export const personalKeys = {
  all: ['personal'],
  operation: (id) => ['personal', 'operation', id],
  revisions: (id) => ['personal', 'operation', id, 'revisions'],
  debts: (params) => ['personal', 'debts', params],
  debt: (ref) => ['personal', 'debt', ref],
  debtHistory: (ref, page) => ['personal', 'debt', ref, 'history', page],
  preview: (request) => ['personal', 'preview', request],
}

export const capabilitiesOptions = () => ({
  queryKey: ['capabilities'],
  queryFn: ({ signal }) => getCapabilities({ signal }),
  staleTime: 300_000,
  retry: false,
})

export function useCapabilities() {
  const query = useQuery(capabilitiesOptions())
  return query.isError ? { ...query, data: undefined } : query
}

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
  queryKey: personalKeys.debt(ref), queryFn: ({ signal }) => getPersonalDebtSummary(ref, { signal }), retry: 1,
})
export const personalDebtHistoryOptions = (ref, page) => ({
  queryKey: personalKeys.debtHistory(ref, page), queryFn: ({ signal }) => getPersonalDebtHistory(ref, { page, signal }), retry: 1,
})
/** Server preview reflects current balances, so it is never treated as fresh and validation errors are not retried. */
export const operationPreviewOptions = (request) => ({
  queryKey: personalKeys.preview(request), queryFn: ({ signal }) => previewPersonalOperation(request, { signal }),
  retry: false, staleTime: 0, gcTime: 30_000,
})
