import test from 'node:test'
import assert from 'node:assert/strict'
import { apiClient } from '../src/api/client.js'
import { listGroupCategories } from '../src/api/groupExpense.api.js'
import {
  getDashboardGroupActivity, getGroupCategoryReport, getGroupReportSummary,
} from '../src/api/groupReport.api.js'
import { groupReportsEnabled } from '../src/features/groups/groupReportQueries.js'
import { useAuthStore } from '../src/store/auth.store.js'

const envelope = (data) => `{"success":true,"data":${JSON.stringify(data).replaceAll('"__EXACT_MONEY__"', '99999999999999999.99')}}`
const summary = {
  groupId: 34,
  groupType: 'SHARED_EXPENSES',
  currency: 'INR',
  visibility: 'FULL',
  fromDate: '2026-04-01',
  toDate: '2026-04-30',
  expenseDateBasis: 'Effective revision transaction date',
  correctionDateBasis: 'Correction is not another expense',
  settlementDateBasis: 'Confirmed events use their own date',
  totalExpense: '__EXACT_MONEY__',
  expenseCount: 1,
  totalPaid: '__EXACT_MONEY__',
  totalAllocatedShare: '__EXACT_MONEY__',
  confirmedSettlementAmount: 0,
  confirmedCompensationAmount: 0,
  business: null,
  members: [{ membershipId: 41, member: { username: 'alice', displayName: null }, paid: '__EXACT_MONEY__', allocatedShare: 0 }],
}

test('report navigation and activity fail closed when capability is absent or disabled', () => {
  assert.equal(groupReportsEnabled(undefined), false)
  assert.equal(groupReportsEnabled({ groupReports: false }), false)
  assert.equal(groupReportsEnabled({ groupReports: 'true' }), false)
  assert.equal(groupReportsEnabled({ groupReports: true }), true)
})

test('group reports preserve exact money, pass filters, and validate their returned scope', async () => {
  const originalAdapter = apiClient.defaults.adapter
  const requests = []
  useAuthStore.getState().setAccessToken('report-access')
  apiClient.defaults.adapter = async (config) => {
    requests.push({ path: config.url, params: config.params, auth: config.headers.get('Authorization') })
    const data = config.url.endsWith('/summary') ? summary : {
      groupId: 34, currency: 'INR', visibility: 'FULL', fromDate: '2026-04-01', toDate: '2026-04-30',
      totalExpense: '__EXACT_MONEY__',
      categories: [{ groupCategoryId: 7, categoryName: 'Travel', totalExpense: '__EXACT_MONEY__', expenseCount: 1 }],
    }
    return { data: envelope(data), status: 200, config, headers: {} }
  }
  try {
    const params = { fromDate: '2026-04-01', toDate: '2026-04-30', memberMembershipId: '41', status: 'POSTED' }
    const result = await getGroupReportSummary('34', params)
    assert.equal(result.totalExpense, '99999999999999999.99')
    assert.equal(result.members[0].paid, '99999999999999999.99')
    assert.deepEqual(requests[0].params, params)
    assert.equal(requests[0].auth, 'Bearer report-access')

    const categories = await getGroupCategoryReport('34', params)
    assert.equal(categories.categories[0].totalExpense, '99999999999999999.99')
    assert.equal(requests[1].path, '/groups/34/reports/categories')

    apiClient.defaults.adapter = async (config) => ({
      data: envelope({ ...summary, groupId: 35 }), status: 200, config, headers: {},
    })
    await assert.rejects(getGroupReportSummary('34', params), /different group report filters/)

    apiClient.defaults.adapter = async (config) => ({
      data: envelope({ ...summary, personalAccountName: 'Private account' }), status: 200, config, headers: {},
    })
    await assert.rejects(getGroupReportSummary('34', params), /unexpected financial response/)
  } finally {
    apiClient.defaults.adapter = originalAdapter
    useAuthStore.getState().clearSession()
  }
})

test('group dashboard activity is paginated, lossless, and accepts restricted null amounts', async () => {
  const originalAdapter = apiClient.defaults.adapter
  let request
  apiClient.defaults.adapter = async (config) => {
    request = config
    return {
      data: envelope({
        activity: {
          items: [{
            id: 8, groupId: 34, groupName: 'Trip', groupType: 'SHARED_EXPENSES', visibility: 'PERSONAL_SLICE',
            status: 'POSTED', transactionDate: '2026-04-15', amount: null, description: 'Shared dinner',
            recordedAt: '2026-04-15T12:30:00Z',
          }],
          page: 2, size: 5, totalElements: 11, totalPages: 3,
        },
      }),
      status: 200, config, headers: {},
    }
  }
  try {
    const result = await getDashboardGroupActivity({ page: 2, size: 5 })
    assert.equal(request.url, '/dashboard/group-activity')
    assert.deepEqual(request.params, { page: 2, size: 5 })
    assert.equal(result.activity.items[0].amount, null)
    assert.equal(result.activity.totalPages, 3)
  } finally {
    apiClient.defaults.adapter = originalAdapter
  }
})

test('report category filters can include inactive historical group categories', async () => {
  const originalAdapter = apiClient.defaults.adapter
  let request
  apiClient.defaults.adapter = async (config) => {
    request = config
    return {
      data: envelope({
        items: [{
          id: 7, groupId: 34, name: 'Archived travel', status: 'INACTIVE', revision: 1,
          createdAt: '2026-04-15T12:30:00Z', updatedAt: '2026-04-15T12:30:00Z',
        }],
        page: 0, size: 100, totalElements: 1, totalPages: 1,
      }),
      status: 200, config, headers: {},
    }
  }
  try {
    const categories = await listGroupCategories('34', { status: null, page: 0, size: 100 })
    assert.equal(request.url, '/groups/34/categories')
    assert.deepEqual(request.params, { page: 0, size: 100 })
    assert.equal(categories.items[0].status, 'INACTIVE')
  } finally {
    apiClient.defaults.adapter = originalAdapter
  }
})
