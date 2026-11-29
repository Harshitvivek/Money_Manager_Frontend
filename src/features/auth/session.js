import { queryClient } from '../../app/queryClient.js'
import { configureSessionInterceptors } from '../../api/client.js'
import { getCsrfToken } from '../../api/csrf.js'
import { loginRequest, logoutAllRequest, logoutRequest, refreshRequest } from '../../api/auth.api.js'
import { ApiError, normalizeApiError } from '../../api/errors.js'
import { getCurrentUser } from '../../api/user.api.js'
import { useAuthStore } from '../../store/auth.store.js'

let refreshInFlight = null
let initializationInFlight = null
let loginInFlight = null

function withCookieLock(action) {
  const locks = globalThis.navigator?.locks
  return locks ? locks.request('money-manager-auth-cookies', action) : action()
}

function clearSession(notice = null) {
  useAuthStore.getState().clearSession(notice)
  queryClient.clear()
}

function expireSession(error) {
  const normalized = normalizeApiError(error)
  clearSession(normalized.status === 401
    ? 'Your session has expired. Please sign in again.'
    : 'Your session could not be renewed. Please sign in again.')
}

function assertSession(version) {
  if (useAuthStore.getState().sessionVersion !== version) {
    throw new ApiError('The session changed before the request could be completed.')
  }
}

export function refreshAccessToken() {
  if (!refreshInFlight) {
    const version = useAuthStore.getState().sessionVersion
    refreshInFlight = withCookieLock(refreshRequest)
      .then((data) => {
        assertSession(version)
        useAuthStore.getState().setAccessToken(data.accessToken)
        return data.accessToken
      })
      .catch((error) => {
        if (useAuthStore.getState().sessionVersion === version && !useAuthStore.getState().isInitializing) {
          expireSession(error)
        }
        throw normalizeApiError(error)
      })
      .finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

configureSessionInterceptors({ refreshSession: refreshAccessToken, expireSession })

export function initializeSession() {
  if (initializationInFlight) return initializationInFlight
  if (useAuthStore.getState().initializationStatus === 'ready') return Promise.resolve()

  useAuthStore.getState().setInitialization('initializing')
  const version = useAuthStore.getState().sessionVersion
  initializationInFlight = (async () => {
    try {
      await withCookieLock(getCsrfToken)
      await refreshAccessToken()
      const user = await getCurrentUser()
      assertSession(version)
      useAuthStore.getState().setAuthenticated(user)
      useAuthStore.getState().setInitialization('ready')
    } catch (error) {
      const normalized = normalizeApiError(error)
      if (useAuthStore.getState().sessionVersion !== version) return
      clearSession()
      if (normalized.status === 401) {
        useAuthStore.getState().setInitialization('ready')
      } else {
        useAuthStore.getState().setInitialization('error', normalized.message)
      }
    }
  })().finally(() => { initializationInFlight = null })
  return initializationInFlight
}

export function login(credentials) {
  if (loginInFlight) return loginInFlight
  if (useAuthStore.getState().isSigningOut) {
    return Promise.reject(new ApiError('Please wait for sign-out to finish.'))
  }
  clearSession()
  const version = useAuthStore.getState().sessionVersion
  loginInFlight = (async () => {
    try {
      const data = await withCookieLock(() => loginRequest(credentials))
      assertSession(version)
      useAuthStore.getState().setAccessToken(data.accessToken)
      const user = await getCurrentUser()
      assertSession(version)
      useAuthStore.getState().setAuthenticated(user)
    } catch (error) {
      if (useAuthStore.getState().sessionVersion === version) clearSession()
      throw normalizeApiError(error)
    }
  })().finally(() => { loginInFlight = null })
  return loginInFlight
}

export async function logout() {
  if (useAuthStore.getState().isSigningOut) return false
  useAuthStore.getState().setSigningOut(true)
  useAuthStore.getState().setLogoutFailed(false)
  const previousRefresh = refreshInFlight
  clearSession()
  try {
    // Let an already-started rotation finish before revoking its resulting cookie.
    if (previousRefresh) await previousRefresh.then(() => undefined, () => undefined)
    await withCookieLock(logoutRequest)
    return true
  } catch {
    useAuthStore.getState().setLogoutFailed(true)
    useAuthStore.getState().setNotice('Signed out locally, but the server could not revoke the session. Your session may return after a reload; retry sign-out when the service is available.')
    return false
  } finally {
    useAuthStore.getState().setSigningOut(false)
  }
}

export async function logoutAll() {
  if (useAuthStore.getState().isSigningOut) return false
  useAuthStore.getState().setSigningOut(true)
  try {
    await logoutAllRequest()
    clearSession()
    return true
  } catch {
    clearSession('Signed out locally, but the server could not revoke all sessions. Your session may return after a reload.')
    return false
  } finally {
    useAuthStore.getState().setSigningOut(false)
  }
}
