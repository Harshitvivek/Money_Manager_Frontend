import { listAccounts } from '../../api/account.api.js'
import { activeCategoryOptions } from '../categories/categoryQueries.js'

export function referenceListOptions({ group, categoryType, page = 0, search = '' }) {
  if (!group) return activeCategoryOptions(categoryType, page, search)
  const params = { accountGroup: group, status: 'ACTIVE', page, size: 20, sortBy: 'name', sortDirection: 'asc',
    ...(search.trim() && { search: search.trim() }) }
  return {
    queryKey: ['accounts', 'selectable', params],
    queryFn: ({ signal }) => listAccounts({ params, signal }),
    retry: 1,
  }
}

export function isSelectableReference(item, { group, categoryType, exclude }) {
  return item.id !== exclude && item.status === 'ACTIVE' && (group ? item.accountGroup === group : item.type === categoryType)
}
