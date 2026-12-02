import { listAccounts } from '../../api/account.api.js'
import { listCategories } from '../../api/category.api.js'

export function privateOptionPage(userId, kind, { page = 0, search = '' } = {}) {
  const category = kind === 'CATEGORY'
  const params = category
    ? { type: 'EXPENSE', status: 'ACTIVE', page, size: 100, sortBy: 'name', sortDirection: 'asc', ...(search && { search }) }
    : { accountGroup: kind, status: 'ACTIVE', page, size: 100, sortBy: 'name', sortDirection: 'asc', ...(search && { search }) }
  return {
    queryKey: [category ? 'categories' : 'accounts', 'group-projection', String(userId), kind, params],
    queryFn: ({ signal }) => category ? listCategories({ params, signal }) : listAccounts({ params, signal }),
    retry: 1,
  }
}

export function privateOptions(userId, enabled, groupId, needed) {
  void groupId
  const options = (kind, required) => ({
    ...privateOptionPage(userId, kind),
    enabled: enabled && required,
    select: (data) => data.items,
  })
  return {
    money: options('MONEY', needed.money),
    person: options('PERSON', needed.person),
    categories: options('CATEGORY', needed.category),
  }
}
