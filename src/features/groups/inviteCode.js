/**
 * Group invite codes are bearer secrets. They live only in the URL fragment (never sent to servers or Referer headers),
 * in request bodies, and briefly in this tab's sessionStorage while the user signs in or activates Groups.
 * Kept dependency-free because RequireAuth imports it into the entry bundle.
 */
export const inviteCodePattern = /^G-[A-Za-z0-9_-]{43}$/
export const joinPath = '/groups/join'
const stashKey = 'money-manager:group-invite'
const stashTtlMs = 60 * 60 * 1000

/** Accepts a bare code or a full/relative invite link with `#code=`. Returns the code or null. */
export function parseInviteCode(input) {
  const text = String(input ?? '').trim()
  if (inviteCodePattern.test(text)) return text
  if (text.length > 512) return null
  const hashIndex = text.indexOf('#')
  if (hashIndex < 0) return null
  const value = new URLSearchParams(text.slice(hashIndex + 1)).get('code')
  return value && inviteCodePattern.test(value) ? value : null
}

export function inviteLinkUrl(code, origin = globalThis.location?.origin ?? '') {
  return `${origin}${joinPath}#code=${encodeURIComponent(code)}`
}

function session(storage) {
  if (storage !== undefined) return storage
  try { return globalThis.sessionStorage ?? null } catch { return null }
}

/** Saves the code from an invite deep link (`/groups/join#code=…`). Returns true when a code was captured. */
export function captureInvite(location, storage, now = Date.now()) {
  if (location?.pathname !== joinPath || !location.hash) return false
  return stashInvite(parseInviteCode(location.hash), storage, now)
}

export function stashInvite(code, storage, now = Date.now()) {
  const store = session(storage)
  if (!code || !inviteCodePattern.test(code) || !store) return false
  try { store.setItem(stashKey, JSON.stringify({ code, savedAt: now })) } catch { return false }
  return true
}

export function readStashedInvite(storage, now = Date.now()) {
  const store = session(storage)
  if (!store) return null
  let raw
  try { raw = store.getItem(stashKey) } catch { return null }
  if (raw == null) return null
  try {
    const value = JSON.parse(raw)
    if (value && inviteCodePattern.test(value.code) && Number.isFinite(value.savedAt)
      && value.savedAt <= now && now - value.savedAt < stashTtlMs) return value.code
  } catch { /* corrupt entries are removed below */ }
  clearStashedInvite(store)
  return null
}

export function clearStashedInvite(storage) {
  try { session(storage)?.removeItem(stashKey) } catch { /* storage unavailable */ }
}
