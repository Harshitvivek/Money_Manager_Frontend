import { z } from 'zod'

const maxLong = '9223372036854775807'

export function positiveLongId(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) return null
    value = String(value)
  }
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)) return null
  return value.length < maxLong.length || (value.length === maxLong.length && value <= maxLong) ? value : null
}

export const positiveLongIdSchema = z.string().refine((value) => positiveLongId(value) !== null)
