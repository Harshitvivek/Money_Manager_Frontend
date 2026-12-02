import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { apiClient } from '../src/api/client.js'
import { activateGroupIdentity, getGroupIdentity } from '../src/api/group.api.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import { mainNavigation, navigationCapabilitiesOptions, visibleNavigation } from '../src/app/navigation.js'
import '../src/features/auth/session.js'
import {
  activateWithRecovery, activationErrorMessage, activationFormSchema, copyText, groupsEnabled, readPendingActivation,
  usernameInputProps,
} from '../src/features/groups/groupActivation.js'
import { useAuthStore } from '../src/store/auth.store.js'

const code = 'U0123456789ABCDEFGHJKMNPQRS'
const ref = 'gu_0123456789ABCDEFGHJKMNPQRS'
const active = { activated: true, username: 'alice_1', userCode: code, groupUserRef: ref, displayName: 'Alice', activatedAt: '2026-01-02T03:04:05Z' }
const inactive = { activated: false, username: null, userCode: null, groupUserRef: null, displayName: null, activatedAt: null }
const ok = (config, data, status = 200) => ({ data: { success: true, data }, status, config, headers: {} })
const fail = (config, status, errorCode, errors = null) => {
  throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, { status, data: { success: false, message: 'Rejected', errorCode, errors }, config })
}
const failFinancial = (config, status, errorCode) => {
  throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, {
    status, data: JSON.stringify({ success: false, message: 'Rejected', errorCode, errors: null }), config,
  })
}

function withBrowser(run) {
  const descriptors = ['localStorage', 'navigator'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  const data = new Map()
  let tail = Promise.resolve()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key),
  } })
  // A real FIFO mutex so concurrent "tabs" are serialized like navigator.locks.
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: (_name, callback) => {
    const result = tail.then(() => callback())
    tail = result.catch(() => undefined)
    return result
  } } } })
  return Promise.resolve(run(data)).finally(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]
    }
  })
}

test('group identity API validates the exact response shape and sends only username plus Idempotency-Key', async () => {
  const original = apiClient.defaults.adapter
  const calls = []
  let next = inactive
  apiClient.defaults.adapter = async (config) => {
    calls.push({ method: config.method, url: config.url, body: config.data, key: config.headers['Idempotency-Key'] })
    return ok(config, next, config.method === 'post' ? 201 : 200)
  }
  try {
    assert.deepEqual(await getGroupIdentity(), inactive)
    next = active
    assert.deepEqual(await activateGroupIdentity('alice_1', 'key-1'), active)
    assert.deepEqual(calls[1], { method: 'post', url: '/users/me/group-identity', body: '{"username":"alice_1"}', key: 'key-1' })
    next = { ...active, mobileNumber: '9999999999' }
    await assert.rejects(getGroupIdentity(), /invalid Groups identity/)
    next = { ...inactive, username: 'alice_1' }
    await assert.rejects(getGroupIdentity(), /invalid Groups identity/)
    const before = calls.length
    await assert.rejects(activateGroupIdentity('alice_1', 'bad key!'), /Invalid idempotency key/)
    assert.equal(calls.length, before)
  } finally { apiClient.defaults.adapter = original }
})

test('activation form enforces username rules and mobile-friendly input attributes', () => {
  const valid = (username) => activationFormSchema.safeParse({ username }).success
  assert.equal(valid('Alice_1'), true)
  assert.equal(valid('  bob  '), true)
  assert.equal(valid('a'.repeat(30)), true)
  for (const bad of ['ab', 'a'.repeat(31), '1alice', '_alice', 'al ice', 'alicÃ©', 'al-ice', 'Admin', 'GROUPS', 'money_manager']) {
    assert.equal(valid(bad), false, bad)
  }
  assert.equal(usernameInputProps.autoCapitalize, 'none')
  assert.equal(usernameInputProps.autoCorrect, 'off')
  assert.equal(usernameInputProps.spellCheck, false)
  assert.equal(usernameInputProps.enterKeyHint, 'go')
})

test('server activation errors map to field or form messages', () => {
  assert.match(activationErrorMessage({ status: 409, errorCode: 'USERNAME_TAKEN' }).username, /just taken/)
  assert.equal(activationErrorMessage({ status: 400, errorCode: 'USERNAME_INVALID', errors: { username: 'Reserved.' } }).username, 'Reserved.')
  assert.match(activationErrorMessage({ status: 429, errorCode: 'GROUP_IDENTITY_RATE_LIMITED' }).form, /Too many/)
  assert.match(activationErrorMessage({ status: 503, errorCode: 'GROUP_IDENTITY_UNAVAILABLE' }).form, /Nothing was changed/)
  assert.match(activationErrorMessage({ status: 409, errorCode: 'GROUP_IDENTITY_IMMUTABLE' }).form, /already active/)
  assert.match(activationErrorMessage({ status: null, message: 'Unable to reach the service.' }).form, /unknown/)
})

test('activation retries reuse the saved key across uncertain failures, reloads and tabs; conflicts discard it', async () => {
  const original = apiClient.defaults.adapter
  const sent = []
  let outcome = 'network'
  apiClient.defaults.adapter = async (config) => {
    sent.push({ key: config.headers['Idempotency-Key'], body: JSON.parse(config.data) })
    if (outcome === 'network') throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config)
    if (outcome === 'unavailable') fail(config, 503, 'GROUP_IDENTITY_UNAVAILABLE')
    if (outcome === 'taken') fail(config, 409, 'USERNAME_TAKEN')
    return ok(config, active, 201)
  }
  useAuthStore.getState().setAccessToken('token')
  useAuthStore.getState().setAuthenticated({ id: 7 })
  try {
    await withBrowser(async (data) => {
      await assert.rejects(activateWithRecovery(7, ' Alice_1 '), (error) => error.status === null)
      const saved = readPendingActivation(7)
      assert.equal(saved.username, 'alice_1')
      assert.deepEqual(sent[0], { key: saved.key, body: { username: 'alice_1' } })

      outcome = 'unavailable'
      await assert.rejects(activateWithRecovery(7, 'ALICE_1'), (error) => error.errorCode === 'GROUP_IDENTITY_UNAVAILABLE')
      assert.equal(sent[1].key, saved.key)
      assert.deepEqual(readPendingActivation(7), saved)

      // Two tabs retrying concurrently are serialized and send the same key.
      outcome = 'network'
      await Promise.allSettled([activateWithRecovery(7, 'alice_1'), activateWithRecovery(7, 'alice_1')])
      assert.equal(sent[2].key, saved.key)
      assert.equal(sent[3].key, saved.key)

      outcome = 'ok'
      assert.deepEqual(await activateWithRecovery(7, 'alice_1'), active)
      assert.equal(sent[4].key, saved.key)
      assert.equal(readPendingActivation(7), null)

      outcome = 'network'
      await assert.rejects(activateWithRecovery(7, 'bob_1'))
      const bob = readPendingActivation(7)
      assert.notEqual(bob.key, saved.key)
      outcome = 'taken'
      await assert.rejects(activateWithRecovery(7, 'bob_1'), (error) => error.errorCode === 'USERNAME_TAKEN')
      assert.equal(sent.at(-1).key, bob.key)
      assert.equal(readPendingActivation(7), null)

      outcome = 'network'
      await assert.rejects(activateWithRecovery(7, 'carol_1'))
      const carol = readPendingActivation(7)
      outcome = 'ok'
      await activateWithRecovery(7, 'dave_1')
      assert.notEqual(sent.at(-1).key, carol.key)

      const [storageKey] = [...data.keys()].filter((key) => key.startsWith('money-manager:group-activation:'))
      assert.equal(storageKey, undefined)
      data.set('money-manager:group-activation:http://localhost:8080/api/v1:7', '{"key":"x"')
      assert.equal(readPendingActivation(7), null)
      assert.equal(data.size, 0)

      const count = sent.length
      useAuthStore.getState().setAuthenticated({ id: 8 })
      await assert.rejects(activateWithRecovery(7, 'alice_1'), /session changed/)
      assert.equal(sent.length, count)
    })
  } finally {
    apiClient.defaults.adapter = original
    useAuthStore.getState().clearSession()
  }
})

test('copy uses the Clipboard API and falls back to execCommand or reports failure', async () => {
  const written = []
  assert.equal(await copyText('U1', { navigator: { clipboard: { writeText: async (text) => { written.push(text) } } } }), true)
  assert.deepEqual(written, ['U1'])

  const nodes = []
  const document = {
    body: { appendChild: (node) => nodes.push(node), removeChild: (node) => nodes.splice(nodes.indexOf(node), 1) },
    createElement: () => ({ style: {}, setAttribute() {}, select() { this.selected = true } }),
    execCommand: (command) => command === 'copy' && nodes[0]?.selected && nodes[0].value === 'U2',
  }
  const denied = { clipboard: { writeText: async () => { throw new Error('denied') } } }
  assert.equal(await copyText('U2', { navigator: denied, document }), true)
  assert.equal(nodes.length, 0)
  assert.equal(await copyText('U3', { navigator: denied, document: { ...document, execCommand: () => false } }), false)
  assert.equal(await copyText('U4', {}), false)
})

test('Groups navigation is shown only when the backend advertises groupIdentity', async () => {
  const original = apiClient.defaults.adapter
  let body = null
  apiClient.defaults.adapter = async (config) => {
    if (!body) failFinancial(config, 404, 'NOT_FOUND')
    return { data: `{"success":true,"data":${body}}`, status: 200, config, headers: {} }
  }
  try {
    const query = navigationCapabilitiesOptions()
    assert.deepEqual(query.queryKey, ['capabilities'])
    await assert.rejects(query.queryFn({ signal: undefined }), (error) => error.status === 404)
    body = '{"financialContract":2,"personalExpenseOperations":true,"personalDebtPayments":true,"groupIdentity":true,"groupFinancials":false}'
    assert.equal(groupsEnabled(await query.queryFn({ signal: undefined })), true)
  } finally { apiClient.defaults.adapter = original }
  const labels = (capabilities) => visibleNavigation(mainNavigation, capabilities).map((item) => item.label)
  assert.equal(labels(undefined).includes('Groups'), false)
  assert.equal(labels({ financialContract: 0, personalExpenseOperations: false, personalDebtPayments: false }).includes('Groups'), false)
  assert.equal(labels({ groupIdentity: false }).includes('Groups'), false)
  assert.equal(labels({ groupIdentity: true, groupFinancials: false }).includes('Groups'), true)
  assert.equal(labels(undefined).length, mainNavigation.length - 1)
  assert.equal(groupsEnabled({ groupIdentity: 'true' }), false)
  const parsed = capabilitiesSchema.parse({ financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true, groupIdentity: true, groupFinancials: false })
  assert.equal(parsed.groupIdentity, true)
  assert.equal(capabilitiesSchema.safeParse({ financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true, groupIdentity: 'yes' }).success, false)
})

test('capability errors stay errors and retry updates both shared observers', async () => {
  const original = apiClient.defaults.adapter
  const client = new QueryClient()
  let mode = 'failure'
  apiClient.defaults.adapter = async (config) => {
    if (mode === 'failure') failFinancial(config, 503, 'SERVICE_UNAVAILABLE')
    const body = mode === 'malformed'
      ? '{"financialContract":2,"personalExpenseOperations":true,"personalDebtPayments":true,"groupIdentity":"yes"}'
      : `{"financialContract":2,"personalExpenseOperations":true,"personalDebtPayments":true,"groupIdentity":${mode === 'enabled'}}`
    return { data: `{"success":true,"data":${body}}`, status: 200, config, headers: {} }
  }
  const nav = new QueryObserver(client, navigationCapabilitiesOptions())
  const page = new QueryObserver(client, navigationCapabilitiesOptions())
  const unsubscribeNav = nav.subscribe(() => {})
  const unsubscribePage = page.subscribe(() => {})
  try {
    await nav.refetch()
    assert.equal(nav.getCurrentResult().isError, true)
    assert.equal(page.getCurrentResult().data, undefined)
    mode = 'malformed'
    await page.refetch()
    assert.equal(page.getCurrentResult().isError, true)
    assert.equal(page.getCurrentResult().error.errorCode, 'INVALID_CAPABILITIES_RESPONSE')
    assert.equal(page.getCurrentResult().data, undefined)
    mode = 'disabled'
    await page.refetch()
    assert.equal(page.getCurrentResult().isSuccess, true)
    assert.equal(nav.getCurrentResult().data.groupIdentity, false)
    mode = 'enabled'
    await nav.refetch()
    assert.equal(page.getCurrentResult().data.groupIdentity, true)
    mode = 'failure'
    await nav.refetch()
    assert.equal(nav.getCurrentResult().isError, true)
    assert.equal(page.getCurrentResult().isError, true)
  } finally {
    unsubscribeNav()
    unsubscribePage()
    client.clear()
    apiClient.defaults.adapter = original
  }
})
