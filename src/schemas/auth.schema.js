import { z } from 'zod'

export const mobilePrefix = '+91'

// Keeps only the 10 national digits, so pasted values like "+91 98765 43210" or "098765 43210" still work.
export function toNationalDigits(value) {
  let digits = String(value ?? '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return digits.slice(0, 10)
}

const mobileNumber = z.string().regex(/^[0-9]{10}$/, 'Enter exactly 10 digits without the country code.')
  .transform((value) => mobilePrefix + value)

const password = z.string().refine((value) => value.trim().length > 0, 'Enter your password.')

export const newPasswordSchema = password.min(5, 'Use at least 5 characters.')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes.')

export const newPasswordHint = 'Use at least 5 characters. No uppercase, lowercase, or digit requirements. Maximum 72 UTF-8 bytes.'

export const loginSchema = z.object({
  mobileNumber,
  password,
})

export const registrationSchema = z.object({
  mobileNumber,
  password: newPasswordSchema,
  confirmPassword: z.string().refine((value) => value.trim().length > 0, 'Confirm your password.'),
}).refine((values) => values.password === values.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})
