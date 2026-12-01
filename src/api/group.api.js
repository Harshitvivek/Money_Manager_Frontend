import { z } from 'zod'
import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'

export const usernamePattern = /^[A-Za-z][A-Za-z0-9_]{2,29}$/
export const userCodePattern = /^U[0-9A-HJKMNP-TV-Z]{26}$/
const groupUserRefPattern = /^gu_[0-9A-HJKMNP-TV-Z]{26}$/
const idempotencyKeyPattern = /^[A-Za-z0-9._:-]{1,128}$/

/** Exactly the documented `GroupIdentity` shape; any extra field (for example a phone number) is rejected. */
export const groupIdentitySchema = z.union([
  z.strictObject({
    activated: z.literal(true),
    username: z.string().regex(/^[a-z][a-z0-9_]{2,29}$/),
    userCode: z.string().regex(userCodePattern),
    groupUserRef: z.string().regex(groupUserRefPattern),
    displayName: z.string().nullable(),
    activatedAt: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({
    activated: z.literal(false), username: z.null(), userCode: z.null(), groupUserRef: z.null(),
    displayName: z.null(), activatedAt: z.null(),
  }),
])

function identity(response) {
  const parsed = groupIdentitySchema.safeParse(responseData(response))
  if (!parsed.success) throw new ApiError('The service returned an invalid Groups identity.', { status: response.status })
  return parsed.data
}

export async function getGroupIdentity({ signal } = {}) {
  return identity(await apiClient.get('/users/me/group-identity', { signal }))
}

/** Sends exactly `{username}`; the key, when present, must be reused for every retry of the same normalized name. */
export async function activateGroupIdentity(username, key) {
  const headers = {}
  if (key != null) {
    if (!idempotencyKeyPattern.test(key)) throw new ApiError('Invalid idempotency key.')
    headers['Idempotency-Key'] = key
  }
  return identity(await apiClient.post('/users/me/group-identity', { username }, { headers, timeout: 20000 }))
}
