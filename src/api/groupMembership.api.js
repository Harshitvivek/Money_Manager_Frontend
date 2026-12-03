import { z } from 'zod'
import { LosslessNumber, stringify } from 'lossless-json'
import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'
import { userCodePattern } from './group.api.js'
import { inviteCodePattern } from '../features/groups/inviteCode.js'
import { parseFinancialResponse } from './financialResponse.js'
import { positiveLongId, positiveLongIdSchema } from '../utils/longId.js'

export { inviteCodePattern }

const id = positiveLongIdSchema
const revision = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe())
const instant = z.iso.datetime({ offset: true })
const username = z.string().regex(/^[a-z][a-z0-9_]{2,29}$/)
const idempotencyKeyPattern = /^[A-Za-z0-9._:-]{1,128}$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const groupTypes = ['SHARED_EXPENSES', 'BUSINESS_EXPENSES']
const groupType = z.enum(groupTypes)
const role = z.enum(['OWNER', 'ADMIN', 'MEMBER'])
const membershipStatus = z.enum(['ACTIVE', 'LEFT', 'REMOVED'])

// Strict objects: a response carrying anything undocumented (for example a user ID or mobile number) is rejected.
const personRef = z.strictObject({ username, displayName: z.string().nullable() })

export const membershipSchema = z.strictObject({
  id, username, displayName: z.string().nullable(), role, status: membershipStatus,
  exitReason: z.enum(['VOLUNTARY', 'ADMIN_DEACTIVATED']).nullable(), revision,
  firstJoinedAt: instant, joinedAt: instant, leftAt: instant.nullable(),
})

export const groupSchema = z.strictObject({
  id, name: z.string(), description: z.string().nullable(), type: groupType, currency: z.literal('INR'),
  status: z.enum(['ACTIVE', 'ARCHIVED']), revision, myMembership: membershipSchema,
  createdAt: instant, updatedAt: instant, archivedAt: instant.nullable(),
})

export const invitationSchema = z.strictObject({
  id, groupId: id, groupName: z.string(), groupType, inviter: personRef, target: personRef,
  status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED']), revision,
  createdAt: instant, expiresAt: instant, respondedAt: instant.nullable(),
})

export const inviteLinkSchema = z.strictObject({
  id, groupId: id, creatorMembershipId: id, clientRequestId: z.string().regex(uuidPattern),
  status: z.enum(['ACTIVE', 'REVOKED', 'EXPIRED']), revision, createdAt: instant, expiresAt: instant,
  revokedAt: instant.nullable(),
})

export const activitySchema = z.strictObject({
  id, type: z.string().regex(/^[A-Z_]{3,30}$/), actor: personRef, subjectMembershipId: id.nullable(),
  subject: personRef.nullable(), invitationId: id.nullable(), inviteLinkId: id.nullable(), categoryId: id.nullable(),
  previousRole: role.nullable(), newRole: role.nullable(), previousStatus: z.string().nullable(),
  newStatus: z.string().nullable(), groupRevision: revision, createdAt: instant,
})

const lookupSchema = z.strictObject({
  username, userCode: z.string().regex(userCodePattern), groupUserRef: z.string().regex(/^gu_[0-9A-HJKMNP-TV-Z]{26}$/),
  displayName: z.string().nullable(),
})

const pageOf = (item) => z.strictObject({
  items: z.array(item), page: revision, size: revision.pipe(z.number().positive()),
  totalElements: revision, totalPages: revision,
})
const overviewItemSchema = z.strictObject({
  group: groupSchema, netOutstanding: z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/),
  latestActivity: z.strictObject({
    kind: z.enum(['CREATED', 'CORRECTED', 'REVERSED', 'SETTLEMENT']),
    status: z.string(), description: z.string().nullable(), createdAt: instant,
  }).nullable(),
})

const membershipChangeSchema = z.strictObject({ group: groupSchema, membership: membershipSchema })
const joinSchema = z.strictObject({ group: groupSchema, joined: z.boolean() })
const invitationChangeSchema = z.strictObject({ invitation: invitationSchema, groupRevision: revision })
const linkChangeSchema = z.strictObject({ link: inviteLinkSchema, groupRevision: revision })
const createdLinkSchema = z.strictObject({ link: inviteLinkSchema, code: z.string().regex(inviteCodePattern), groupRevision: revision })
const previewSchema = z.strictObject({
  groupName: z.string(), groupType, expiresAt: instant, myMembershipStatus: membershipStatus.nullable(),
})

function parse(schema, response) {
  const parsed = schema.safeParse(responseData(response))
  if (!parsed.success) throw new ApiError('The service returned an invalid Groups response.', { status: response.status })
  return parsed.data
}

function pageParams(page, size) {
  const params = { page, size }
  if (!Number.isInteger(page) || page < 0 || !Number.isInteger(size) || size < 1 || size > 100) {
    throw new ApiError('Invalid page request.')
  }
  return params
}

function pathId(value) {
  const text = positiveLongId(value)
  if (text === null) throw new ApiError('Invalid identifier.')
  return text
}

function keyHeader(key) {
  if (typeof key !== 'string' || !idempotencyKeyPattern.test(key)) throw new ApiError('Invalid idempotency key.')
  return { 'Idempotency-Key': key }
}

const get = async (schema, url, params, signal) => parse(schema, await apiClient.get(url, { params, signal, transformResponse: [parseFinancialResponse] }))
const post = async (schema, url, body, config) => parse(schema, await apiClient.post(url, body, { ...config, transformResponse: [parseFinancialResponse] }))

export const listGroups = async ({ page = 0, size = 20, signal } = {}) =>
  get(pageOf(groupSchema), '/groups', pageParams(page, size), signal)

export const listGroupOverview = async ({ page = 0, size = 20, signal } = {}) =>
  get(pageOf(overviewItemSchema), '/groups/overview', pageParams(page, size), signal)

export const getGroup = async (groupId, { signal } = {}) => get(groupSchema, `/groups/${pathId(groupId)}`, undefined, signal)

/** Body is exactly `{name, description, type, currency: 'INR'}`; the same key must be reused for a retry of the same body. */
export const createGroup = async ({ name, description, type }, key) =>
  post(groupSchema, '/groups', { name, description, type, currency: 'INR' }, { headers: keyHeader(key) })

export const archiveGroup = async (groupId, expectedRevision) =>
  post(groupSchema, `/groups/${pathId(groupId)}/archive`, { expectedRevision })

export const restoreGroup = async (groupId, expectedRevision) =>
  post(groupSchema, `/groups/${pathId(groupId)}/restore`, { expectedRevision })

export const listMembers = async (groupId, { status = 'ACTIVE', search, page = 0, size = 20, signal } = {}) =>
  get(pageOf(membershipSchema), `/groups/${pathId(groupId)}/members`,
    { ...(status != null && { status }), ...(search && { search }), ...pageParams(page, size) }, signal)

export const changeMemberRole = async (groupId, membershipId, { expectedGroupRevision, expectedMemberRevision, role: newRole }) =>
  post(membershipChangeSchema, `/groups/${pathId(groupId)}/members/${pathId(membershipId)}/role`,
    { expectedGroupRevision, expectedMemberRevision, role: newRole })

export const removeMember = async (groupId, membershipId, { expectedGroupRevision, expectedMemberRevision }) =>
  post(membershipChangeSchema, `/groups/${pathId(groupId)}/members/${pathId(membershipId)}/remove`,
    { expectedGroupRevision, expectedMemberRevision })

/** `expectedMemberRevision` is the new owner's membership revision. */
export const transferOwnership = async (groupId, { expectedGroupRevision, expectedMemberRevision, newOwnerMembershipId }) =>
  post(membershipChangeSchema, `/groups/${pathId(groupId)}/transfer-owner`,
    stringify({ expectedGroupRevision, expectedMemberRevision, newOwnerMembershipId: new LosslessNumber(pathId(newOwnerMembershipId)) }))

export const leaveGroup = async (groupId, { expectedGroupRevision, expectedMemberRevision }) =>
  post(membershipChangeSchema, `/groups/${pathId(groupId)}/leave`, { expectedGroupRevision, expectedMemberRevision })

export const listActivity = async (groupId, { page = 0, size = 20, signal } = {}) =>
  get(pageOf(activitySchema), `/groups/${pathId(groupId)}/activity`, pageParams(page, size), signal)

export const listGroupInvitations = async (groupId, { page = 0, size = 20, signal } = {}) =>
  get(pageOf(invitationSchema), `/groups/${pathId(groupId)}/invitations`, pageParams(page, size), signal)

/** Exact lookup; counts toward the backend lookup rate limit. */
export const lookupGroupUser = async (kind, value) => post(lookupSchema, '/group-users/lookup', { kind, value })

export const inviteMember = async (groupId, { expectedGroupRevision, target }, key) =>
  post(invitationChangeSchema, `/groups/${pathId(groupId)}/invitations`,
    { expectedGroupRevision, target: { kind: target.kind, value: target.value } }, { headers: keyHeader(key) })

export const revokeInvitation = async (groupId, invitationId, { expectedGroupRevision, expectedRevision }) =>
  post(invitationChangeSchema, `/groups/${pathId(groupId)}/invitations/${pathId(invitationId)}/revoke`,
    { expectedGroupRevision, expectedRevision })

export const listInbox = async ({ page = 0, size = 20, signal } = {}) =>
  get(pageOf(invitationSchema), '/group-invitations', pageParams(page, size), signal)

export const acceptInvitation = async (invitationId, expectedRevision) =>
  post(joinSchema, `/group-invitations/${pathId(invitationId)}/accept`, { expectedRevision })

export const declineInvitation = async (invitationId, expectedRevision) =>
  post(invitationSchema, `/group-invitations/${pathId(invitationId)}/decline`, { expectedRevision })

export const listInviteLinks = async (groupId, { page = 0, size = 20, signal } = {}) =>
  get(pageOf(inviteLinkSchema), `/groups/${pathId(groupId)}/invite-links`, pageParams(page, size), signal)

function requestId(value) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) throw new ApiError('Invalid request ID.')
  return value
}

/** The returned `code` is the only copy anywhere; callers must keep it in component state only. */
export const createInviteLink = async (groupId, { expectedGroupRevision, clientRequestId }) =>
  post(createdLinkSchema, `/groups/${pathId(groupId)}/invite-links`,
    { expectedGroupRevision, clientRequestId: requestId(clientRequestId) })

export const rotateInviteLink = async (groupId, linkId, { expectedGroupRevision, expectedRevision, clientRequestId }) =>
  post(createdLinkSchema, `/groups/${pathId(groupId)}/invite-links/${pathId(linkId)}/rotate`,
    { expectedGroupRevision, expectedRevision, clientRequestId: requestId(clientRequestId) })

export const revokeInviteLink = async (groupId, linkId, { expectedGroupRevision, expectedRevision }) =>
  post(linkChangeSchema, `/groups/${pathId(groupId)}/invite-links/${pathId(linkId)}/revoke`,
    { expectedGroupRevision, expectedRevision })

function code(value) {
  if (typeof value !== 'string' || !inviteCodePattern.test(value)) throw new ApiError('Invalid invite code.')
  return value
}

/** Codes travel only in request bodies, never in API URLs. */
export const previewInviteLink = async (value) => post(previewSchema, '/group-invite-links/preview', { code: code(value) })

export const acceptInviteLink = async (value) => post(joinSchema, '/group-invite-links/accept', { code: code(value) })
