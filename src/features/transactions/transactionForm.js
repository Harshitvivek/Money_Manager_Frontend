import { z } from 'zod'

const id = z.string().regex(/^\d+$/)
export function fixedAccountField(group, type) {
  if (group === 'PERSON') return 'personAccountId'
  if (group === 'MONEY') return ['INCOME', 'BORROW'].includes(type) ? 'destinationAccountId' : 'sourceAccountId'
  return null
}
export const transactionFormSchema = z.object({
  type: z.enum(['EXPENSE', 'INCOME', 'LEND', 'BORROW', 'TRANSFER']),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/, 'Enter an amount with at most 17 integer and 2 decimal digits.')
    .refine((value) => !/^0(?:\.0{1,2})?$/.test(value), 'Amount must be greater than zero.'),
  transactionDate: z.iso.date({ error: 'Enter a valid transaction date.' }),
  sourceAccountId: z.string().optional(), destinationAccountId: z.string().optional(),
  personAccountId: z.string().optional(), categoryId: z.string().optional(),
  dueDate: z.string().optional(), description: z.string().trim().min(1, 'Enter a description.').max(500), notes: z.string().max(2000),
}).superRefine((values, ctx) => {
  const required = []
  if (['EXPENSE', 'LEND', 'TRANSFER'].includes(values.type)) required.push('sourceAccountId')
  if (['INCOME', 'BORROW', 'TRANSFER'].includes(values.type)) required.push('destinationAccountId')
  if (['LEND', 'BORROW'].includes(values.type)) required.push('personAccountId')
  if (['INCOME', 'EXPENSE'].includes(values.type)) required.push('categoryId')
  for (const field of required) {
    if (!id.safeParse(values[field]).success) ctx.addIssue({ code: 'custom', path: [field], message: 'Select an option.' })
  }
  if (values.type === 'TRANSFER' && values.sourceAccountId && values.sourceAccountId === values.destinationAccountId) {
    ctx.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Select a different destination account.' })
  }
  if (['LEND', 'BORROW'].includes(values.type) && values.dueDate && !z.iso.date().safeParse(values.dueDate).success) {
    ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Enter a valid due date.' })
  }
})

export function transactionPayload(values) {
  const result = { type: values.type, amount: values.amount, transactionDate: values.transactionDate }
  for (const field of ['sourceAccountId', 'destinationAccountId', 'personAccountId', 'categoryId', 'dueDate']) {
    const applicable = {
      sourceAccountId: ['EXPENSE', 'LEND', 'TRANSFER'],
      destinationAccountId: ['INCOME', 'BORROW', 'TRANSFER'],
      personAccountId: ['LEND', 'BORROW'],
      categoryId: ['EXPENSE', 'INCOME'],
      dueDate: ['LEND', 'BORROW'],
    }[field]
    if (applicable.includes(values.type) && values[field]) result[field] = values[field]
  }
  if (values.description) result.description = values.description
  if (values.notes) result.notes = values.notes
  return result
}
