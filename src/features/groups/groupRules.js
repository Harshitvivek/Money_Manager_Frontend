import { z } from 'zod'
import { ApiError } from '../../api/errors.js'
import {
  getGroup, listActivity, listGroupInvitations, listGroups, listGroupOverview, listInbox, listInviteLinks, listMembers,
} from '../../api/groupMembership.api.js'
import { useAuthStore } from '../../store/auth.store.js'
import { positiveLongId } from '../../utils/longId.js'

export const pageSize = 20

export const groupKeys = {
  all: (userId) => ['groups', String(userId)],
  list: (userId, page) => ['groups', String(userId), 'list', page],
  inbox: (userId, page) => ['groups', String(userId), 'inbox', page],
  group: (userId, groupId) => ['groups', String(userId), 'group', String(groupId)],
}

const sub = (userId, groupId, name, ...rest) => [...groupKeys.group(userId, groupId), name, ...rest]

export const groupQueries = {
  list: (userId, page) => ({ queryKey: groupKeys.list(userId, page), queryFn: ({ signal }) => listGroups({ page, size: pageSize, signal }) }),
  overview: (userId, page) => ({ queryKey: [...groupKeys.all(userId), 'overview', page], queryFn: ({ signal }) => listGroupOverview({ page, size: pageSize, signal }) }),
  inbox: (userId, page) => ({ queryKey: groupKeys.inbox(userId, page), queryFn: ({ signal }) => listInbox({ page, size: pageSize, signal }) }),
  detail: (userId, groupId) => ({
    queryKey: [...groupKeys.group(userId, groupId), 'detail'], queryFn: ({ signal }) => getGroup(groupId, { signal }),
    retry: (count, error) => !(error?.status >= 400 && error?.status < 500) && count < 2,
  }),
  members: (userId, groupId, status, page, search = '') => ({
    queryKey: sub(userId, groupId, 'members', status, page, search),
    queryFn: ({ signal }) => listMembers(groupId, { status, search, page, size: pageSize, signal }),
  }),
  invitations: (userId, groupId, page) => ({
    queryKey: sub(userId, groupId, 'invitations', page),
    queryFn: ({ signal }) => listGroupInvitations(groupId, { page, size: pageSize, signal }),
  }),
  links: (userId, groupId, page) => ({
    queryKey: sub(userId, groupId, 'links', page),
    queryFn: ({ signal }) => listInviteLinks(groupId, { page, size: pageSize, signal }),
  }),
  activity: (userId, groupId, page) => ({
    queryKey: sub(userId, groupId, 'activity', page),
    queryFn: ({ signal }) => listActivity(groupId, { page, size: pageSize, signal }),
  }),
}

/** Lifecycle writes are shown only when the backend advertises them; reads work either way. */
export const membershipEnabled = (capabilities) => capabilities?.groupMembership === true

/** Parses a route `:groupId`; anything other than a positive integer is treated as not found without a request. */
export function parseGroupId(value) {
  return typeof value === 'string' ? positiveLongId(value) : null
}

export const groupTypeInfo = {
  SHARED_EXPENSES: {
    label: 'Shared expenses',
    description: 'Friends, flatmates or trips. Members split costs between themselves and settle up with each other.',
  },
  BUSINESS_EXPENSES: {
    label: 'Business expenses',
    description: 'A business or team. Members record what they spend for the business, and the business owes them '
      + 'reimbursement — members do not owe each other.',
  },
}

export const roleLabels = { OWNER: 'Owner', ADMIN: 'Admin', MEMBER: 'Member' }
export const membershipStatusLabels = { ACTIVE: 'Active', LEFT: 'Left', REMOVED: 'Removed' }

const isActive = (member) => member?.status === 'ACTIVE'

// Client-side checks only hide controls; the backend enforces every rule and its answer is final.
export const permissions = {
  manage: (me, group) => isActive(me) && group?.status === 'ACTIVE' && (me.role === 'OWNER' || me.role === 'ADMIN'),
  viewManagement: (me) => isActive(me) && (me.role === 'OWNER' || me.role === 'ADMIN'),
  changeRole: (me, target, group) => group?.status === 'ACTIVE' && isActive(me) && me.role === 'OWNER'
    && isActive(target) && target.id !== me.id && target.role !== 'OWNER',
  transfer: (me, target, group) => permissions.changeRole(me, target, group),
  remove: (me, target, group) => group?.status === 'ACTIVE' && isActive(me) && isActive(target) && target.id !== me.id
    && target.role !== 'OWNER' && (me.role === 'OWNER' || (me.role === 'ADMIN' && target.role === 'MEMBER')),
  leave: (me, group) => group?.status === 'ACTIVE' && isActive(me) && me.role !== 'OWNER',
  archive: (me, group) => isActive(me) && me.role === 'OWNER' && group?.status === 'ACTIVE',
  restore: (me, group) => isActive(me) && me.role === 'OWNER' && group?.status === 'ARCHIVED',
}

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Enter a group name.').max(100, 'Use at most 100 characters.'),
  description: z.string().trim().max(500, 'Use at most 500 characters.'),
  type: z.enum(['SHARED_EXPENSES', 'BUSINESS_EXPENSES'], { error: 'Choose a group type.' }),
})

/** The request body sent for validated form values (blank description becomes null). */
export const createGroupBody = (values) => ({
  name: values.name.trim(), description: values.description.trim() || null, type: values.type,
})

const userCodeInput = /^U[0-9A-HJKMNP-TV-Z]{26}$/

/** Exact target for a lookup. User codes are uppercase; usernames are case-insensitive. */
export function lookupTarget(kind, rawValue) {
  const value = String(rawValue ?? '').trim()
  if (kind === 'USER_CODE') {
    const upper = value.toUpperCase()
    return userCodeInput.test(upper) ? { kind, value: upper } : null
  }
  if (kind === 'USERNAME') {
    const name = value.replace(/^@/, '').toLowerCase()
    return /^[a-z][a-z0-9_]{2,29}$/.test(name) ? { kind, value: name } : null
  }
  return null
}

const who = (person) => person ? `@${person.username}` : 'A member'

/** One-line, non-financial description of an audit event. Unknown types fall back to a neutral label. */
export function activityText(event) {
  const actor = who(event.actor)
  const subject = who(event.subject)
  switch (event.type) {
    case 'GROUP_CREATED': return `${actor} created the group`
    case 'GROUP_UPDATED': return `${actor} updated the group details`
    case 'GROUP_ARCHIVED': return `${actor} archived the group`
    case 'GROUP_RESTORED': return `${actor} restored the group`
    case 'MEMBER_JOINED': return `${subject} joined`
    case 'MEMBER_REJOINED': return `${subject} rejoined`
    case 'MEMBER_LEFT': return `${subject} left the group`
    case 'MEMBER_REMOVED': return `${actor} removed ${subject}`
    case 'ROLE_CHANGED': return `${actor} changed ${subject} from ${roleLabels[event.previousRole] ?? 'member'} to ${roleLabels[event.newRole] ?? 'member'}`
    case 'OWNERSHIP_TRANSFERRED': return `${actor} transferred ownership to ${subject}`
    case 'INVITATION_CREATED': return `${actor} invited ${subject}`
    case 'INVITATION_ACCEPTED': return `${subject} accepted an invitation`
    case 'INVITATION_DECLINED': return `${subject} declined an invitation`
    case 'INVITATION_REVOKED': return `${actor} revoked the invitation for ${subject}`
    case 'INVITATION_EXPIRED': return `The invitation for ${subject} expired`
    case 'LINK_CREATED': return `${actor} created an invite link`
    case 'LINK_REVOKED': return `${actor} revoked an invite link`
    case 'CATEGORY_CREATED': return `${actor} added a group category`
    case 'CATEGORY_UPDATED': return `${actor} updated a group category`
    default: return 'Group activity'
  }
}

const messages = {
  FEATURE_DISABLED: 'Group changes are not available right now.',
  GROUP_IDENTITY_REQUIRED: 'Activate Groups on your account first.',
  GROUP_NOT_FOUND: 'This group does not exist or you are not a member.',
  GROUP_PERMISSION_DENIED: 'You do not have permission to do that in this group.',
  GROUP_ARCHIVED: 'This group is archived. The owner must restore it before anything can change.',
  GROUP_NOT_ARCHIVED: 'This group is not archived.',
  GROUP_MEMBER_NOT_FOUND: 'That member was not found in this group.',
  GROUP_INVITATION_NOT_FOUND: 'This invitation or invite code is not valid. Check it, or ask for a new one.',
  GROUP_USER_NOT_FOUND: 'No Groups user matches exactly. Check the username or user code.',
  GROUP_IDENTITY_RATE_LIMITED: 'Too many attempts. Wait a minute, then try again.',
  MEMBER_INACTIVE: 'That membership is no longer active.',
  MEMBER_ALREADY_ACTIVE: 'This person is already an active member.',
  INVITATION_ALREADY_PENDING: 'This person already has a pending invitation to this group.',
  INVITATION_ALREADY_USED: 'This invitation has already been answered.',
  INVITATION_EXPIRED: 'This invitation has expired. Ask the group owner or an admin for a new one.',
  INVITATION_REVOKED: 'This invitation was revoked. Ask the group owner or an admin for a new one.',
  INVITE_LINK_SECRET_UNAVAILABLE: 'That invite link was already created and its code cannot be shown again. Revoke it and create a new one.',
  READMISSION_INVITE_REQUIRED: 'You were removed from this group, so a general invite code cannot readmit you. Ask the owner or an admin to invite you directly.',
  OWNER_TRANSFER_REQUIRED: 'Transfer ownership to another active member before leaving.',
  REVISION_CONFLICT: 'This group changed since you opened it. The latest details have been loaded; review them and try again.',
  GROUP_WRITE_CONFLICT: 'This group is busy with another change. The latest details have been loaded; try again.',
  INVALID_GROUP_TYPE: 'Choose Shared expenses or Business expenses.',
  INVALID_CURRENCY: 'Groups use INR in this release.',
  IDEMPOTENCY_PAYLOAD_MISMATCH: 'An earlier attempt did not match this one. Please submit again.',
  INVALID_AMOUNT: 'Enter an amount from 0.01 with at most two decimal places.',
  INVALID_SPLIT: 'The split is not valid. Check the selected members and their shares.',
  INVALID_PERCENTAGE: 'Percentages must be 0 to 100 with at most 4 decimal places and add up to exactly 100.',
  INVALID_DATE_RANGE: 'The start date must be on or before the end date.',
  CATEGORY_INACTIVE: 'That group category is no longer active. Choose another one.',
  GROUP_CATEGORY_NOT_FOUND: 'That group category was not found in this group.',
  GROUP_CATEGORY_NAME_TAKEN: 'This group already has a category with that name.',
  GROUP_EXPENSE_NOT_FOUND: 'This expense does not exist in this group or is not visible to you.',
  GROUP_EXPENSE_REVERSED: 'This expense has already been reversed. Its history is kept, but it cannot be changed again.',
  PROJECTION_STALE: 'The source or your private projection changed. Reload the latest details and review the preview again.',
  PROJECTION_SOURCE_REQUIRED: 'A related group source must be reconciled first, or a required private PERSON account must be selected.',
  PROJECTION_ALREADY_APPLIED: 'This private projection has already been recorded. Refresh the reconciliation backlog.',
  LINKED_PROJECTION_REQUIRED: 'Use the group source to change this linked private projection.',
  INVALID_PERSONAL_COMPONENT: 'The private account or category selection is not valid. Review your own active accounts and categories.',
  ACCOUNT_ARCHIVED: 'That private account is archived. Choose another active account or leave the source group-only.',
  ACCOUNT_NOT_FOUND: 'That private account is not available to you. Choose one of your own accounts.',
  INSUFFICIENT_BALANCE: 'That money account does not have enough available balance. Choose another account or leave the source group-only.',
  INVALID_CATEGORY: 'Choose an active expense category that you own.',
  CATEGORY_TYPE_MISMATCH: 'Choose an active expense category that you own.',
  BUSINESS_REPRESENTATIVE_REQUIRED: 'The business still owes members, and each of them needs another active owner or admin who can act for the business. Appoint another admin before archiving.',
}

const unreachable = 'Unable to reach the service. Please try again.'

/** Maps a backend error to a user message. Unknown outcomes are flagged as uncertain rather than failed. */
export function groupErrorMessage(error) {
  if (error?.errorCode && messages[error.errorCode]) return messages[error.errorCode]
  if (error?.status === 400) return error.message || 'Check the details and try again.'
  if (error?.status) return 'The request failed. Please try again.'
  // Local validation errors carry their own message; a lost connection leaves the outcome unknown.
  if (error instanceof ApiError && error.message && error.message !== unreachable) return error.message
  return 'The result is unknown because the service could not be reached. Refresh to check before trying again.'
}

/** Conflicts mean our copy of the group is stale; reload it before letting the user retry. */
export const isStale = (error) => ['REVISION_CONFLICT', 'GROUP_WRITE_CONFLICT', 'GROUP_ARCHIVED', 'MEMBER_INACTIVE',
  'GROUP_PERMISSION_DENIED', 'GROUP_MEMBER_NOT_FOUND'].includes(error?.errorCode)

/** True when the request may or may not have been applied (network failure, timeout, 5xx or 429). */
export const isUncertain = (error) => !error?.status || error.status >= 500 || error.status === 408 || error.status === 429

const pendingSchema = z.strictObject({
  key: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/), intent: z.string().max(400), body: z.record(z.string(), z.unknown()),
})

function storageKey(userId, scope) {
  const api = import.meta.env?.VITE_API_BASE_URL || '/api/v1'
  return `money-manager:group-write:${api}:${userId}:${scope}`
}

function local() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

export function readPendingWrite(userId, scope) {
  const store = local()
  const name = storageKey(userId, scope)
  const groupId = scope.startsWith('invite:') ? positiveLongId(scope.slice(7)) : null
  if (groupId && BigInt(groupId) > BigInt(Number.MAX_SAFE_INTEGER)) {
    const oldName = storageKey(userId, `invite:${String(Number(groupId))}`)
    const oldRaw = store?.getItem(oldName)
    if (oldRaw != null) {
      try {
        const old = pendingSchema.safeParse(JSON.parse(oldRaw))
        if (old.success && !old.data.key.startsWith('longid.')) return { ambiguousIdentifier: true, key: old.data.key }
      } catch { /* normal invalid-record handling applies to the current scope */ }
    }
  }
  const raw = store?.getItem(name)
  if (raw == null) return null
  try {
    const parsed = pendingSchema.safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data
  } catch { /* corrupt records are dropped below */ }
  store.removeItem(name)
  return null
}

function newKey() {
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID()
  if (cryptoApi?.getRandomValues) {
    return Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  throw new ApiError('This browser cannot create a secure request key.')
}

export function newRequestId() {
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID()
  const bytes = cryptoApi?.getRandomValues?.(new Uint8Array(16))
  if (!bytes) throw new ApiError('This browser cannot create a secure request ID.')
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * Runs a keyed write (`send(body, key)`). A retry of the same `intent` — after a timeout, reload or in another tab —
 * reuses the saved key *and* the saved body, so the backend replays the original result instead of writing twice.
 * The record is removed on success or on a definite rejection, and kept while the outcome is uncertain.
 */
export async function keyedWrite({ userId, scope, intent, body, send }) {
  const version = useAuthStore.getState().sessionVersion
  const name = storageKey(userId, scope)
  const run = async () => {
    const auth = useAuthStore.getState()
    if (!auth.isAuthenticated || String(auth.user?.id) !== String(userId) || auth.sessionVersion !== version) {
      throw new ApiError('Your session changed. Sign in again and retry.')
    }
    const pending = readPendingWrite(userId, scope)
    if (pending?.ambiguousIdentifier) {
      throw new ApiError('An older invitation has an ambiguous group identifier. Contact support with its request key before sending another invitation.')
    }
    const record = pending?.intent === intent ? pending : { key: scope.startsWith('invite:') ? `longid.${newKey()}` : newKey(), intent, body }
    const store = local()
    store?.setItem(name, JSON.stringify(record))
    try {
      const result = await send(record.body, record.key)
      store?.removeItem(name)
      return result
    } catch (error) {
      if (!isUncertain(error)) store?.removeItem(name)
      throw error
    }
  }
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(name, run) : run()
}
