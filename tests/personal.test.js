import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { stringify } from 'lossless-json'
import { apiClient } from '../src/api/client.js'
import { capabilitiesSchema, operationPreviewSchema, recentTransactionsSchema, financialComponentSchema, personalOperationSchema } from '../src/api/financialSchemas.js'
import { getPersonalDebt, getPersonalDebtHistory, getPersonalDebtSummary, getPersonalOperation, operationBody, previewPersonalOperation, writeDebtPayment } from '../src/api/personal.api.js'
import { getTransaction } from '../src/api/transaction.api.js'
import { absoluteCurrency, subtractCurrency, sumCurrency, toMinorUnits } from '../src/utils/currency.js'
import {
  emptyPersonalForm, formFromOperation, I_PAID_FOR_OTHERS, mapPersonalFieldErrors, OTHER_PAID_FOR_ME,
  personalOperationFormSchema, personalOperationPayload, personalPreviewRequest, remainingForShare,
} from '../src/features/personal/personalOperationForm.js'
import { debtPaymentDirection, debtPaymentPayload, remainingAfterPayment } from '../src/features/personal/debtPaymentForm.js'
import { capabilitiesOptions } from '../src/features/personal/personalQueries.js'
import { personEffect } from '../src/features/personal/personalFormat.js'
import { executeTransaction, readPendingOperation } from '../src/features/transactions/pendingOperation.js'
import { transactionRowInfo } from '../src/features/transactions/transactionTypes.js'
import { useAuthStore } from '../src/store/auth.store.js'

const otherPaid = { ...emptyPersonalForm(OTHER_PAID_FOR_ME), myShare: '400.00', payerPersonAccountId: '7', expenseCategoryId: '4', transactionDate: '2026-03-01' }
const mixed = {
  ...emptyPersonalForm(I_PAID_FOR_OTHERS), paidAmount: '1000.00', includeOwnShare: true, ownExpenseAmount: '400.00',
  moneyAccountId: '1', expenseCategoryId: '4', shares: [{ personAccountId: '7', amount: '600.00' }], transactionDate: '2026-03-01',
}
const operationJson = '{"operationId":5,"transactionId":50,"kind":"I_PAID_FOR_OTHERS","revision":0,"status":"POSTED","transactionDate":"2026-03-01","paidAmount":1000.00,"ownExpenseAmount":400.00,"description":null,'
  + '"components":[{"kind":"MONEY","accountId":1,"signedAmount":-1000.00},{"kind":"EXPENSE","categoryId":4,"amount":400.00},{"kind":"PERSON","accountId":7,"signedAmount":600.00,"debtRef":"origin:9"}],'
  + '"debts":[{"debtRef":"origin:9","personAccountId":7,"originDirection":"RECEIVABLE","direction":"RECEIVABLE","signedOutstanding":600.00,"revision":0}],"createdAt":"2026-03-01T00:00:00Z","updatedAt":"2026-03-01T00:00:00Z"}'
const debtJson = '{"debtRef":"origin:9","originKind":"DIRECT","operationId":5,"transactionId":50,"personAccountId":7,"personAccountName":"Asha","groupId":null,"groupPositionId":null,"revision":0,"sourceRevision":0,"direction":"RECEIVABLE","amount":600.00,"signedOutstanding":600.00,"transactionDate":"2026-03-01"}'
const paymentJson = `{"paymentId":3,"debtRef":"origin:9","transactionId":51,"direction":"RECEIVED","amount":300.00,"moneyAccountId":1,"personAccountId":7,"transactionDate":"2026-03-02","description":null,"positionRevision":1,"debt":${debtJson},"createdAt":"2026-03-02T00:00:00Z"}`

test('debt summary and history use separate bounded owner-scoped reads', async () => {
  const old = apiClient.defaults.adapter
  const seen = []
  apiClient.defaults.adapter = async (config) => {
    seen.push(config)
    const body = config.url.endsWith('/summary') ? debtJson
      : '{"items":[{"eventKind":"PAYMENT","signedAmount":-300.00,"positionRevision":1,"operationRevision":0,"transactionId":51,"paymentId":3,"effectiveDate":"2026-03-02","createdAt":"2026-03-02T00:00:00Z"}],"page":1,"size":1,"totalElements":2,"totalPages":2}'
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${body}}` }
  }
  try {
    assert.equal((await getPersonalDebtSummary('origin:9')).signedOutstanding, '600.00')
    const page = await getPersonalDebtHistory('origin:9', { page: 1, size: 1 })
    assert.equal(page.items[0].signedAmount, '-300.00')
    assert.equal(page.items[0].paymentId, '3')
    assert.deepEqual(seen.map((request) => request.url), ['/personal-debts/origin:9/summary', '/personal-debts/origin:9/history'])
    assert.deepEqual(seen[1].params, { page: 1, size: 1 })
    await assert.rejects(getPersonalDebtHistory('../x'), /Invalid debt reference/)
  } finally { apiClient.defaults.adapter = old }
})

test('currency helpers are exact at the documented maximum and reject sub-paise input', () => {
  assert.equal(sumCurrency(['0.10', '0.20']), '0.30')
  assert.equal(sumCurrency(['99999999999999999.98', '0.01']), '99999999999999999.99')
  assert.equal(subtractCurrency('1000', '333.33'), '666.67')
  assert.equal(subtractCurrency('0', '0.01'), '-0.01')
  assert.equal(absoluteCurrency('-600.5'), '600.50')
  assert.throws(() => toMinorUnits('1.001'))
})

test('personal operation form validates each mode and builds only documented fields', () => {
  assert.equal(personalOperationFormSchema.safeParse(otherPaid).success, true)
  assert.deepEqual(personalOperationPayload({ ...otherPaid, description: '  Dinner ' }), {
    kind: OTHER_PAID_FOR_ME, attributableAmount: '400.00', payerPersonAccountId: '7', expenseCategoryId: '4', transactionDate: '2026-03-01', description: 'Dinner',
  })
  assert.equal(personalOperationFormSchema.safeParse(mixed).success, true)
  assert.deepEqual(personalOperationPayload(mixed), {
    kind: I_PAID_FOR_OTHERS, paidAmount: '1000.00', ownExpenseAmount: '400.00', moneyAccountId: '1', expenseCategoryId: '4',
    shares: [{ personAccountId: '7', amount: '600.00' }], transactionDate: '2026-03-01',
  })
  const solely = { ...mixed, includeOwnShare: false, shares: [{ personAccountId: '7', amount: '1000.00' }] }
  assert.equal(personalOperationFormSchema.safeParse(solely).success, true)
  const body = personalOperationPayload(solely)
  assert.equal(body.ownExpenseAmount, '0')
  assert.equal('expenseCategoryId' in body, false)

  const issues = (values) => personalOperationFormSchema.safeParse(values).error.issues.map((issue) => issue.path.join('.'))
  assert.deepEqual(issues({ ...mixed, shares: [{ personAccountId: '7', amount: '500.00' }] }), ['shares.root'])
  assert.deepEqual(issues({ ...mixed, ownExpenseAmount: '400', shares: [{ personAccountId: '7', amount: '300' }, { personAccountId: '7', amount: '300' }] }), ['shares.1.personAccountId'])
  assert.deepEqual(issues({ ...otherPaid, myShare: '0.00' }), ['myShare'])
  assert.deepEqual(issues({ ...otherPaid, myShare: '1.001', correcting: true }), ['reason', 'myShare'])
  assert.equal(remainingForShare({ ...mixed, shares: [{ personAccountId: '7', amount: '' }] }, 0), '600.00')
  assert.equal(remainingForShare({ ...mixed, paidAmount: '400.00' }, 0), null)
})

test('preview requests are built only from complete forms and exclude the correction reason', () => {
  assert.deepEqual(personalPreviewRequest(otherPaid), { kind: 'personal-create', payload: personalOperationPayload(otherPaid) })
  assert.equal(personalPreviewRequest({ ...mixed, paidAmount: 'abc' }), null)
  assert.equal(personalPreviewRequest({ ...mixed, shares: [{ personAccountId: '7', amount: '500.00' }] }), null)
  const correction = personalPreviewRequest({ ...mixed, correcting: true, reason: '' }, { operationId: '5', revision: 2 })
  assert.deepEqual(correction, { kind: 'personal-correct', id: '5', payload: { expectedRevision: 2, replacement: personalOperationPayload(mixed) } })
})

test('backend preview sends exact keyless bodies and accepts only the documented preview shape', async () => {
  const previewJson = '{"change":"CORRECTION","kind":"I_PAID_FOR_OTHERS","expectedRevision":0,"transactionDate":"2026-03-01","paidAmount":99999999999999999.99,'
    + '"ownExpenseAmount":600.00,"expenseCategoryId":4,"previousOwnExpenseAmount":400.00,'
    + '"moneyEffects":[{"accountId":1,"change":-0.01,"balanceBefore":0.00,"balanceAfter":-0.01,"sufficient":false}],'
    + '"debtEffects":[{"debtRef":null,"personAccountId":7,"change":-200.00,"outstandingBefore":0.00,"outstandingAfter":-200.00,"directionAfter":"PAYABLE"}],"sufficientFunds":false}'
  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${previewJson}}` }
  }
  try {
    const result = await previewPersonalOperation({ kind: 'personal-correct', id: '5', payload: { expectedRevision: 0, replacement: { ...personalOperationPayload(mixed), moneyAccountId: '9007199254740993' } } })
    assert.equal(result.paidAmount, '99999999999999999.99')
    assert.equal(result.moneyEffects[0].change, '-0.01')
    assert.equal(result.debtEffects[0].outstandingAfter, '-200.00')
    assert.equal(result.debtEffects[0].debtRef, null)
    assert.equal(requests[0].url, '/personal-expense-operations/5/corrections/preview')
    assert.match(requests[0].data, /^\{"expectedRevision":0,"replacement":\{"kind":"I_PAID_FOR_OTHERS","paidAmount":1000\.00,"ownExpenseAmount":400\.00,"moneyAccountId":9007199254740993,/)
    assert.equal(requests[0].headers.get('Idempotency-Key'), undefined)
    await previewPersonalOperation({ kind: 'personal-reverse', id: '5', payload: { expectedRevision: 1, reason: 'ignored' } })
    assert.equal(requests[1].url, '/personal-expense-operations/5/reverse/preview')
    assert.equal(requests[1].data, '{"expectedRevision":1}')
    await previewPersonalOperation({ kind: 'personal-create', payload: personalOperationPayload(otherPaid) })
    assert.equal(requests[2].url, '/personal-expense-operations/preview')
    await assert.rejects(previewPersonalOperation({ kind: 'personal-reverse', id: '../1', payload: { expectedRevision: 1 } }), /Invalid identifier/)
  } finally { apiClient.defaults.adapter = old }

  const valid = {
    change: 'CREATE', kind: 'OTHER_PAID_FOR_ME', expectedRevision: null, transactionDate: '2026-03-01', paidAmount: '400.00',
    ownExpenseAmount: '400.00', expenseCategoryId: '4', previousOwnExpenseAmount: null, moneyEffects: [],
    debtEffects: [{ debtRef: null, personAccountId: '7', change: '-400.00', outstandingBefore: '0.00', outstandingAfter: '-400.00', directionAfter: 'PAYABLE' }],
    sufficientFunds: true,
  }
  assert.equal(operationPreviewSchema.safeParse(valid).success, true)
  assert.equal(operationPreviewSchema.safeParse({ ...valid, estimate: true }).success, false)
  assert.equal(operationPreviewSchema.safeParse({ ...valid, expectedRevision: '0' }).success, false)
  assert.equal(operationPreviewSchema.safeParse({ ...valid, debtEffects: [{ ...valid.debtEffects[0], directionAfter: 'OWED' }] }).success, false)
  assert.equal(operationPreviewSchema.safeParse({ ...valid, moneyEffects: [{ accountId: '1', change: -1, balanceBefore: '0', balanceAfter: '-1', sufficient: false }] }).success, false)
  assert.equal(capabilitiesSchema.safeParse({ financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true }).success, true)
  assert.equal(capabilitiesSchema.parse({ financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true, personalOperationPreview: true }).personalOperationPreview, true)
})

test('server field errors map onto form fields, including correction and share paths', () => {
  assert.deepEqual(mapPersonalFieldErrors({
    'replacement.attributableAmount': 'bad', 'shares[1].amount': 'too much', shares: 'mismatch', unknown: 'x', reason: 'required',
  }), [['myShare', 'bad'], ['shares.1.amount', 'too much'], ['shares.root', 'mismatch'], ['reason', 'required']])
  assert.deepEqual(mapPersonalFieldErrors(null), [])
})

test('response schemas accept documented compositions and reject undocumented shapes', async () => {
  const recent = (row) => recentTransactionsSchema.safeParse([{ id: '1', type: 'EXPENSE', amount: '1.00', transactionDate: '2026-03-01', status: 'POSTED',
    accountName: null, sourceAccountName: null, destinationAccountName: null, personName: null, categoryName: null, description: null, ...row }]).success
  const components = [{ kind: 'MONEY', accountId: '1', signedAmount: '-1.00' }]
  assert.equal(recent({}), true)
  assert.equal(recent({ components }), false)
  assert.equal(recent({ type: 'ON_BEHALF' }), false)
  assert.equal(recent({ type: 'ON_BEHALF', operationId: '5', ownExpenseAmount: '0.00', components }), true)
  assert.equal(recent({ type: 'ON_BEHALF', operationId: '5', ownExpenseAmount: '0.00', components: [] }), false)
  assert.equal(recent({ type: 'ON_BEHALF', status: 'REVERSED', operationId: '5', ownExpenseAmount: '0.00', components: [] }), true)
  assert.equal(financialComponentSchema.safeParse({ kind: 'EXPENSE', categoryId: '4', amount: '1.00', accountId: '1' }).success, false)
  assert.equal(financialComponentSchema.safeParse({ kind: 'MONEY', accountId: '1', signedAmount: '1.00', debtRef: 'origin:1' }).success, false)
  assert.equal(financialComponentSchema.safeParse({ kind: 'PERSON', accountId: '1', signedAmount: '1.00', extra: true }).success, false)

  const old = apiClient.defaults.adapter
  const seen = []
  apiClient.defaults.adapter = async (config) => {
    seen.push(config)
    const body = config.url.startsWith('/transactions/')
      ? '{"id":50,"type":"ON_BEHALF","amount":99999999999999999.99,"transactionDate":"2026-03-01","sourceAccountId":1,"destinationAccountId":null,"personAccountId":null,"categoryId":null,"dueDate":null,"description":null,"notes":null,"status":"POSTED","revision":0,"createdAt":"2026-03-01T00:00:00Z","updatedAt":"2026-03-01T00:00:00Z","operationId":5,"ownExpenseAmount":0.00,"components":[{"kind":"MONEY","accountId":1,"signedAmount":-99999999999999999.99}]}'
      : config.url.startsWith('/personal-debts/') ? `{"debt":${debtJson},"history":[]}` : operationJson
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${body}}` }
  }
  try {
    const row = await getTransaction('50')
    assert.equal(row.amount, '99999999999999999.99')
    assert.equal(row.components[0].signedAmount, '-99999999999999999.99')
    assert.deepEqual(transactionRowInfo({ ...row, components: [{ kind: 'MONEY', accountId: '1', signedAmount: '-1.00' }] }).label, 'I paid for others')
    const operation = await getPersonalOperation('5')
    assert.equal(operation.revision, 0)
    assert.equal(operation.debts[0].signedOutstanding, '600.00')
    assert.deepEqual(formFromOperation(operation).shares, [{ personAccountId: '7', amount: '600.00' }])
    assert.equal(formFromOperation(operation).ownExpenseAmount, '400.00')
    assert.equal((await getPersonalDebt('origin:9')).debt.revision, 0)
    assert.equal(seen.at(-1).headers.get('X-Financial-Contract'), '2')
    const reversed = {
      operationId: '5', transactionId: '50', kind: 'I_PAID_FOR_OTHERS', revision: '1', status: 'REVERSED', transactionDate: '2026-03-01',
      paidAmount: '1000.00', ownExpenseAmount: '400.00', description: null, components: [],
      debts: [{ debtRef: 'origin:9', personAccountId: '7', originDirection: 'RECEIVABLE', direction: 'SETTLED', signedOutstanding: '0.00', revision: '1' }],
      createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z',
    }
    assert.equal(personalOperationSchema.safeParse(reversed).success, true)
    assert.equal(personalOperationSchema.safeParse({ ...reversed, status: 'POSTED' }).success, false)
    await assert.rejects(getPersonalDebt('../x'), /Invalid debt reference/)
    await assert.rejects(getPersonalOperation('5/../1'), /Invalid identifier/)
  } finally { apiClient.defaults.adapter = old }
})

test('operation and debt payment bodies serialize amounts and ids as exact JSON numbers', async () => {
  const body = stringify(operationBody({ ...personalOperationPayload(mixed), paidAmount: '99999999999999999.99', moneyAccountId: '9007199254740993' }))
  assert.match(body, /"paidAmount":99999999999999999\.99,"ownExpenseAmount":400\.00,"moneyAccountId":9007199254740993,/)
  assert.deepEqual(debtPaymentDirection('600.00'), 'RECEIVED')
  assert.deepEqual(debtPaymentDirection('-0.01'), 'MADE')
  assert.equal(debtPaymentDirection('0.00'), null)
  assert.equal(remainingAfterPayment('-600.00', '300.00'), '300.00')
  assert.equal(remainingAfterPayment('600.00', '600.01'), null)

  const old = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${paymentJson}}` }
  }
  try {
    const debt = { debtRef: 'origin:9', revision: 0 }
    const input = debtPaymentPayload(debt, { amount: '300.00', moneyAccountId: '9007199254740993', transactionDate: '2026-03-02', description: ' ' })
    const result = await writeDebtPayment({ ...input, key: 'abc-1' })
    assert.equal(result.amount, '300.00')
    assert.equal(requests[0].url, '/personal-debts/origin:9/payments')
    assert.equal(requests[0].data, '{"transactionDate":"2026-03-02","expectedRevision":0,"amount":300.00,"moneyAccountId":9007199254740993}')
    assert.equal(requests[0].headers.get('Idempotency-Key'), 'abc-1')
    await assert.rejects(writeDebtPayment({ ...input, debtRef: 'loan:9', key: 'abc-2' }), /Invalid debt payment/)
    assert.equal(requests.length, 1)
  } finally { apiClient.defaults.adapter = old }
})

test('debt settlement components describe the reduction rather than a new debt', () => {
  assert.equal(personEffect('700.00'), 'They owe you')
  assert.equal(personEffect('700.00', true), 'Reduces what you owe them')
  assert.equal(personEffect('-600.00', true), 'Reduces what they owe you')
  assert.equal(personEffect('0.00', true), 'Settled')
})

test('capabilities fail closed when the backend does not advertise new features', async () => {
  const old = apiClient.defaults.adapter
  apiClient.defaults.adapter = async (config) => { throw new axios.AxiosError('Not found', 'ERR_BAD_REQUEST', config, null, { status: 404, data: '{"success":false,"message":"Not found","errorCode":"NOT_FOUND","errors":null}', config }) }
  try {
    await assert.rejects(capabilitiesOptions().queryFn({ signal: undefined }), (error) => error.status === 404)
  } finally { apiClient.defaults.adapter = old }
})

test('new financial writes persist, retry with the same key and keep legacy recovery records working', async () => {
  const old = apiClient.defaults.adapter
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key),
  } })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_key, callback) => callback() } } })
  useAuthStore.getState().setAccessToken('test-token')
  useAuthStore.getState().setAuthenticated({ id: 1 })
  let mode = 'timeout'
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push({ key: config.headers.get('Idempotency-Key'), body: config.data, method: config.method, path: config.url })
    if (mode === 'timeout') throw new axios.AxiosError('Network error', 'ERR_NETWORK', config)
    if (mode === 'conflict') throw new axios.AxiosError('Conflict', 'ERR_BAD_REQUEST', config, null, {
      status: 409, data: '{"success":false,"message":"Conflict","errorCode":"REVISION_CONFLICT","errors":null}', config,
    })
    const data = config.url.includes('/payments') ? paymentJson : config.url.startsWith('/transactions')
      ? '{"id":10,"type":"EXPENSE","amount":12.30,"transactionDate":"2026-01-01","sourceAccountId":1,"destinationAccountId":null,"personAccountId":null,"categoryId":4,"dueDate":null,"description":null,"notes":null,"status":"POSTED","revision":0,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}'
      : operationJson
    return { status: 200, config, headers: {}, data: `{"success":true,"data":${data}}` }
  }
  try {
    const inputs = [
      { kind: 'personal-create', payload: personalOperationPayload(mixed) },
      { kind: 'personal-correct', id: '5', payload: { expectedRevision: 0, reason: 'Fix', replacement: personalOperationPayload(otherPaid) } },
      { kind: 'personal-reverse', id: '5', payload: { expectedRevision: 1, reason: 'Duplicate' } },
      debtPaymentPayload({ debtRef: 'origin:9', revision: 0 }, { amount: '300.00', moneyAccountId: '1', transactionDate: '2026-03-02', description: '' }),
    ]
    const paths = ['/personal-expense-operations', '/personal-expense-operations/5/corrections', '/personal-expense-operations/5/reverse', '/personal-debts/origin:9/payments']
    for (const [index, input] of inputs.entries()) {
      mode = 'timeout'
      const start = requests.length
      await assert.rejects(executeTransaction('1', input))
      assert.equal(readPendingOperation('1').kind, input.kind)
      await assert.rejects(executeTransaction('1', { ...input }), /previous financial operation is unresolved/)
      mode = 'success'
      await executeTransaction('1')
      assert.equal(readPendingOperation('1'), null)
      assert.deepEqual(requests[start], requests[start + 1])
      assert.equal(requests[start].path, paths[index])
    }
    assert.equal(new Set(requests.map((request) => request.key)).size, inputs.length)
    assert.match(requests[0].body, /"paidAmount":1000\.00,"ownExpenseAmount":400\.00,"moneyAccountId":1,"expenseCategoryId":4,"shares":\[\{"personAccountId":7,"amount":600\.00\}\]/)
    assert.match(requests[2].body, /^\{"expectedRevision":0,"reason":"Fix","replacement":\{"kind":"OTHER_PAID_FOR_ME","attributableAmount":400\.00/)

    mode = 'conflict'
    await assert.rejects(executeTransaction('1', inputs[2]), /Conflict/)
    assert.equal(readPendingOperation('1').definitive, true)

    storage.clear()
    const legacyKey = '00000000-0000-4000-8000-000000000001'
    const legacy = { kind: 'create', key: legacyKey, payload: { type: 'EXPENSE', amount: '12.30', transactionDate: '2026-01-01', sourceAccountId: '1', categoryId: '4' } }
    storage.set('money-manager:pending-transaction:http://localhost:8080/api/v1:1', JSON.stringify(legacy))
    assert.equal(readPendingOperation('1').kind, 'create')
    mode = 'success'
    await executeTransaction('1')
    assert.equal(requests.at(-1).key, legacyKey)
    assert.equal(requests.at(-1).path, '/transactions')
    assert.equal(readPendingOperation('1'), null)
  } finally {
    apiClient.defaults.adapter = old
    useAuthStore.getState().clearSession()
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor); else delete globalThis.localStorage
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator
  }
})
