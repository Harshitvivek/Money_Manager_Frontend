import axios from 'axios'
import { useAuthStore } from '../store/auth.store.js'
import { ApiError, normalizeApiError } from './errors.js'

const baseURL = import.meta.env?.VITE_API_BASE_URL || '/api/v1'
const origin = globalThis.location?.origin || 'http://localhost'
const base = new URL(baseURL, origin)
const basePath = base.pathname.replace(/\/+$/, '')
let refreshSession
let expireSession

export const apiClient = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    // Declares that this client understands ON_BEHALF / DEBT_PAYMENT rows and component-aware totals.
    'X-Financial-Contract': '2',
  },
})

export function configureSessionInterceptors(handlers) {
  refreshSession = handlers.refreshSession
  expireSession = handlers.expireSession
}

apiClient.interceptors.request.use((config) => {
  const target = new URL(apiClient.getUri(config), origin)
  if (target.origin !== base.origin || !(target.pathname === basePath || target.pathname.startsWith(`${basePath}/`))) {
    throw new ApiError('Request URL is outside the configured API.')
  }
  if (config.authRequired !== false) {
    const { accessToken, sessionVersion } = useAuthStore.getState()
    if (config._sessionVersion != null && config._sessionVersion !== sessionVersion) {
      throw new ApiError('The session changed before the request could be completed.')
    }
    config._sessionVersion = sessionVersion
    config._accessToken = accessToken
    if (accessToken) config.headers.set('Authorization', `Bearer ${accessToken}`)
    else config.headers.delete('Authorization')
  } else {
    config.headers.delete('Authorization')
  }
  return config
})

apiClient.interceptors.response.use(undefined, async (error) => {
  const config = error.config
  const state = useAuthStore.getState()
  if (
    error.response?.status === 401 &&
    config?.authRequired !== false &&
    !config?.skipAuthRefresh &&
    !(config?.skipRefreshOnInvalidCredentials && error.response?.data?.errorCode === 'INVALID_CREDENTIALS') &&
    config?._accessToken &&
    config._sessionVersion === state.sessionVersion
  ) {
    if (config._retried) {
      if (!state.isInitializing && state.accessToken === config._accessToken) expireSession?.(error)
    } else if (refreshSession) {
      config._retried = true
      try {
        if (state.accessToken === config._accessToken) await refreshSession()
        if (config.signal?.aborted) throw new ApiError('Request cancelled.', { cancelled: true })
        if (useAuthStore.getState().sessionVersion !== config._sessionVersion) {
          throw new ApiError('The session changed before the request could be completed.')
        }
        return await apiClient.request(config)
      } catch (refreshError) {
        throw normalizeApiError(refreshError)
      }
    }
  }
  throw normalizeApiError(error)
})
