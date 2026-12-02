import { z } from 'zod'
import { compareCurrency, isZeroCurrency, subtractCurrency, sumCurrency } from '../../utils/currency.js'
import { positiveLongIdSchema } from '../../utils/longId.js'

export const MAX_PARTICIPANTS = 200
const amountPattern = /^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/
const percentPattern = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,4})?$/
const amountMessage = 'Enter an amount with at most 17 integer and 2 decimal digits.'
const HUNDRED = 1_000_000n

export const splitMethodLabels = { EQUAL: 'Equally', EXACT: 'Exact amounts', PERCENT: 'Percentages' }

/** Percentage text to exact ten-thousandths (100.0000 → 1000000n); null when it is not a 0–100 value with ≤ 4 decimals. */
export function percentUnits(value) {
  const textValue = String(value ?? '').trim()
  if (!percentPattern.test(textValue)) return null
  const [whole, fraction = ''] = textValue.split('.')
  const units = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'))
  return units <= HUNDRED ? units : null
}

export function formatPercentUnits(units) {
  const negative = units < 0n
  const absolute = negative ? -units : units
  return `${negative ? '-' : ''}${absolute / 10_000n}.${String(absolute % 10_000n).padStart(4, '0')}`
}

export function todayLocal(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const participantFor = (member, selected) => ({ membershipId: String(member.id), selected, amount: '', percentage: '' })

/** New form. Shared groups start with every active member selected, up to the 200-participant limit. */
export function emptyExpenseForm(expenseKind, members = [], today = todayLocal()) {
  const selectAll = members.length <= MAX_PARTICIPANTS
  return {
    expenseKind, amount: '', transactionDate: today, description: '', groupCategoryId: '', method: 'EQUAL',
    participants: expenseKind === 'SHARED' ? members.map((member) => participantFor(member, selectAll)) : [],
  }
}

/**
 * Aligns the participant rows with the latest active member list, keeping entered values. Selected rows whose
 * member is no longer active are dropped and reported, so a stale membership is never sent silently.
 */
export function mergeParticipants(current, members) {
  const byId = new Map(current.map((item) => [item.membershipId, item]))
  const active = new Set(members.map((member) => String(member.id)))
  const participants = members.map((member) => byId.get(String(member.id)) ?? participantFor(member, false))
  const dropped = current.filter((item) => item.selected && !active.has(item.membershipId)).map((item) => item.membershipId)
  return { participants, dropped }
}

export const selectedParticipants = (values) => (values.participants ?? []).filter((item) => item.selected)

/** Exact running totals for EXACT and PERCENT entry. Returns null while any selected entry is blank or invalid. */
export function splitProgress(values) {
  const selected = selectedParticipants(values)
  if (values.method === 'EXACT') {
    if (!amountPattern.test(values.amount ?? '') || selected.some((item) => !amountPattern.test(item.amount ?? ''))) return null
    const allocated = sumCurrency(selected.map((item) => item.amount))
    return { allocated, remaining: subtractCurrency(values.amount, allocated), target: sumCurrency([values.amount]) }
  }
  if (values.method === 'PERCENT') {
    const units = selected.map((item) => percentUnits(item.percentage))
    if (units.some((value) => value === null)) return null
    const allocated = units.reduce((total, value) => total + value, 0n)
    return { allocated: formatPercentUnits(allocated), remaining: formatPercentUnits(HUNDRED - allocated), target: '100.0000' }
  }
  return null
}

export const expenseFormSchema = z.object({
  expenseKind: z.enum(['SHARED', 'BUSINESS']),
  amount: z.string().trim().regex(amountPattern, amountMessage)
    .refine((value) => !amountPattern.test(value) || !isZeroCurrency(value), 'Enter an amount greater than zero.'),
  transactionDate: z.iso.date({ error: 'Enter a valid date.' }),
  description: z.string().trim().min(1, 'Describe the expense.').max(500, 'Use at most 500 characters.'),
  groupCategoryId: z.union([z.literal(''), positiveLongIdSchema]),
  method: z.enum(['EQUAL', 'EXACT', 'PERCENT']),
  participants: z.array(z.object({
    membershipId: positiveLongIdSchema, selected: z.boolean(), amount: z.string(), percentage: z.string(),
  })),
}).superRefine((values, context) => {
  if (values.expenseKind !== 'SHARED') return
  const issue = (path, message) => context.addIssue({ code: 'custom', path, message })
  const selected = values.participants.map((item, index) => ({ ...item, index })).filter((item) => item.selected)
  if (selected.length === 0) return issue(['split'], 'Select at least one participant.')
  if (selected.length > MAX_PARTICIPANTS) return issue(['split'], `Select at most ${MAX_PARTICIPANTS} participants.`)
  if (values.method === 'EXACT') {
    let valid = true
    for (const item of selected) {
      if (!amountPattern.test(item.amount.trim())) { valid = false; issue(['participants', item.index, 'amount'], amountMessage) }
    }
    if (!valid || !amountPattern.test(values.amount.trim())) return
    const total = sumCurrency(selected.map((item) => item.amount.trim()))
    if (compareCurrency(total, values.amount.trim()) !== 0) issue(['split'], 'Exact shares must add up to the expense amount.')
    else if (isZeroCurrency(total)) issue(['split'], 'At least one share must be more than zero.')
  }
  if (values.method === 'PERCENT') {
    const units = selected.map((item) => {
      const value = percentUnits(item.percentage)
      if (value === null) issue(['participants', item.index, 'percentage'], 'Enter 0 to 100 with at most 4 decimal places.')
      return value
    })
    if (units.includes(null)) return
    const total = units.reduce((sum, value) => sum + value, 0n)
    if (total !== HUNDRED) issue(['split'], `Percentages must add up to exactly 100.0000 (now ${formatPercentUnits(total)}).`)
    else if (!units.some((value) => value > 0n)) issue(['split'], 'At least one share must be more than zero.')
  }
})

const canonicalPercent = (value) => formatPercentUnits(percentUnits(value)).replace(/\.?0+$/, '')

/**
 * The exact create/preview payload (strings for money and IDs; serialized later as exact JSON numbers). Business
 * expenses never carry a split; the payer/claimant is always the signed-in author, so it is not sent.
 */
export function expensePayload(values, expectedGroupRevision) {
  const payload = {
    expectedGroupRevision: Number(expectedGroupRevision), amount: values.amount.trim(), transactionDate: values.transactionDate,
    description: values.description.trim(),
  }
  if (values.groupCategoryId) payload.groupCategoryId = values.groupCategoryId
  if (values.expenseKind === 'SHARED') {
    const selected = selectedParticipants(values)
    payload.split = {
      method: values.method,
      participants: selected.map((item) => ({
        membershipId: item.membershipId,
        ...(values.method === 'EXACT' && { amount: item.amount.trim() }),
        ...(values.method === 'PERCENT' && { percentage: canonicalPercent(item.percentage) }),
      })),
    }
  }
  return payload
}

/** Payload for a locally valid form, or null (no preview is requested for incomplete input). */
export function previewPayload(values, expectedGroupRevision) {
  if (expectedGroupRevision == null || !expenseFormSchema.safeParse(values).success) return null
  return expensePayload(values, expectedGroupRevision)
}

/**
 * Maps backend field errors onto form fields. Split item paths such as `split.participants[2].amount` are shown on the
 * split section because the server indexes the submitted (selected) list, not the visible member rows.
 */
export function mapExpenseFieldErrors(errors) {
  if (!errors || typeof errors !== 'object') return []
  const direct = { amount: 'amount', transactionDate: 'transactionDate', description: 'description', groupCategoryId: 'groupCategoryId', reason: 'reason' }
  return Object.entries(errors).flatMap(([key, message]) => {
    if (typeof message !== 'string') return []
    // Correction errors are keyed under `replacement.`; the bare `replacement` key means "nothing changed".
    if (key === 'replacement') return [['root', message]]
    const field = key.startsWith('replacement.') ? key.slice('replacement.'.length) : key
    if (direct[field]) return [[direct[field], message]]
    if (field === 'split' || field.startsWith('split.')) return [['split', message]]
    return []
  })
}

export const reasonSchema = z.string().trim().min(1, 'Explain why you are changing this expense.').max(500, 'Use at most 500 characters.')

/**
 * Members offered when correcting: active members plus the current version's participants who have since left or
 * been removed (the server lets their historical share be kept, adjusted or dropped, but never added anew).
 */
export function correctionMembers(activeMembers, expense) {
  const known = new Set(activeMembers.map((member) => String(member.id)))
  const former = expense.allocations.filter((item) => !known.has(item.membershipId))
    .map((item) => ({ id: item.membershipId, username: item.member.username, displayName: item.member.displayName, former: true }))
  return [...activeMembers, ...former]
}

/** Correction form prefilled with the current version; entered shares are kept when switching split method. */
export function formFromExpense(expense, members) {
  const shares = new Map(expense.allocations.map((item) => [item.membershipId, item]))
  return {
    expenseKind: expense.expenseKind, amount: expense.amount, transactionDate: expense.transactionDate,
    description: expense.description, groupCategoryId: expense.groupCategory?.id ?? '', method: expense.splitMethod ?? 'EQUAL',
    participants: expense.expenseKind === 'SHARED' ? members.map((member) => {
      const share = shares.get(String(member.id))
      return { membershipId: String(member.id), selected: Boolean(share), amount: share?.amount ?? '', percentage: share?.percentage ?? '' }
    }) : [],
  }
}

/** Correction body: the complete replacement version plus the revisions the author saw and the reason. */
export function correctionPayload(values, { groupRevision, expenseRevision, reason }) {
  const { expectedGroupRevision, ...replacement } = expensePayload(values, groupRevision)
  const payload = { expectedGroupRevision, expectedRevision: Number(expenseRevision), replacement }
  const trimmed = (reason ?? '').trim()
  if (trimmed) payload.reason = trimmed
  return payload
}

export function reversalPayload({ groupRevision, expenseRevision, reason }) {
  const payload = { expectedGroupRevision: Number(groupRevision), expectedRevision: Number(expenseRevision) }
  const trimmed = (reason ?? '').trim()
  if (trimmed) payload.reason = trimmed
  return payload
}
