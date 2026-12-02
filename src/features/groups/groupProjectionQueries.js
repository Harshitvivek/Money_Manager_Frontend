import { getExpenseProjection, listGroupProjections, previewGroupExpenseProjection, previewGroupSettlementProjection,
  previewGroupDraftProjection, previewGroupCompensationProjection } from '../../api/groupProjection.api.js'

export const groupProjectionKeys = {
  all: (userId) => ['group-projections', String(userId)],
  list: (userId, params) => ['group-projections', String(userId), 'list', params],
  preview: (userId, sourceKind, sourceId, payload) => [
    'group-projections', String(userId), 'preview', sourceKind, String(sourceId), payload,
  ],
}

export const groupProjectionQueries = {
  expense: (userId, expenseId) => ({
    queryKey: [...groupProjectionKeys.all(userId), 'expense', String(expenseId)],
    queryFn: ({ signal }) => getExpenseProjection(expenseId, { signal }),
  }),
  list: (userId, params) => ({
    queryKey: groupProjectionKeys.list(userId, params),
    queryFn: ({ signal }) => listGroupProjections({ params: { ...params, includeSourceLabels: true }, signal }),
    retry: (count, error) => !(error?.status >= 400 && error.status < 500) && count < 2,
  }),
  expensePreview: (userId, expenseId, payload) => ({
    queryKey: groupProjectionKeys.preview(userId, 'EXPENSE', expenseId, payload),
    queryFn: ({ signal }) => previewGroupExpenseProjection(expenseId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
  settlementPreview: (userId, receiptId, payload) => ({
    queryKey: groupProjectionKeys.preview(userId, 'SETTLEMENT', receiptId, payload),
    queryFn: ({ signal }) => previewGroupSettlementProjection(receiptId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
  draftPreview: (userId, groupId, payload) => ({
    queryKey: groupProjectionKeys.preview(userId, 'DRAFT', groupId, payload),
    queryFn: ({ signal }) => previewGroupDraftProjection(groupId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
  compensationPreview: (userId, compensationId, payload) => ({
    queryKey: groupProjectionKeys.preview(userId, 'COMPENSATION', compensationId, payload),
    queryFn: ({ signal }) => previewGroupCompensationProjection(compensationId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
}
