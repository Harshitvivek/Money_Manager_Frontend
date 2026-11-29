import { apiClient } from './client.js'
import { ApiError, responseData } from './errors.js'

let token = null
let pending = null

export function getCsrfToken() {
  if (token) return Promise.resolve(token)
  if (!pending) {
    pending = apiClient.get('/auth/csrf', { authRequired: false })
      .then((response) => {
        const data = responseData(response)
        if (typeof data?.token !== 'string' || !data.token) {
          throw new ApiError('The service returned an invalid CSRF response.')
        }
        token = data.token
        return token
      })
      .finally(() => { pending = null })
  }
  return pending
}

export function invalidateCsrfToken(expectedToken) {
  if (token === expectedToken) token = null
}
