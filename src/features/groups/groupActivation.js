import { z } from 'zod'
import { activateGroupIdentity, getGroupIdentity, usernamePattern } from '../../api/group.api.js'
import { ApiError } from '../../api/errors.js'
import { useAuthStore } from '../../store/auth.store.js'

/** Mirrors the backend reserved list (Chunk 06); the server remains authoritative. */
export const reservedUsernames = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'security', 'moneymanager', 'money_manager', 'api',
  'null', 'undefined', 'me', 'owner', 'group', 'groups', 'user', 'users', 'anonymous', 'guest', 'staff', 'official',
  'everyone', 'settings',
])

export const groupIdentityKey = (userId) => ['groupIdentity', String(userId)]

export const groupIdentityOptions = (userId) => ({
  queryKey: groupIdentityKey(userId), queryFn: ({ signal }) => getGroupIdentity({ signal }), retry: 1,
})

/** Groups UI is shown only when the backend explicitly advertises `groupIdentity: true`. */
export const groupsEnabled = (capabilities) => capabilities?.groupIdentity === true

export const normalizeUsername = (value) => String(value ?? '').trim().toLowerCase()

export const activationFormSchema = z.object({
  username: z.string().trim()
    .min(3, 'Use at least 3 characters.')
    .max(30, 'Use at most 30 characters.')
    .regex(/^[A-Za-z]/, 'Start with a letter.')
    .regex(usernamePattern, 'Use only English letters, digits and underscores.')
    .refine((value) => !reservedUsernames.has(value.toLowerCase()), 'This username is reserved. Choose another.'),
})

/** Mobile keyboards must not autocapitalize/autocorrect the username, and Enter submits the form. */
export const usernameInputProps = {
  autoComplete: 'off', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, inputMode: 'text', enterKeyHint: 'go',
  maxLength: 30,
}

/** Rejections after which the same request can never succeed, so its saved key is discarded. */
const definitiveCodes = new Set([
  'USERNAME_INVALID', 'USERNAME_TAKEN', 'VALIDATION_ERROR', 'IDEMPOTENCY_PAYLOAD_MISMATCH', 'GROUP_IDENTITY_IMMUTABLE',
  'FEATURE_DISABLED',
])

export function isDefinitiveRejection(error) {
  return [400, 409, 422].includes(error?.status) && definitiveCodes.has(error?.errorCode)
}

/** Maps a server rejection to a field message (`username`) or a form-level message (`form`). */
export function activationErrorMessage(error) {
  switch (error?.errorCode) {
    case 'USERNAME_INVALID':
    case 'VALIDATION_ERROR': {
      const detail = error.errors?.username
      return { username: typeof detail === 'string' && detail ? detail : 'This username is not allowed. Check the requirements and try again.' }
    }
    case 'USERNAME_TAKEN':
      return { username: 'That username was just taken by someone else. Choose a different one.' }
    case 'GROUP_IDENTITY_IMMUTABLE':
      return { form: 'Groups is already active on your account with a different username. Your saved identity is shown.' }
    case 'IDEMPOTENCY_PAYLOAD_MISMATCH':
      return { form: 'An earlier activation request did not match this one. Please submit again.' }
    case 'GROUP_IDENTITY_RATE_LIMITED':
      return { form: 'Too many activation attempts. Wait a minute, then retry. The retry is safe.' }
    case 'GROUP_IDENTITY_UNAVAILABLE':
      return { form: 'Groups could not be activated right now. Nothing was changed. Retry to continue safely.' }
    case 'FEATURE_DISABLED':
      return { form: 'Groups is not available right now.' }
    default:
      return {
        form: error?.status
          ? (error.message || 'Activation failed. Please retry.')
          : 'The result of your activation is unknown. Retry to continue safely; it will not create a second identity.',
      }
  }
}

function storageKey(userId) {
  const api = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'
  return `money-manager:group-activation:${api}:${userId}`
}

const pendingSchema = z.strictObject({
  key: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),
  username: z.string().regex(/^[a-z][a-z0-9_]{2,29}$/),
})

function storage() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

/** Returns the unresolved activation `{key, username}` for this user, or null. Corrupt records are dropped. */
export function readPendingActivation(userId) {
  const store = storage()
  if (!store) return null
  const raw = store.getItem(storageKey(userId))
  if (raw === null) return null
  try {
    const parsed = pendingSchema.safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data
  } catch { /* corrupt JSON is dropped below */ }
  store.removeItem(storageKey(userId))
  return null
}

export function clearPendingActivation(userId) {
  storage()?.removeItem(storageKey(userId))
}

function newKey() {
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID()
  if (cryptoApi?.getRandomValues) {
    return Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  return null
}

function withLock(name, action) {
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(name, action) : action()
}

/**
 * Activates Groups for `userId`. A retry of the same normalized username (after a timeout, reload or in another tab)
 * reuses the saved Idempotency-Key; a different username gets a fresh key. The saved key is removed on success or on a
 * definitive rejection and kept for uncertain outcomes (network, 429, 503, 5xx).
 */
export async function activateWithRecovery(userId, rawUsername) {
  const username = normalizeUsername(rawUsername)
  const version = useAuthStore.getState().sessionVersion
  const name = storageKey(userId)
  return withLock(name, async () => {
    const auth = useAuthStore.getState()
    if (!auth.isAuthenticated || String(auth.user?.id) !== String(userId) || auth.sessionVersion !== version) {
      throw new ApiError('Your session changed. Sign in again before activating Groups.')
    }
    const pending = readPendingActivation(userId)
    const key = pending?.username === username ? pending.key : newKey()
    const store = storage()
    if (key && store) store.setItem(name, JSON.stringify({ key, username }))
    try {
      const identity = await activateGroupIdentity(username, key)
      store?.removeItem(name)
      return identity
    } catch (error) {
      if (isDefinitiveRejection(error)) store?.removeItem(name)
      throw error
    }
  })
}

/** Copies text with the async Clipboard API, falling back to a hidden textarea and `execCommand('copy')`. */
export async function copyText(text, env = globalThis) {
  try {
    if (env.navigator?.clipboard?.writeText) {
      await env.navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall back below */ }
  const doc = env.document
  if (!doc?.createElement || !doc.body) return false
  const area = doc.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  doc.body.appendChild(area)
  try {
    area.select()
    return doc.execCommand?.('copy') === true
  } catch {
    return false
  } finally {
    doc.body.removeChild(area)
  }
}
