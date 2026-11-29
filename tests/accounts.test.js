import test from 'node:test'
import assert from 'node:assert/strict'
import { apiClient } from '../src/api/client.js'
import { changeAccountStatus, createAccount, getAccount, getAccountBalance, getAccountStatement, listAccounts, updateAccount } from '../src/api/account.api.js'
import { accountFormSchema, accountPayload } from '../src/features/accounts/accountForm.js'
import { periodRange } from '../src/features/accounts/activityPeriods.js'
import { useAuthStore } from '../src/store/auth.store.js'

test('account forms enforce group rules and send only editable fields', () => {
  const base = { name: '  My account  ', description: '', accountGroup: 'MONEY', accountType: 'BANK', openingBalance: '99999999999999999.99' }
  assert.equal(accountFormSchema.safeParse(base).success, true)
  assert.equal(accountFormSchema.safeParse({ ...base, openingBalance: '-1' }).success, false)
  assert.equal(accountFormSchema.safeParse({ ...base, openingBalance: '100000000000000000' }).success, false)
  assert.equal(accountFormSchema.safeParse({ ...base, openingBalance: '1.001' }).success, false)
  assert.equal(accountFormSchema.safeParse({ ...base, accountGroup: 'PERSON', openingBalance: '-12.30' }).success, true)
  assert.equal(accountFormSchema.safeParse({ ...base, accountGroup: 'CUSTOM', openingBalance: '1' }).success, false)
  assert.equal(accountFormSchema.safeParse({ ...base, accountGroup: 'CUSTOM', openingBalance: '0' }).success, true)
  assert.deepEqual(accountPayload({ ...base, accountGroup: 'PERSON', openingBalance: '-12.30' }, false), {
    name: 'My account', description: null, accountGroup: 'PERSON', openingBalance: '-12.30',
  })
  assert.deepEqual(accountPayload(base, true), { name: 'My account', description: null })
})

test('account services use exact backend request and response contracts', async () => {
  const requests = []
  useAuthStore.getState().setAccessToken('account-test-token')
  const originalAdapter = apiClient.defaults.adapter
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    assert.equal(config.headers.get('Authorization'), 'Bearer account-test-token')
    const account = '{"id":42,"name":"A","accountGroup":"PERSON","accountType":null,"openingBalance":-99999999999999999.99,"description":null,"status":"ACTIVE","createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'
    let data = account
    if (config.method === 'get' && config.url === '/accounts') data = `{"items":[${account}],"page":1,"size":12,"totalElements":13,"totalPages":2}`
    if (config.url.endsWith('/balance')) data = '{"accountId":42,"accountGroup":"PERSON","balance":-99999999999999999.99}'
    if (config.url.endsWith('/statement')) data = '{"accountId":42,"accountGroup":"PERSON","openingBalance":-5.00,"balance":-3.00,"transactions":[{"entryId":9,"transactionId":10,"revision":2,"entryKind":"CORRECTION_REVERSAL","signedAmount":2.00,"createdAt":"2026-01-01T00:00:00Z"}]}'
    return { data: `{"success":true,"data":${data}}`, status: 200, config, headers: {} }
  }
  try {
    const filters = { accountGroup: 'PERSON', status: 'ARCHIVED', search: 'name', sortBy: 'name', sortDirection: 'asc', page: 1, size: 12 }
    const page = await listAccounts({ params: filters })
    assert.deepEqual(requests[0].params, filters)
    assert.equal(page.totalPages, 2)
    assert.equal(page.items[0].openingBalance, '-99999999999999999.99')
    assert.equal((await getAccount('42')).name, 'A')
    assert.equal((await getAccountBalance('42')).balance, '-99999999999999999.99')
    assert.equal((await getAccountStatement('42')).transactions[0].entryKind, 'CORRECTION_REVERSAL')
    await createAccount({ name: 'A', accountGroup: 'PERSON', openingBalance: '-99999999999999999.99', description: null })
    assert.match(requests[4].data, /"openingBalance":-99999999999999999\.99/)
    await updateAccount('42', { name: 'B', description: null })
    assert.deepEqual(JSON.parse(requests[5].data), { name: 'B', description: null })
    await changeAccountStatus('42', 'archive')
    await changeAccountStatus('42', 'restore')
    assert.deepEqual(requests.slice(6).map((request) => [request.method, request.url]), [['patch', '/accounts/42/archive'], ['patch', '/accounts/42/restore']])
    await assert.rejects(changeAccountStatus('42', 'delete'), /Invalid account status action/)
  } finally {
    apiClient.defaults.adapter = originalAdapter
    useAuthStore.getState().clearSession()
  }
})

test('account activity periods cover whole periods including future-dated entries', () => {
  const today = new Date(2026, 0, 15)
  assert.deepEqual(periodRange('month', today), { fromDate: '2026-01-01', toDate: '2026-01-31' })
  assert.deepEqual(periodRange('quarter', today), { fromDate: '2025-11-01', toDate: '2026-01-31' })
  assert.deepEqual(periodRange('year', today), { fromDate: '2026-01-01', toDate: '2026-12-31' })
  assert.deepEqual(periodRange('month', new Date(2028, 1, 29)), { fromDate: '2028-02-01', toDate: '2028-02-29' })
})
