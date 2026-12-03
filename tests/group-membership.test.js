import test from 'node:test'
import assert from 'node:assert/strict'
import axios from 'axios'
import { apiClient } from '../src/api/client.js'
import { capabilitiesSchema } from '../src/api/financialSchemas.js'
import { groupExpenseBody } from '../src/api/groupExpense.api.js'
import { emptyExpenseForm, expenseFormSchema, expensePayload } from '../src/features/groups/groupExpenseForm.js'
import {
  acceptInviteLink, createGroup, createInviteLink, getGroup, inviteMember, listGroups, listGroupOverview, listMembers, previewInviteLink,
  transferOwnership,
} from '../src/api/groupMembership.api.js'
import { safeReturnPath } from '../src/app/returnPath.js'
import '../src/features/auth/session.js'
import {
  activityText, createGroupBody, createGroupSchema, groupErrorMessage, groupKeys, isStale, isUncertain, keyedWrite,
  lookupTarget, membershipEnabled, newRequestId, parseGroupId, permissions, readPendingWrite,
} from '../src/features/groups/groupRules.js'
import { invalidateGroupActionEffects } from '../src/features/groups/useGroupAction.js'
import {
  captureInvite, clearStashedInvite, inviteLinkUrl, parseInviteCode, readStashedInvite, stashInvite,
} from '../src/features/groups/inviteCode.js'
import { useAuthStore } from '../src/store/auth.store.js'

const t0 = '2026-01-02T03:04:05Z'
const inviteCode = `G-${'A'.repeat(20)}_-${'b'.repeat(21)}`
const member = (over = {}) => ({
  id: 11, username: 'alice_1', displayName: 'Alice', role: 'OWNER', status: 'ACTIVE', exitReason: null, revision: 0,
  firstJoinedAt: t0, joinedAt: t0, leftAt: null, ...over,
})

test('group lifecycle changes refresh dashboard group activity visibility', async () => {
  const keys = []
  await invalidateGroupActionEffects({ invalidateQueries: async ({ queryKey }) => keys.push(queryKey) }, 7)
  assert.deepEqual(keys, [['groups', '7'], ['dashboard', 'group-activity']])
})
const group = (over = {}) => ({
  id: 5, name: 'Trip', description: null, type: 'SHARED_EXPENSES', currency: 'INR', status: 'ACTIVE', revision: 3,
  myMembership: member(), createdAt: t0, updatedAt: t0, archivedAt: null, ...over,
})
const ok = (config, data, status = 200) => ({ data: JSON.stringify({ success: true, data }), status, config, headers: {} })
const reject = (config, status, errorCode) => {
  throw new axios.AxiosError('Rejected', 'ERR_BAD_REQUEST', config, null, { status, data: JSON.stringify({ success: false, message: 'Rejected', errorCode }), config })
}

async function withAdapter(handler, run) {
  const original = apiClient.defaults.adapter
  const calls = []
  apiClient.defaults.adapter = async (config) => {
    calls.push({ method: config.method, url: config.url, params: config.params, body: config.data && JSON.parse(config.data), key: config.headers['Idempotency-Key'] })
    return handler(config, calls.length)
  }
  try { await run(calls) } finally { apiClient.defaults.adapter = original }
}

function memoryStorage() {
  const data = new Map()
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) }
}

async function withLocalStorage(run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = memoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  try { await run(store.data) } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage
  }
}

test('group responses are strictly validated and reject undocumented fields such as user IDs', async () => {
  let next = { items: [group()], page: 0, size: 20, totalElements: 1, totalPages: 1 }
  await withAdapter((config) => ok(config, next), async (calls) => {
    assert.equal((await listGroups({ page: 2, size: 20 })).items[0].name, 'Trip')
    assert.deepEqual(calls[0].params, { page: 2, size: 20 })
    next = group({ myMembership: member({ userId: 9 }) })
    await assert.rejects(getGroup(5), /invalid Groups response/)
    next = { ...group(), ownerUserId: 1 }
    await assert.rejects(getGroup(5), /invalid Groups response/)
    next = group({ currency: 'USD' })
    await assert.rejects(getGroup(5), /invalid Groups response/)
    const before = calls.length
    await assert.rejects(getGroup('5/../../users'), /Invalid identifier/)
    await assert.rejects(listMembers(5, { size: 101 }), /Invalid page/)
    assert.equal(calls.length, before)
  })
})

test('group overview reads one page and preserves exact signed balances and identifiers', async () => {
  const original = apiClient.defaults.adapter
  const requests = []
  apiClient.defaults.adapter = async (config) => {
    requests.push(config)
    const body = JSON.stringify({ success: true, data: {
      items: [{ group: group({ id: '9007199254740993' }), netOutstanding: '-9007199254740993.45', latestActivity: null }],
      page: 0, size: 20, totalElements: 1, totalPages: 1,
    } }).replace('"9007199254740993"', '9007199254740993').replace('"-9007199254740993.45"', '-9007199254740993.45')
    return { data: body, status: 200, config, headers: {} }
  }
  try {
    const page = await listGroupOverview({ page: 0, size: 20 })
    assert.equal(page.items[0].group.id, '9007199254740993')
    assert.equal(page.items[0].netOutstanding, '-9007199254740993.45')
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/groups/overview')
  } finally { apiClient.defaults.adapter = original }
})

test('membership writes send exactly the documented bodies', async () => {
  const change = { group: group(), membership: member({ id: 12, role: 'OWNER' }) }
  await withAdapter((config) => ok(config, config.url === '/groups' ? group() : change, 201), async (calls) => {
    await createGroup({ name: 'Trip', description: null, type: 'SHARED_EXPENSES', extra: 1 }, 'key-1')
    assert.deepEqual(calls[0], {
      method: 'post', url: '/groups', params: undefined, key: 'key-1',
      body: { name: 'Trip', description: null, type: 'SHARED_EXPENSES', currency: 'INR' },
    })

    await transferOwnership(5, { expectedGroupRevision: 3, expectedMemberRevision: 1, newOwnerMembershipId: 12 })
    assert.deepEqual(calls[1].body, { expectedGroupRevision: 3, expectedMemberRevision: 1, newOwnerMembershipId: 12 })
    assert.equal(calls[1].url, '/groups/5/transfer-owner')
    await assert.rejects(createGroup({ name: 'x', type: 'SHARED_EXPENSES' }, 'bad key!'), /Invalid idempotency key/)
    assert.equal(calls.length, 2)
  })
})

test('long group and member IDs survive HTTP, links, selection, cache keys and numeric JSON', async () => {
      const ids = ['9007199254740992', '9007199254740993', '9223372036854775807']
      const original = apiClient.defaults.adapter
      const calls = []
      apiClient.defaults.adapter = async (config) => {
        calls.push(config)
        const body = JSON.stringify({ success: true, data: {
          items: ids.map((id) => group({ id, myMembership: member({ id }) })), page: 0, size: 20, totalElements: 3, totalPages: 1,
        } }).replace(/("(?:id|groupId)":)"(\d+)"/g, '$1$2')
        if (config.method === 'post') {
          const change = JSON.stringify({ success: true, data: { group: group(), membership: member() } })
          return { data: change, status: 200, config, headers: {} }
        }
        return { data: body, status: 200, config, headers: {} }
      }
      try {
        const page = await listGroups()
        assert.deepEqual(page.items.map((g) => g.id), ids)
        assert.deepEqual(page.items.map((g) => g.myMembership.id), ids)
        const form = { ...emptyExpenseForm('SHARED', page.items.map((g) => g.myMembership), '2026-03-01'), amount: '100', description: 'Lunch' }
        assert.equal(expenseFormSchema.safeParse(form).success, true)
        const body = groupExpenseBody(expensePayload(form, 0))
        for (const id of ids) {
          assert.equal(parseGroupId(`/groups/${id}`.slice('/groups/'.length)), id)
          assert.ok(body.includes(`"membershipId":${id}`))
        }
        assert.notDeepEqual(groupKeys.group('1', ids[0]), groupKeys.group('1', ids[1]))
        await transferOwnership(ids[1], { expectedGroupRevision: 0, expectedMemberRevision: 0, newOwnerMembershipId: ids[2] })
        assert.equal(calls.at(-1).url, `/groups/${ids[1]}/transfer-owner`)
        assert.match(calls.at(-1).data, /"newOwnerMembershipId":9223372036854775807/)
        for (const bad of ['0', '01', '9223372036854775808', '1e3', 9007199254740992]) {
          await assert.rejects(getGroup(bad), /Invalid identifier/)
        }
      } finally { apiClient.defaults.adapter = original }
})

test('invite codes travel only in request bodies and created codes are validated', async () => {
  const link = { id: 3, groupId: 5, creatorMembershipId: 11, clientRequestId: '0b6f3f5e-1c1d-4f7e-9a3b-2f1d0c9e8a7b', status: 'ACTIVE', revision: 0, createdAt: t0, expiresAt: t0, revokedAt: null }
  await withAdapter((config) => {
    if (config.url.endsWith('/preview')) return ok(config, { groupName: 'Trip', groupType: 'SHARED_EXPENSES', expiresAt: t0, myMembershipStatus: 'REMOVED' })
    if (config.url.endsWith('/accept')) return ok(config, { group: group(), joined: false })
    return ok(config, { link, code: inviteCode, groupRevision: 4 }, 201)
  }, async (calls) => {
    assert.equal((await previewInviteLink(inviteCode)).myMembershipStatus, 'REMOVED')
    assert.deepEqual(calls[0], { method: 'post', url: '/group-invite-links/preview', params: undefined, body: { code: inviteCode }, key: undefined })
    assert.equal((await acceptInviteLink(inviteCode)).joined, false)
    assert.ok(calls.every((call) => !call.url.includes(inviteCode)))
    const created = await createInviteLink(5, { expectedGroupRevision: 3, clientRequestId: link.clientRequestId })
    assert.equal(created.code, inviteCode)
    await assert.rejects(previewInviteLink('G-short'), /Invalid invite code/)
    await assert.rejects(createInviteLink(5, { expectedGroupRevision: 3, clientRequestId: 'reused' }), /Invalid request ID/)
    assert.equal(calls.length, 3)
  })
  assert.match(newRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('targeted invites resend the identical body and key after an uncertain result', async () => {
  useAuthStore.getState().setAccessToken('token')
  useAuthStore.getState().setAuthenticated({ id: 7 })
  const invitation = { id: 8, groupId: 5, groupName: 'Trip', groupType: 'SHARED_EXPENSES', inviter: { username: 'alice_1', displayName: null }, target: { username: 'bob_22', displayName: 'Bob' }, status: 'PENDING', revision: 0, createdAt: t0, expiresAt: t0, respondedAt: null }
  try {
    await withLocalStorage(async (store) => {
      await withAdapter((config, n) => (n === 1 ? reject(config, 503, null) : ok(config, { invitation, groupRevision: 4 }, 201)), async (calls) => {
        const write = (body) => keyedWrite({
          userId: 7, scope: 'invite:5', intent: '{"ref":"gu_X"}', body, send: (saved, key) => inviteMember(5, saved, key),
        })

        const first = { expectedGroupRevision: 3, target: { kind: 'GROUP_USER_REF', value: 'gu_X' } }
        await assert.rejects(write(first))
        assert.equal(isUncertain({ status: 503 }), true)
        assert.equal(readPendingWrite(7, 'invite:5').key, calls[0].key)
        // The page reloaded and now knows revision 4, but the retry must replay the original request exactly.
        await write({ ...first, expectedGroupRevision: 4 })
        assert.equal(calls[1].key, calls[0].key)
        assert.deepEqual(calls[1].body, calls[0].body)
        assert.equal(store.size, 0)
      })
      await withAdapter((config) => reject(config, 409, 'REVISION_CONFLICT'), async (calls) => {
        await assert.rejects(keyedWrite({ userId: 7, scope: 'create', intent: 'a', body: { name: 'x' }, send: (b, k) => createGroup(b, k) }))
        assert.equal(calls.length, 1)
        assert.equal(store.size, 0, 'definite rejections do not keep a retry key')
      })
    })
  } finally { useAuthStore.getState().clearSession() }
})

test('legacy rounded invitation scopes stay blocked rather than targeting an adjacent group', async () => {
  useAuthStore.getState().setAccessToken('token')
  useAuthStore.getState().setAuthenticated({ id: 7 })
  try {
    await withLocalStorage(async (store) => {
      const name = 'money-manager:group-write:/api/v1:7:invite:9007199254740992'
      const raw = JSON.stringify({ key: 'legacy-key', intent: 'old', body: { expectedGroupRevision: 1 } })
      store.set(name, raw)
      const pending = readPendingWrite(7, 'invite:9007199254740993')
      assert.equal(pending.ambiguousIdentifier, true)
      assert.equal(pending.key, 'legacy-key')
      let sent = false
      await assert.rejects(keyedWrite({ userId: 7, scope: 'invite:9007199254740993', intent: 'new', body: {},
        send: () => { sent = true } }), /ambiguous group identifier/)
      assert.equal(sent, false)
      assert.equal(store.get(name), raw)
    })
  } finally { useAuthStore.getState().clearSession() }
})

test('role helpers mirror backend permissions for owner, admin, member and former member', () => {
  const g = group()
  const owner = member({ id: 1, role: 'OWNER' })
  const admin = member({ id: 2, role: 'ADMIN' })
  const admin2 = member({ id: 3, role: 'ADMIN' })
  const plain = member({ id: 4, role: 'MEMBER' })
  const former = member({ id: 5, role: 'MEMBER', status: 'LEFT', leftAt: t0 })
  assert.equal(permissions.changeRole(owner, admin, g), true)
  assert.equal(permissions.changeRole(owner, owner, g), false)
  assert.equal(permissions.changeRole(admin, plain, g), false)
  assert.equal(permissions.transfer(owner, plain, g), true)
  assert.equal(permissions.transfer(admin, plain, g), false)
  assert.equal(permissions.remove(owner, admin, g), true)
  assert.equal(permissions.remove(admin, plain, g), true)
  assert.equal(permissions.remove(admin, admin2, g), false)
  assert.equal(permissions.remove(admin, owner, g), false)
  assert.equal(permissions.remove(admin, admin, g), false)
  assert.equal(permissions.remove(plain, plain, g), false)
  assert.equal(permissions.remove(owner, former, g), false)
  assert.equal(permissions.leave(owner, g), false)
  assert.equal(permissions.leave(admin, g), true)
  assert.equal(permissions.leave(former, g), false)
  assert.equal(permissions.manage(plain, g), false)
  assert.equal(permissions.manage(admin, g), true)
  assert.equal(permissions.viewManagement(former), false)
  const archived = group({ status: 'ARCHIVED' })
  assert.equal(permissions.archive(owner, g), true)
  assert.equal(permissions.archive(admin, g), false)
  assert.equal(permissions.restore(owner, archived), true)
  assert.equal(permissions.restore(owner, g), false)
  assert.equal(permissions.manage(admin, archived), false)
  assert.equal(permissions.remove(owner, plain, archived), false)
  assert.equal(permissions.leave(admin, archived), false)
})

test('safe return paths allow only internal app routes', () => {
  assert.equal(safeReturnPath('/groups/join'), '/groups/join')
  assert.equal(safeReturnPath('/groups/5?tab=members#code=G-secret'), '/groups/5?tab=members')
  for (const bad of [undefined, null, '', 'groups', '//evil.example', '/\\evil.example', 'https://evil.example/x',
    'javascript:alert(1)', '/login', '/login/x', '/register', '/ok\nnext', `/${'a'.repeat(2048)}`, { pathname: '/x' }]) {
    assert.equal(safeReturnPath(bad), '/dashboard', String(bad))
  }
})

test('invite deep links are captured per tab with a TTL and never kept in the return path', () => {
  const store = memoryStorage()
  const now = 1_000_000
  assert.equal(parseInviteCode(` ${inviteCode} `), inviteCode)
  assert.equal(parseInviteCode(`https://app.example/groups/join#code=${inviteCode}`), inviteCode)
  assert.equal(parseInviteCode('https://app.example/groups/join?code=G-abc'), null)
  assert.equal(parseInviteCode('#code=G-short'), null)
  assert.equal(inviteLinkUrl(inviteCode, 'https://app.example'), `https://app.example/groups/join#code=${inviteCode}`)
  assert.equal(captureInvite({ pathname: '/dashboard', hash: `#code=${inviteCode}` }, store, now), false)
  assert.equal(captureInvite({ pathname: '/groups/join', hash: `#code=${inviteCode}` }, store, now), true)
  assert.equal(readStashedInvite(store, now + 1000), inviteCode)
  assert.equal(readStashedInvite(store, now + 60 * 60 * 1000), null, 'expired stash is discarded')
  assert.equal(store.data.size, 0)
  assert.equal(stashInvite('G-bad', store, now), false)
  store.setItem('money-manager:group-invite', '{bad json')
  assert.equal(readStashedInvite(store, now), null)
  stashInvite(inviteCode, store, now)
  clearStashedInvite(store)
  assert.equal(readStashedInvite(store, now), null)
})

test('error mapping, staleness, capability gating and route IDs', () => {
  assert.match(groupErrorMessage({ status: 409, errorCode: 'READMISSION_INVITE_REQUIRED' }), /invite you directly/)
  assert.match(groupErrorMessage({ status: 410, errorCode: 'INVITATION_EXPIRED' }), /expired/)
  assert.match(groupErrorMessage({ status: 409, errorCode: 'OWNER_TRANSFER_REQUIRED' }), /Transfer ownership/)
  assert.match(groupErrorMessage({ status: null }), /result is unknown/)
  assert.equal(groupErrorMessage({ status: 500 }), 'The request failed. Please try again.')
  assert.equal(isStale({ errorCode: 'REVISION_CONFLICT' }), true)
  assert.equal(isStale({ errorCode: 'VALIDATION_ERROR' }), false)
  assert.equal(isUncertain({ status: 409 }), false)
  assert.equal(capabilitiesSchema.parse({ financialContract: '2', personalExpenseOperations: true, personalDebtPayments: true, groupMembership: true }).groupMembership, true)
  assert.equal(membershipEnabled({ groupMembership: true }), true)
  assert.equal(membershipEnabled({ groupMembership: 'true' }), false)
  assert.equal(membershipEnabled(undefined), false)
  assert.equal(parseGroupId('42'), '42')
  for (const bad of ['0', '-1', '1e3', 'abc', '01', '9223372036854775808']) assert.equal(parseGroupId(bad), null)
  assert.deepEqual(groupKeys.list(7, 0).slice(0, 2), ['groups', '7'])
})

test('create form, lookup targets and activity text', () => {
  assert.equal(createGroupSchema.safeParse({ name: ' ', description: '', type: 'SHARED_EXPENSES' }).success, false)
  assert.equal(createGroupSchema.safeParse({ name: 'Trip', description: '', type: '' }).success, false)
  assert.equal(createGroupSchema.safeParse({ name: 'x'.repeat(101), description: '', type: 'SHARED_EXPENSES' }).success, false)
  assert.deepEqual(createGroupBody({ name: ' Trip ', description: '  ', type: 'BUSINESS_EXPENSES' }),
    { name: 'Trip', description: null, type: 'BUSINESS_EXPENSES' })
  assert.deepEqual(lookupTarget('USERNAME', ' @Bob_22 '), { kind: 'USERNAME', value: 'bob_22' })
  assert.deepEqual(lookupTarget('USER_CODE', 'u0123456789abcdefghjkmnpqrs'), { kind: 'USER_CODE', value: 'U0123456789ABCDEFGHJKMNPQRS' })
  assert.equal(lookupTarget('USERNAME', 'bo'), null)
  assert.equal(lookupTarget('USER_CODE', 'U123'), null)
  assert.equal(lookupTarget('GROUP_USER_REF', 'gu_x'), null)
  const person = (username) => ({ username, displayName: null })
  assert.equal(activityText({ type: 'MEMBER_REMOVED', actor: person('alice_1'), subject: person('bob_22') }), '@alice_1 removed @bob_22')
  assert.equal(activityText({ type: 'ROLE_CHANGED', actor: person('alice_1'), subject: person('bob_22'), previousRole: 'MEMBER', newRole: 'ADMIN' }),
    '@alice_1 changed @bob_22 from Member to Admin')
  assert.equal(activityText({ type: 'SOMETHING_NEW', actor: person('alice_1') }), 'Group activity')
})
