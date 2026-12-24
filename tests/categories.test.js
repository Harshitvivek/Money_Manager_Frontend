import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { QueryObserver } from '@tanstack/react-query'
import { apiClient } from '../src/api/client.js'
import { changeCategoryStatus, createCategory, getCategory, listCategories, updateCategory } from '../src/api/category.api.js'
import { createAppQueryClient } from '../src/app/queryClient.js'
import { categoryFormSchema } from '../src/features/categories/categoryForm.js'
import { activeCategoryOptions, categoryKeys } from '../src/features/categories/categoryQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('category form validates name and type', () => {
  assert.deepEqual(categoryFormSchema.parse({ name: ' Salary ', type: 'INCOME' }), { name: 'Salary', type: 'INCOME' })
  assert.equal(categoryFormSchema.safeParse({ name: '  ', type: 'EXPENSE' }).success, false)
  assert.equal(categoryFormSchema.safeParse({ name: 'a'.repeat(101), type: 'INCOME' }).success, false)
  assert.equal(categoryFormSchema.safeParse({ name: 'Test', type: 'OTHER' }).success, false)
})

test('category services follow API contract and preserve error details', async () => {
  const requests = []
  let mode = 'success'
  const previousAdapter = apiClient.defaults.adapter
  useAuthStore.getState().setAccessToken('category-test-token')
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    assert.equal(config.headers.get('Authorization'), 'Bearer category-test-token')
    if (mode === 'error') throw new axios.AxiosError('Conflict', 'ERR_BAD_REQUEST', config, null, {
      status: 409, data: '{"success":false,"message":"Category type cannot be changed after use","errorCode":"CATEGORY_IN_USE","errors":null}', config,
    })
    const category = '{"id":9007199254740993,"name":"Salary","type":"INCOME","status":"ACTIVE","createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'
    const body = config.url === '/categories' && config.method === 'get'
      ? `{"items":[${category}],"page":1,"size":12,"totalElements":13,"totalPages":2}` : category
    return { data: `{"success":true,"data":${body}}`, status: 200, config, headers: {} }
  }
  try {
    const filters = { type: 'INCOME', status: 'ACTIVE', search: 'sal', page: 1, size: 12, sortBy: 'name', sortDirection: 'asc' }
    const page = await listCategories({ params: filters })
    assert.deepEqual(requests[0].params, filters)
    assert.equal(page.items[0].id, '9007199254740993')
    assert.equal(page.totalPages, 2)
    assert.equal((await getCategory('9007199254740993')).name, 'Salary')
    await createCategory({ name: 'Salary', type: 'INCOME' })
    await updateCategory('9007199254740993', { name: 'Pay', type: 'EXPENSE' })
    assert.deepEqual(JSON.parse(requests[2].data), { name: 'Salary', type: 'INCOME' })
    assert.deepEqual(JSON.parse(requests[3].data), { name: 'Pay', type: 'EXPENSE' })
    await changeCategoryStatus('9007199254740993', 'deactivate')
    await changeCategoryStatus('9007199254740993', 'activate')
    assert.deepEqual(requests.slice(4).map((request) => [request.method, request.url]), [
      ['patch', '/categories/9007199254740993/deactivate'], ['patch', '/categories/9007199254740993/activate'],
    ])
    await assert.rejects(changeCategoryStatus('1', 'delete'), /Invalid category status action/)
    mode = 'error'
    await assert.rejects(updateCategory('1', { name: 'Pay', type: 'EXPENSE' }), (error) => error.status === 409 && error.errorCode === 'CATEGORY_IN_USE' && error.message === 'Category type cannot be changed after use')
  } finally {
    apiClient.defaults.adapter = previousAdapter
    useAuthStore.getState().clearSession()
  }
})

test('transaction category options enforce active matching type and paginate', async () => {
  const previousAdapter = apiClient.defaults.adapter
  let status = 'ACTIVE'
  let type = 'INCOME'
  let request
  apiClient.defaults.adapter = async (config) => {
    request = config
    return { status: 200, config, headers: {}, data: `{"success":true,"data":{"items":[{"id":1,"name":"Pay","type":"${type}","status":"${status}","createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}],"page":2,"size":20,"totalElements":41,"totalPages":3}}` }
  }
  try {
    const options = activeCategoryOptions('INCOME', 2)
    const result = await options.queryFn({})
    assert.equal(result.page, 2)
    assert.deepEqual(request.params, { type: 'INCOME', status: 'ACTIVE', page: 2, size: 20, sortBy: 'name', sortDirection: 'asc' })
    const searched = activeCategoryOptions('INCOME', 2, ' Pay ')
    await searched.queryFn({})
    assert.equal(request.params.search, 'Pay')
    status = 'INACTIVE'
    await assert.rejects(searched.queryFn({}), /invalid selectable categories/)
    status = 'ACTIVE'
    type = 'EXPENSE'
    await assert.rejects(searched.queryFn({}), /invalid selectable categories/)
    assert.throws(() => activeCategoryOptions('TRANSFER'), /valid transaction category type/)
  } finally {
    apiClient.defaults.adapter = previousAdapter
  }
})

test('category invalidation refreshes active lists and invalidates selectable pages', async () => {
  const client = createAppQueryClient()
  const key = categoryKeys.list({ type: 'INCOME' })
  const selectable = activeCategoryOptions('INCOME').queryKey
  client.setQueryData(key, 'old')
  client.setQueryData(selectable, 'old')
  let fetches = 0
  const observer = new QueryObserver(client, { queryKey: key, queryFn: async () => { fetches += 1; return 'new' }, staleTime: Infinity })
  const unsubscribe = observer.subscribe(() => {})
  await client.invalidateQueries({ queryKey: categoryKeys.all })
  assert.equal(fetches, 1)
  assert.equal(client.getQueryData(key), 'new')
  assert.equal(client.getQueryState(selectable).isInvalidated, true)
  unsubscribe()
  client.clear()
})
