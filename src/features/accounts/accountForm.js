import { z } from 'zod'

const openingBalance = z.string().trim().regex(/^-?(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/, 'Enter an amount with up to 17 integer and 2 decimal digits.')

export const accountFormSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required.').max(100),
  description: z.string().max(500),
  accountGroup: z.enum(['MONEY', 'PERSON', 'CUSTOM']),
  accountType: z.string(),
  openingBalance,
}).superRefine((values, ctx) => {
  if (values.accountGroup === 'MONEY' && !['CASH', 'BANK', 'WALLET', 'OTHER'].includes(values.accountType)) {
    ctx.addIssue({ code: 'custom', path: ['accountType'], message: 'Select an account type.' })
  }
  if (values.accountGroup === 'MONEY' && values.openingBalance.startsWith('-') && !/^-0(?:\.0{1,2})?$/.test(values.openingBalance)) {
    ctx.addIssue({ code: 'custom', path: ['openingBalance'], message: 'Money account opening balance cannot be negative.' })
  }
  if (values.accountGroup === 'CUSTOM' && !/^-?0(?:\.0{1,2})?$/.test(values.openingBalance)) {
    ctx.addIssue({ code: 'custom', path: ['openingBalance'], message: 'Tracking accounts must start at zero.' })
  }
})

export function accountPayload(values, editing) {
  const basic = { name: values.name.trim(), description: values.description || null }
  if (editing) return basic
  return {
    ...basic, accountGroup: values.accountGroup, openingBalance: values.openingBalance,
    ...(values.accountGroup === 'MONEY' ? { accountType: values.accountType } : {}),
  }
}
