import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { getCategoryReport, getLendingReport, getMonthlyReport, getStatementReport } from '../src/api/report.api.js'
import { getCurrentUser, updateCurrentUser } from '../src/api/user.api.js'
import { changePasswordRequest } from '../src/api/auth.api.js'
import '../src/features/auth/session.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('report APIs preserve financial precision, filters, pagination, and response validation', async () => {
  const original = apiClient.defaults.adapter
  const calls = []
  let mismatch = false
  let statementMetadata = ',"entryKind":"CORRECTION_POST","revision":2'
  const loan = '{"originalTransactionId":12,"type":"LEND","originalAmount":30,"totalRepaid":10,"remainingAmount":20,"personAccountId":3,"personAccountName":"Sam","transactionDate":"2026-01-03","dueDate":null,"status":"PARTIALLY_REPAID","overdue":false}'
  apiClient.defaults.adapter = async (config) => {
    calls.push({ path: config.url, params: config.params })
    const body = {
      '/reports/monthly-summary': `{"year":2026,"month":${mismatch ? 2 : 1},"totalIncome":99999999999999999.99,"totalExpenses":1,"netIncome":99999999999999998.99,"transactionCount":1}`,
      '/reports/category-summary': '{"type":"EXPENSE","fromDate":"2026-01-01","toDate":"2026-01-31","totalAmount":1,"categories":[{"categoryId":3,"categoryName":"Food","totalAmount":1,"transactionCount":1,"percentage":100}]}',
      '/reports/account-statement': `{"accountId":9007199254740993,"accountName":"Bank","accountGroup":"MONEY","fromDate":"2026-01-01","toDate":"2026-01-31","openingBalance":100,"closingBalance":90,"transactions":{"items":[{"entryId":1,"transactionId":2,"transactionType":"EXPENSE","transactionDate":"2026-01-04","createdAt":"2026-01-04T00:00:00Z","description":"Food","signedMovement":-10,"debit":10,"credit":0,"personMovement":null,"runningBalance":90${statementMetadata}}],"page":1,"size":20,"totalElements":21,"totalPages":2}}`,
      '/reports/lending-borrowing': `{"totalLent":30,"totalBorrowed":5,"totalReceivedThroughRepayments":10,"totalRepaid":2,"currentReceivable":20,"currentPayable":3,"outstanding":{"items":[${loan}],"page":0,"size":20,"totalElements":1,"totalPages":1}}`,
    }[config.url]
    return { data: `{"success":true,"data":${body}}`, status: 200, config, headers: {} }
  }
  try {
    const month = await getMonthlyReport({ year: '2026', month: '1' })
    assert.equal(month.netIncome, '99999999999999998.99')
    const dates = { fromDate: '2026-01-01', toDate: '2026-01-31' }
    const category = await getCategoryReport({ type: 'EXPENSE', ...dates })
    assert.equal(category.categories[0].percentage, '100')
    const statementParams = { accountId: '9007199254740993', ...dates, page: 1, size: 20 }
    const statement = await getStatementReport(statementParams)
    assert.equal(statement.transactions.items[0].runningBalance, '90')
    assert.equal(statement.transactions.items[0].entryKind, 'CORRECTION_POST')
    assert.equal(statement.transactions.items[0].revision, 2)
    assert.deepEqual(calls[2].params, statementParams)
    const lending = await getLendingReport({ personId: '3', page: 0, size: 20 })
    assert.equal(lending.outstanding.items[0].remainingAmount, '20')
    assert.deepEqual(calls[3].params, { personId: '3', page: 0, size: 20 })
    statementMetadata = ''
    assert.equal((await getStatementReport(statementParams)).transactions.items[0].entryKind, undefined)
    statementMetadata = ',"entryKind":"UNKNOWN","revision":2'
    await assert.rejects(getStatementReport(statementParams))
    mismatch = true
    await assert.rejects(getMonthlyReport({ year: '2026', month: '1' }), /different report period/)
  } finally { apiClient.defaults.adapter = original }
})

test('profile update sends only displayName and password credential failures do not refresh', async () => {
  const original = apiClient.defaults.adapter
  const profile = { id: 1, displayName: 'Name', mobileNumber: '123', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z' }
  let refreshes = 0
  let passwordCalls = 0
  let mode = 'invalid'
  apiClient.defaults.adapter = async (config) => {
    const ok = (data) => ({ data: { success: true, data }, status: 200, config, headers: {} })
    if (config.url === '/users/me') {
      if (config.method === 'put') assert.deepEqual(JSON.parse(config.data), { displayName: 'Name' })
      return ok(profile)
    }
    if (config.url === '/auth/csrf') return ok({ token: 'csrf' })
    if (config.url === '/auth/refresh') { refreshes++; return ok({ accessToken: 'renewed' }) }
    if (config.url === '/auth/change-password') {
      passwordCalls++
      assert.deepEqual(JSON.parse(config.data), { currentPassword: 'old', newPassword: 'new', confirmPassword: 'new' })
      if (mode === 'success' || (mode === 'expired' && passwordCalls > 2)) return ok(null)
      const code = mode === 'invalid' ? 'INVALID_CREDENTIALS' : 'INVALID_ACCESS_TOKEN'
      throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, { status: 401, data: { success: false, errorCode: code, message: 'Unauthorized' }, config })
    }
    throw new Error('Unexpected request')
  }
  useAuthStore.getState().setAccessToken('token')
  useAuthStore.getState().setAuthenticated(profile)
  useAuthStore.getState().setInitialization('ready')
  try {
    assert.equal((await getCurrentUser()).id, 1)
    assert.equal((await updateCurrentUser('Name')).displayName, 'Name')
    const credentials = { currentPassword: 'old', newPassword: 'new', confirmPassword: 'new' }
    await assert.rejects(changePasswordRequest(credentials), (error) => error.errorCode === 'INVALID_CREDENTIALS')
    assert.equal(refreshes, 0)
    assert.equal(useAuthStore.getState().isAuthenticated, true)
    mode = 'expired'
    assert.equal(await changePasswordRequest(credentials), null)
    assert.equal(refreshes, 1)
    assert.equal(passwordCalls, 3)
  } finally {
    apiClient.defaults.adapter = original
    useAuthStore.getState().clearSession()
  }
})
