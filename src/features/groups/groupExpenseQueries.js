import { listMembers } from '../../api/groupMembership.api.js'
import {
  getGroupBalances, getGroupExpense, listGroupCategories, listGroupExpenseRevisions, listGroupExpenses, listGroupPositions,
  previewGroupExpense, previewGroupExpenseChange,
} from '../../api/groupExpense.api.js'
import { groupKeys, pageSize } from './groupRules.js'

const sub = (userId, groupId, name, ...rest) => [...groupKeys.group(userId, groupId), name, ...rest]
const noClientErrorRetry = (count, error) => !(error?.status >= 400 && error?.status < 500) && count < 2
// Member-heavy groups are read page by page; the participant picker never needs more than this many rows.
const MAX_MEMBER_PAGES = 10

async function allPages(fetchPage, maxPages) {
  const items = []
  let truncated = false
  for (let page = 0; ; page += 1) {
    const data = await fetchPage(page)
    items.push(...data.items)
    if (page + 1 >= data.totalPages) break
    if (page + 1 >= maxPages) { truncated = true; break }
  }
  return { items, truncated }
}

/** A group's financial actions follow the capability for its own type; both are off until their backend gates pass. */
export function expensePostingEnabled(capabilities, group) {
  if (!group) return false
  return group.type === 'BUSINESS_EXPENSES' ? capabilities?.groupBusinessExpenses === true : capabilities?.groupSharedExpenses === true
}

export const expenseKindOf = (group) => (group.type === 'BUSINESS_EXPENSES' ? 'BUSINESS' : 'SHARED')

export const groupExpenseQueries = {
  list: (userId, groupId, params) => ({
    queryKey: sub(userId, groupId, 'expenses', params),
    queryFn: ({ signal }) => listGroupExpenses(groupId, { params: { ...params, size: pageSize }, signal }),
    retry: noClientErrorRetry,
  }),
  detail: (userId, groupId, expenseId) => ({
    queryKey: sub(userId, groupId, 'expense', String(expenseId)),
    queryFn: ({ signal }) => getGroupExpense(groupId, expenseId, { signal }),
    retry: noClientErrorRetry,
  }),
  balances: (userId, groupId, page) => ({
    queryKey: sub(userId, groupId, 'balances', page),
    queryFn: ({ signal }) => getGroupBalances(groupId, { page, size: pageSize, signal }),
    retry: noClientErrorRetry,
  }),
  positions: (userId, groupId, params) => ({
    queryKey: sub(userId, groupId, 'positions', params),
    queryFn: ({ signal }) => listGroupPositions(groupId, { params: { ...params, size: pageSize }, signal }),
    retry: noClientErrorRetry,
  }),
  categories: (userId, groupId) => ({
    queryKey: sub(userId, groupId, 'categories', 'ACTIVE', 'all'),
    queryFn: ({ signal }) => allPages((page) => listGroupCategories(groupId, { page, size: 100, signal }), 5),
    retry: noClientErrorRetry,
  }),
  reportCategories: (userId, groupId) => ({
    queryKey: sub(userId, groupId, 'categories', 'ALL', 'report-filter'),
    queryFn: ({ signal }) => allPages((page) => listGroupCategories(groupId, { status: null, page, size: 100, signal }), 5),
    retry: noClientErrorRetry,
  }),
  activeMembers: (userId, groupId) => ({
    queryKey: sub(userId, groupId, 'members', 'ACTIVE', 'all'),
    queryFn: ({ signal }) => allPages((page) => listMembers(groupId, { status: 'ACTIVE', page, size: 100, signal }), MAX_MEMBER_PAGES),
    retry: noClientErrorRetry,
  }),
  reportMembers: (userId, groupId) => ({
    queryKey: sub(userId, groupId, 'members', 'ALL', 'report-filter'),
    queryFn: ({ signal }) => allPages((page) => listMembers(groupId, { page, size: 100, signal }), MAX_MEMBER_PAGES),
    retry: noClientErrorRetry,
  }),
  // Kept outside the group subtree so posting does not refetch a preview of the form that was just submitted.
  preview: (userId, groupId, payload) => ({
    queryKey: ['group-expense-preview', String(userId), String(groupId), payload],
    queryFn: ({ signal }) => previewGroupExpense(groupId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
  changePreview: (userId, groupId, expenseId, payload) => ({
    queryKey: ['group-expense-change-preview', String(userId), String(groupId), String(expenseId), payload],
    queryFn: ({ signal }) => previewGroupExpenseChange(groupId, expenseId, payload, { signal }),
    enabled: Boolean(payload), retry: false, staleTime: 0, gcTime: 30_000,
  }),
  revisions: (userId, groupId, expenseId, page) => ({
    queryKey: sub(userId, groupId, 'expense', String(expenseId), 'revisions', page),
    queryFn: ({ signal }) => listGroupExpenseRevisions(groupId, expenseId, { page, size: pageSize, signal }),
    retry: noClientErrorRetry,
  }),
}

/** Only the expense's author, while an active member of an active group, may correct or reverse a posted expense. */
export function canChangeExpense(capabilities, group, expense) {
  const me = group?.myMembership
  return Boolean(me && expense && me.status === 'ACTIVE' && group.status === 'ACTIVE' && expense.status === 'POSTED'
    && expense.visibility === 'FULL' && String(me.id) === String(expense.authorMembershipId)
    && expensePostingEnabled(capabilities, group))
}
