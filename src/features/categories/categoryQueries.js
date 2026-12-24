import { getCategory, listCategories } from '../../api/category.api.js'
import { ApiError } from '../../api/errors.js'

export const categoryKeys = {
  all: ['categories'],
  list: (params) => ['categories', 'list', params],
  detail: (id) => ['categories', 'detail', id],
}

export function categoryListOptions(params) {
  return {
    queryKey: categoryKeys.list(params),
    queryFn: ({ signal }) => listCategories({ params, signal }),
    staleTime: 30_000,
    retry: 1,
  }
}

export function activeCategoryOptions(type, page = 0, search = '') {
  if (!['INCOME', 'EXPENSE'].includes(type)) throw new Error('A valid transaction category type is required.')
  const params = { type, status: 'ACTIVE', page, size: 20, sortBy: 'name', sortDirection: 'asc',
    ...(search.trim() && { search: search.trim() }) }
  return {
    queryKey: ['categories', 'selectable', params],
    queryFn: async ({ signal }) => {
      const result = await listCategories({ params, signal })
      if (result.items.some((item) => item.status !== 'ACTIVE' || item.type !== type)) {
        throw new ApiError('The service returned invalid selectable categories.')
      }
      return result
    },
    staleTime: 30_000,
    retry: 1,
  }
}

export function categoryDetailOptions(id) {
  return { queryKey: categoryKeys.detail(id), queryFn: ({ signal }) => getCategory(id, { signal }), retry: 1 }
}
