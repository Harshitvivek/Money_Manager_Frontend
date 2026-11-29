import { parse } from 'lossless-json'
import { ApiError, responseData } from './errors.js'

export function parseFinancialResponse(body) {
  if (typeof body !== 'string') throw new ApiError('The service returned invalid financial data.')
  try {
    return parse(body, null, (value) => value)
  } catch {
    // Keep non-JSON error bodies available to Axios so HTTP status handling still works.
    return body
  }
}

export function financialData(response, schema) {
  const result = schema.safeParse(responseData(response))
  if (!result.success) throw new ApiError('The service returned an unexpected financial response.')
  return result.data
}
