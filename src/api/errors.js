import axios from 'axios'

export class ApiError extends Error {
  constructor(message, { status = null, errorCode = null, errors = null, cancelled = false } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errorCode = errorCode
    this.errors = errors
    this.cancelled = cancelled
  }
}

export function normalizeApiError(error) {
  if (error instanceof ApiError) return error
  if (axios.isCancel(error)) return new ApiError('Request cancelled.', { cancelled: true })
  if (axios.isAxiosError(error)) {
    const body = error.response?.data
    return new ApiError(
      typeof body?.message === 'string' && body.message
        ? body.message
        : error.response ? 'The service request failed. Please try again.' : 'Unable to reach the service. Please try again.',
      {
        status: error.response?.status ?? null,
        errorCode: body?.errorCode ?? null,
        errors: body?.errors ?? null,
      },
    )
  }
  return new ApiError('An unexpected error occurred. Please try again.')
}

export function responseData(response) {
  if (response.data?.success !== true || !Object.hasOwn(response.data, 'data')) {
    throw new ApiError('The service returned an invalid response.', { status: response.status })
  }
  return response.data.data
}
