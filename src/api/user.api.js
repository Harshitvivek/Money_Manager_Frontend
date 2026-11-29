import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'

export async function getCurrentUser({ signal } = {}) {
  const user = responseData(await apiClient.get('/users/me', { signal }))
  if (!user || typeof user !== 'object' || Array.isArray(user) || user.id == null) {
    throw new ApiError('The service returned an invalid user profile.')
  }
  return user
}

export async function updateCurrentUser(displayName) {
  const user = responseData(await apiClient.put('/users/me', { displayName }))
  if (!user || typeof user !== 'object' || Array.isArray(user) || user.id == null || typeof user.displayName !== 'string') {
    throw new ApiError('The service returned an invalid user profile.')
  }
  return user
}
