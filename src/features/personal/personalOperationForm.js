import { z } from 'zod'
import { absoluteCurrency, compareCurrency, isZeroCurrency, subtractCurrency, sumCurrency } from '../../utils/currency.js'

export const OTHER_PAID_FOR_ME = 'OTHER_PAID_FOR_ME'
export const I_PAID_FOR_OTHERS = 'I_PAID_FOR_OTHERS'
export const MAX_SHARES = 50

const amountPattern = /^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/
const amountMessage = 'Enter an amount with at most 17 integer and 2 decimal digits.'
const idPattern = /^[1-9]\d*$/
const isAmount = (value) => amountPattern.test(value)

export const personalOperationFormSchema = z.object({
  mode: z.enum([OTHER_PAID_FOR_ME, I_PAID_FOR_OTHERS]),
  myShare: z.string(),
  payerPersonAccountId: z.string(),
  paidAmount: z.string(),
  includeOwnShare: z.boolean(),
  ownExpenseAmount: z.string(),
  moneyAccountId: z.string(),
  expenseCategoryId: z.string(),
  shares: z.array(z.object({ personAccountId: z.string(), amount: z.string() })),
  transactionDate: z.iso.date({ error: 'Enter a valid date.' }),
  description: z.string().max(500),
  correcting: z.boolean(),
  reason: z.string().max(500),
}).superRefine((values, context) => {
  const issue = (path, message) => context.addIssue({ code: 'custom', path, message })
  const positive = (path, value) => {
    if (!isAmount(value)) issue(path, amountMessage)
    else if (isZeroCurrency(value)) issue(path, 'Amount must be greater than zero.')
  }
  if (values.correcting && !values.reason.trim()) issue(['reason'], 'Explain why this is being corrected.')
  if (values.mode === OTHER_PAID_FOR_ME) {
    positive(['myShare'], values.myShare)
    if (!idPattern.test(values.payerPersonAccountId)) issue(['payerPersonAccountId'], 'Select who paid.')
    if (!idPattern.test(values.expenseCategoryId)) issue(['expenseCategoryId'], 'Select an expense category.')
    return
  }
  positive(['paidAmount'], values.paidAmount)
  if (!idPattern.test(values.moneyAccountId)) issue(['moneyAccountId'], 'Select the money account you paid from.')
  if (values.includeOwnShare) {
    positive(['ownExpenseAmount'], values.ownExpenseAmount)
    if (!idPattern.test(values.expenseCategoryId)) issue(['expenseCategoryId'], 'Select an expense category for your share.')
  }
  if (values.shares.length < 1 || values.shares.length > MAX_SHARES) issue(['shares', 'root'], `Add between 1 and ${MAX_SHARES} people.`)
  const seen = new Set()
  values.shares.forEach((share, index) => {
    if (!idPattern.test(share.personAccountId)) issue(['shares', index, 'personAccountId'], 'Select a person.')
    else if (seen.has(share.personAccountId)) issue(['shares', index, 'personAccountId'], 'Each person can appear only once.')
    seen.add(share.personAccountId)
    positive(['shares', index, 'amount'], share.amount)
  })
  const remaining = splitRemainder(values)
  if (remaining !== null && !isZeroCurrency(remaining)) {
    issue(['shares', 'root'], compareCurrency(remaining, '0') > 0
      ? `Shares are ${remaining} short of the amount paid.`
      : `Shares exceed the amount paid by ${absoluteCurrency(remaining)}.`)
  }
})

/** Exact amount paid minus my share and every person share, or null while any input is incomplete. */
export function splitRemainder(values) {
  const own = values.includeOwnShare ? values.ownExpenseAmount : '0'
  const parts = [own, ...values.shares.map((share) => share.amount)]
  if (!isAmount(values.paidAmount) || !parts.every(isAmount)) return null
  return subtractCurrency(values.paidAmount, sumCurrency(parts))
}

/** Amount to place in the next empty share so the split totals exactly; null when it cannot be positive. */
export function remainingForShare(values, index) {
  const others = { ...values, shares: values.shares.filter((_, position) => position !== index) }
  const remaining = splitRemainder(others)
  return remaining !== null && compareCurrency(remaining, '0') > 0 ? remaining : null
}

function withDescription(body, description) {
  const text = description.trim()
  return text ? { ...body, description: text } : body
}

/** Builds the exact documented create/replacement body; only fields relevant to the selected operation are sent. */
export function personalOperationPayload(values) {
  if (values.mode === OTHER_PAID_FOR_ME) {
    return withDescription({
      kind: OTHER_PAID_FOR_ME, attributableAmount: values.myShare, payerPersonAccountId: values.payerPersonAccountId,
      expenseCategoryId: values.expenseCategoryId, transactionDate: values.transactionDate,
    }, values.description)
  }
  const own = values.includeOwnShare ? values.ownExpenseAmount : '0'
  const body = {
    kind: I_PAID_FOR_OTHERS, paidAmount: values.paidAmount, ownExpenseAmount: own, moneyAccountId: values.moneyAccountId,
    ...(!isZeroCurrency(own) && { expenseCategoryId: values.expenseCategoryId }),
    shares: values.shares.map((share) => ({ personAccountId: share.personAccountId, amount: share.amount })),
    transactionDate: values.transactionDate,
  }
  return withDescription(body, values.description)
}

/**
 * Builds the backend preview request for a complete, locally valid form, or null while it is incomplete. The reason
 * is excluded so typing it does not refetch; the server ignores it for previews.
 */
export function personalPreviewRequest(values, operation) {
  const parsed = personalOperationFormSchema.safeParse({ ...values, correcting: false, reason: '' })
  if (!parsed.success) return null
  const body = personalOperationPayload(parsed.data)
  return operation
    ? { kind: 'personal-correct', id: operation.operationId, payload: { expectedRevision: operation.revision, replacement: body } }
    : { kind: 'personal-create', payload: body }
}

export function emptyPersonalForm(mode = OTHER_PAID_FOR_ME) {
  return {
    mode, myShare: '', payerPersonAccountId: '', paidAmount: '', includeOwnShare: false, ownExpenseAmount: '',
    moneyAccountId: '', expenseCategoryId: '', shares: [{ personAccountId: '', amount: '' }],
    transactionDate: new Date().toISOString().slice(0, 10), description: '', correcting: false, reason: '',
  }
}

/** Prefills a correction form from the backend operation's components (the authoritative current revision). */
export function formFromOperation(operation) {
  const find = (kind) => operation.components.find((component) => component.kind === kind)
  const base = {
    ...emptyPersonalForm(operation.kind), transactionDate: operation.transactionDate,
    description: operation.description || '', expenseCategoryId: find('EXPENSE')?.categoryId || '', correcting: true,
  }
  if (operation.kind === OTHER_PAID_FOR_ME) {
    return { ...base, myShare: operation.paidAmount, payerPersonAccountId: find('PERSON')?.accountId || '' }
  }
  return {
    ...base, paidAmount: operation.paidAmount, includeOwnShare: !isZeroCurrency(operation.ownExpenseAmount),
    ownExpenseAmount: isZeroCurrency(operation.ownExpenseAmount) ? '' : operation.ownExpenseAmount,
    moneyAccountId: find('MONEY')?.accountId || '',
    shares: operation.components.filter((component) => component.kind === 'PERSON')
      .map((component) => ({ personAccountId: component.accountId, amount: absoluteCurrency(component.signedAmount) })),
  }
}

const fieldNames = {
  attributableAmount: 'myShare', payerPersonAccountId: 'payerPersonAccountId', paidAmount: 'paidAmount',
  ownExpenseAmount: 'ownExpenseAmount', moneyAccountId: 'moneyAccountId', expenseCategoryId: 'expenseCategoryId',
  transactionDate: 'transactionDate', description: 'description', reason: 'reason', shares: 'shares.root',
}

/** Maps documented server field keys (including `replacement.` and `shares[0].amount`) onto form fields. */
export function mapPersonalFieldErrors(errors) {
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return []
  const mapped = []
  for (const [key, message] of Object.entries(errors)) {
    if (typeof message !== 'string') continue
    const field = key.replace(/^replacement\./, '')
    const share = field.match(/^shares\[(\d+)\]\.(personAccountId|amount)$/)
    if (share) mapped.push([`shares.${share[1]}.${share[2]}`, message])
    else if (fieldNames[field]) mapped.push([fieldNames[field], message])
  }
  return mapped
}
