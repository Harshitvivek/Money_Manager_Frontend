import { z } from 'zod'
import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'
import { parseFinancialResponse } from './financialResponse.js'

const id = z.string().regex(/^\d+$/)
const count = id.transform(Number).pipe(z.number().int().nonnegative().safe())
const categorySchema = z.object({
  id, name: z.string(), type: z.enum(['INCOME', 'EXPENSE']),
  status: z.enum(['ACTIVE', 'INACTIVE']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
})
const pageSchema = z.object({
  items: z.array(categorySchema), page: count, size: count, totalElements: count, totalPages: count,
})
const config = { transformResponse: [parseFinancialResponse] }

function categoryData(response, schema) {
  const parsed = schema.safeParse(responseData(response))
  if (!parsed.success) throw new ApiError('The service returned an unexpected category response.')
  return parsed.data
}

export async function listCategories({ params, signal } = {}) {
  return categoryData(await apiClient.get('/categories', { ...config, params, signal }), pageSchema)
}

export async function getCategory(id, { signal } = {}) {
  return categoryData(await apiClient.get(`/categories/${id}`, { ...config, signal }), categorySchema)
}

export async function createCategory(values) {
  return categoryData(await apiClient.post('/categories', values, config), categorySchema)
}

export async function updateCategory(id, values) {
  return categoryData(await apiClient.put(`/categories/${id}`, values, config), categorySchema)
}

export async function changeCategoryStatus(id, action) {
  if (!['activate', 'deactivate'].includes(action)) throw new Error('Invalid category status action.')
  return categoryData(await apiClient.patch(`/categories/${id}/${action}`, undefined, config), categorySchema)
}
