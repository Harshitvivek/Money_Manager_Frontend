import { compareCurrency, isZeroCurrency } from '../../utils/currency.js'

export function signedTone(amount) {
  if (isZeroCurrency(amount)) return 'neutral'
  return compareCurrency(amount, '0') > 0 ? 'positive' : 'negative'
}

/** PERSON balances are from my perspective: positive means the person owes me. */
export function personEffect(signedAmount, settlement = false) {
  if (isZeroCurrency(signedAmount)) return 'Settled'
  const positive = compareCurrency(signedAmount, '0') > 0
  // A settlement's PERSON component offsets the money movement, so it reduces the existing debt.
  if (settlement) return positive ? 'Reduces what you owe them' : 'Reduces what they owe you'
  return positive ? 'They owe you' : 'You owe them'
}

export const operationModeLabels = {
  OTHER_PAID_FOR_ME: 'Someone paid for me',
  I_PAID_FOR_OTHERS: 'I paid for someone',
}

export const debtEventLabels = {
  ORIGIN: 'Original amount',
  CORRECTION_ADJUSTMENT: 'Correction adjustment',
  REVERSAL_ADJUSTMENT: 'Reversal adjustment',
  PAYMENT: 'Settlement payment',
}
