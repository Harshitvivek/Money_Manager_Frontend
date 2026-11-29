import { z } from 'zod'

export const repaymentFormSchema = z.object({
  originalTransactionId: z.string().regex(/^[1-9]\d*$/, 'Select an outstanding loan.'),
  accountId: z.string().regex(/^[1-9]\d*$/, 'Select an active money account.'),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/, 'Enter an amount with at most 17 integer and 2 decimal digits.')
    .refine((value) => !/^0(?:\.0{1,2})?$/.test(value), 'Amount must be greater than zero.'),
  transactionDate: z.iso.date({ error: 'Enter a valid repayment date.' }),
  description: z.string().max(500),
})

export function repaymentPayload(values) {
  const { description, ...body } = values
  return description ? { ...body, description } : body
}
