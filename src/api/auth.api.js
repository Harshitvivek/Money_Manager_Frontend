import { apiClient } from './client.js'
import { getCsrfToken, invalidateCsrfToken } from './csrf.js'
import { ApiError, responseData } from './errors.js'

async function postWithCsrf(path, body, config = {}) {
  const token = await getCsrfToken()
  try {
    const response = await apiClient.post(path, body, {
      ...config,
      headers: { ...config.headers, 'X-CSRF-TOKEN': token },
    })
    return responseData(response)
  } catch (error) {
    if (error.status === 403) invalidateCsrfToken(token)
    throw error
  }
}

function requireAccessToken(data) {
  if (typeof data?.accessToken !== 'string' || !data.accessToken) {
    throw new ApiError('The service returned an invalid authentication response.')
  }
  return data
}

export async function loginRequest(credentials) {
  return requireAccessToken(await postWithCsrf('/auth/login', credentials, { authRequired: false }))
}

export async function registerRequest(credentials, { signal } = {}) {
  return responseData(await apiClient.post('/auth/register', credentials, { authRequired: false, signal }))
}

export async function refreshRequest() {
  return requireAccessToken(await postWithCsrf('/auth/refresh', null, { authRequired: false }))
}

export function logoutRequest() {
  return postWithCsrf('/auth/logout', null, { authRequired: false })
}

export function logoutAllRequest() {
  return postWithCsrf('/auth/logout-all', null)
}

export async function changePasswordRequest(credentials) {
  return responseData(await apiClient.post('/auth/change-password', credentials, { skipRefreshOnInvalidCredentials: true }))
}
