import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { QueryObserver } from '@tanstack/react-query'
import { apiClient } from '../src/api/client.js'
import { getDashboardSummary, getMonthlySummary } from '../src/api/dashboard.api.js'
import { getCustomAccounts } from '../src/api/account.api.js'
import { getOutstandingLoans } from '../src/api/repayment.api.js'
import { parseFinancialResponse } from '../src/api/financialResponse.js'
import { createAppQueryClient } from '../src/app/queryClient.js'
import { dashboardKeys } from '../src/features/dashboard/dashboardKeys.js'
import { useAuthStore } from '../src/store/auth.store.js'
import { formatCurrency, isCurrencyAmount, isZeroCurrency } from '../src/utils/currency.js'

test('financial JSON and currency formatting preserve backend precision', () => {
  const result = parseFinancialResponse('{"amount":99999999999999999.99,"small":-0.01}')
  assert.equal(result.amount, '99999999999999999.99')
  assert.equal(formatCurrency(result.amount, 'INR', 'en-IN'), '₹99,99,99,99,99,99,99,999.99')
  assert.equal(formatCurrency(result.small, 'INR', 'en-IN'), '-₹0.01')
  assert.equal(formatCurrency('1.23e2', 'INR', 'en-IN'), '₹123.00')
  assert.equal(formatCurrency('0.009', 'INR', 'en-IN'), '₹0.009')
  assert.equal(isZeroCurrency('0.00'), true)
  assert.equal(isZeroCurrency('0.01'), false)
  assert.equal(isCurrencyAmount('NaN'), false)
})

test('dashboard services use backend shapes, auth, filters, and error status', async () => {
  let mode = 'success'
  const requests = []
  useAuthStore.getState().setAccessToken('test-access')
  apiClient.defaults.adapter = async (config) => {
    requests.push({ path: config.url, params: config.params })
    assert.equal(config.headers.get('Authorization') === 'Bearer test-access', true)
    if (mode === 'error') {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, {
        status: 503,
        data: '{"success":false,"message":"Dashboard data unavailable","errorCode":"DASHBOARD_DATA_UNAVAILABLE","errors":null}',
        config,
      })
    }
    if (mode === 'errorText') {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, {
        status: 503,
        data: 'Service unavailable',
        config,
      })
    }
    if (mode === 'invalid') return { data: '{"success":true,"data":{"totalAvailableMoney":4}}', status: 200, config, headers: {} }
    if (mode === 'mismatch') return { data: '{"success":true,"data":{"year":2026,"month":3,"income":0,"expenses":0}}', status: 200, config, headers: {} }
    const body = {
      '/dashboard/summary': '{"totalAvailableMoney":99999999999999999.99,"totalReceivable":1.20,"totalPayable":3.40,"netFinancialPosition":99999999999999997.79,"currentPeriodIncome":5.00,"currentPeriodExpenses":6.00,"year":2026,"month":3}',
      '/dashboard/monthly-summary': '{"year":2024,"month":2,"income":200.25,"expenses":0}',
      '/accounts': '{"items":[{"id":10,"name":"Tracker","accountGroup":"CUSTOM","status":"ACTIVE"}],"page":0,"totalPages":1,"totalElements":1}',
      '/repayments/outstanding': '{"items":[{"originalTransactionId":12,"type":"LEND","remainingAmount":8.25,"personAccountName":"Person","transactionDate":"2024-02-01","dueDate":null,"status":"ACTIVE","overdue":false}],"page":0,"totalPages":1,"totalElements":1}',
    }[config.url]
    assert.ok(body)
    return { data: `{"success":true,"data":${body}}`, status: 200, config, headers: {} }
  }

  const summary = await getDashboardSummary()
  assert.equal(summary.totalAvailableMoney, '99999999999999999.99')
  assert.equal(summary.totalReceivable, '1.20')
  assert.equal(summary.year, 2026)
  const monthly = await getMonthlySummary({ params: { year: 2024, month: 2 } })
  assert.equal(monthly.income, '200.25')
  assert.deepEqual(requests[1].params, { year: 2024, month: 2 })
  const accounts = await getCustomAccounts({ page: 0 })
  assert.equal(accounts.items[0].accountGroup, 'CUSTOM')
  assert.deepEqual(requests[2].params, { accountGroup: 'CUSTOM', page: 0, size: 5 })
  const loans = await getOutstandingLoans({ status: 'ACTIVE', page: 0 })
  assert.equal(loans.items[0].remainingAmount, '8.25')
  assert.deepEqual(requests[3].params, { status: 'ACTIVE', page: 0, size: 5 })
  mode = 'error'
  await assert.rejects(getDashboardSummary(), (error) => error.status === 503 && error.errorCode === 'DASHBOARD_DATA_UNAVAILABLE')
  mode = 'errorText'
  await assert.rejects(getDashboardSummary(), (error) => error.status === 503)
  mode = 'invalid'
  await assert.rejects(getDashboardSummary(), (error) => error.message === 'The service returned an unexpected financial response.')
  mode = 'mismatch'
  await assert.rejects(getMonthlySummary({ params: { year: 2024, month: 2 } }), (error) => error.message === 'The service returned a different reporting period.')
})

test('successful tagged financial mutations invalidate all dashboard queries', async () => {
  const client = createAppQueryClient()
  client.setQueryData(dashboardKeys.summary(), { value: 'old' })
  client.setQueryData(dashboardKeys.monthly({ year: 2024, month: 2 }), { value: 'old' })
  client.setQueryData(['profile'], { value: 'unchanged' })
  let fetches = 0
  const observer = new QueryObserver(client, {
    queryKey: dashboardKeys.summary(),
    queryFn: async () => { fetches += 1; return { value: 'updated' } },
    staleTime: Infinity,
  })
  const unsubscribe = observer.subscribe(() => {})
  const mutation = client.getMutationCache().build(client, {
    mutationFn: async () => 'saved',
    meta: { affectsDashboard: true },
  })
  await mutation.execute()
  assert.equal(fetches, 1)
  assert.equal(client.getQueryData(dashboardKeys.summary()).value, 'updated')
  assert.equal(client.getQueryState(dashboardKeys.monthly({ year: 2024, month: 2 })).isInvalidated, true)
  assert.equal(client.getQueryState(['profile']).isInvalidated, false)
  unsubscribe()
  client.clear()
})
