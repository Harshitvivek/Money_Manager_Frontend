const fallback = '/dashboard'
const blockedPrefixes = ['/login', '/register']

/**
 * Returns an in-app path (pathname + search) safe to navigate to after sign-in, or `/dashboard`.
 * Rejects absolute, protocol-relative, backslash and control-character URLs, auth pages and fragments.
 */
export function safeReturnPath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback
  let url
  try {
    url = new URL(value, 'https://app.invalid')
  } catch {
    return fallback
  }
  if (url.origin !== 'https://app.invalid') return fallback
  const path = url.pathname
  if (blockedPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return fallback
  return `${path}${url.search}`
}
