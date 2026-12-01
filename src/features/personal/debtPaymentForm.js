import { z } from 'zod'
import { absoluteCurrency, compareCurrency, isZeroCurrency, subtractCurrency } from '../../utils/currency.js'

export const debtPaymentFormSchema = z.object({
  moneyAccountId: z.string().regex(/^[1-9]\d*$/, 'Select an active money account.'),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/, 'Enter an amount with at most 17 integer and 2 decimal digits.')
    .refine((value) => !/^0(?:\.0{1,2})?$/.test(value), 'Amount must be greater than zero.'),
  transactionDate: z.iso.date({ error: 'Enter a valid payment date.' }),
  description: z.string().max(500),
})

/** Positive outstanding means the person owes me, so a payment is received; negative means I pay them. */
export function debtPaymentDirection(signedOutstanding) {
  if (isZeroCurrency(signedOutstanding)) return null
  return compareCurrency(signedOutstanding, '0') > 0 ? 'RECEIVED' : 'MADE'
}

/** Exact outstanding left after paying `amount`, or null when the amount is invalid or exceeds the outstanding. */
export function remainingAfterPayment(signedOutstanding, amount) {
  if (!/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(amount) || isZeroCurrency(amount)) return null
  const outstanding = absoluteCurrency(signedOutstanding)
  if (compareCurrency(amount, outstanding) > 0) return null
  return subtractCurrency(outstanding, amount)
}

export function debtPaymentPayload(debt, values) {
  const description = values.description.trim()
  return {
    kind: 'debt-payment', debtRef: debt.debtRef,
    payload: {
      expectedRevision: debt.revision, amount: values.amount, moneyAccountId: values.moneyAccountId,
      transactionDate: values.transactionDate, ...(description && { description }),
    },
  }
}
