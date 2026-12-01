import { z } from 'zod'
import { ApiError } from '../../api/errors.js'
import { compareCurrency, isCurrencyAmount, isZeroCurrency, subtractCurrency } from '../../utils/currency.js'
import { isMe, memberLabel, partyLabel } from './groupExpenseFormat.js'
import { groupErrorMessage } from './groupRules.js'

const amountPattern = /^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/
const amountMessage = 'Enter an amount with at most 17 integer and 2 decimal digits.'

/** Settlement writes follow the backend's combined gate; reads stay available either way. */
export const settlementsEnabled = (capabilities) => capabilities?.groupSettlements === true

export const stateLabels = {
  PENDING: 'Awaiting confirmation', CONFIRMED: 'Confirmed', REJECTED: 'Rejected', CANCELLED: 'Withdrawn', INVALIDATED: 'Invalidated',
}
export const stateVariants = { PENDING: 'neutral', CONFIRMED: 'positive', REJECTED: 'negative', CANCELLED: 'neutral', INVALIDATED: 'negative' }

/** Why the system (no person) invalidated a pending proposal. */
export const causeText = {
  EXPENSE_CHANGED: 'An expense affecting this balance was posted, corrected or reversed after this was proposed, so the amount it was based on is out of date.',
  SETTLEMENT_CONFIRMED: 'Another payment on the same balance was confirmed first, so this proposal was based on an old balance.',
  COMPENSATION_CONFIRMED: 'A correction to a confirmed payment on this balance was confirmed first, so this was based on an old balance.',
}

const isBusinessParty = (party) => party?.kind === 'BUSINESS'
const isRepresentative = (me) => me?.status === 'ACTIVE' && (me.role === 'OWNER' || me.role === 'ADMIN')

/** The employee (member side) of a business claim or business settlement. */
export const employeeOf = (item) => [item.debtor, item.creditor].find((party) => party && party.kind === 'MEMBER') ?? null
export const businessOf = (item) => [item.debtor, item.creditor].find(isBusinessParty) ?? null

export const kindLabel = (positionKind, direction) => positionKind !== 'BUSINESS_CLAIM' ? 'Repayment between members'
  : direction === 'EMPLOYEE_TO_BUSINESS' ? 'Repayment to the business' : 'Business reimbursement'

/** "You paid Bob", "Bob paid you", "Office (business) reimbursed you", "Asha repaid Office (business)". */
export function paymentPhrase(item, me) {
  const payer = partyLabel(item.debtor, me?.id)
  const receiver = isBusinessParty(item.creditor) ? partyLabel(item.creditor) : isMe(item.creditor.membershipId, me) ? 'you' : partyLabel(item.creditor)
  const verb = item.direction === 'BUSINESS_TO_EMPLOYEE' ? 'reimbursed' : item.direction === 'EMPLOYEE_TO_BUSINESS' ? 'repaid' : 'paid'
  return `${payer} ${verb} ${receiver}`
}

/** Name for a membership ID seen on a settlement; representatives outside the pair are known only by role. */
export function whoIs(membershipId, item, me) {
  if (membershipId == null) return 'The system'
  if (isMe(membershipId, me)) return 'You'
  const party = [item.debtor, item.creditor].find((entry) => entry?.kind === 'MEMBER' && entry.membershipId === String(membershipId))
  return party ? memberLabel(party) : 'An owner or admin (for the business)'
}

/**
 * What the signed-in member may do with a pending proposal or compensation, mirroring the backend's documented rules
 * to choose which controls to show. The backend checks everything again and its answer is final.
 */
export function responseOptions(item, positionKind, me) {
  const none = { canCancel: false, canRespond: false, waitingFor: null, ownReimbursement: false, actingFor: null }
  if (!item || !me) return none
  const proposedByMe = isMe(item.proposer.membershipId, me)
  if (positionKind === 'BUSINESS_CLAIM') {
    const employee = employeeOf(item)
    const iAmEmployee = Boolean(employee && isMe(employee.membershipId, me))
    const employeeProposed = item.proposer.representedParty === 'MEMBER'
    const canRespond = item.state === 'PENDING' && !proposedByMe && (employeeProposed ? isRepresentative(me) && !iAmEmployee : iAmEmployee)
    return {
      canCancel: item.state === 'PENDING' && proposedByMe,
      canRespond,
      waitingFor: employeeProposed
        ? (iAmEmployee ? 'another owner or admin (for the business)' : 'an owner or admin (for the business)')
        : (iAmEmployee ? 'you' : memberLabel(employee)),
      ownReimbursement: iAmEmployee && employeeProposed,
      actingFor: canRespond && employeeProposed ? businessOf(item) : null,
    }
  }
  const parties = [item.debtor, item.creditor]
  const mine = parties.some((party) => isMe(party.membershipId, me))
  const other = parties.find((party) => party.membershipId !== item.proposer.membershipId)
  return {
    canCancel: item.state === 'PENDING' && proposedByMe,
    canRespond: item.state === 'PENDING' && mine && !proposedByMe,
    waitingFor: other && isMe(other.membershipId, me) ? 'you' : memberLabel(other),
    ownReimbursement: false, actingFor: null,
  }
}

/** Who still has to answer a pending item, as seen by the signed-in member. */
export function waitingText(options) {
  if (options.canRespond) return 'Waiting for you to confirm or reject'
  return `Waiting for ${options.waitingFor} to confirm`
}

/**
 * How the signed-in member may record a payment on an outstanding position (null when they cannot): a shared pair's
 * own members; for a business claim the employee themself or an active owner/admin other than the employee.
 */
export function proposalBasis(position, me) {
  if (!position?.debtor || !position.creditor || !me || compareCurrency(position.amount, '0') <= 0) return null
  const base = { positionId: position.positionId, positionKind: position.kind, revision: position.revision, debtor: position.debtor, creditor: position.creditor, outstanding: position.amount }
  if (position.kind === 'SHARED_PAIR') {
    if (!position.parties.some((party) => isMe(party.membershipId, me))) return null
    return { ...base, representedParty: 'MEMBER', employee: null, direction: null }
  }
  const employee = employeeOf(position)
  if (!employee) return null
  const iAmEmployee = isMe(employee.membershipId, me)
  if (!iAmEmployee && !isRepresentative(me)) return null
  return {
    ...base, employee, representedParty: iAmEmployee ? 'MEMBER' : 'BUSINESS',
    direction: isBusinessParty(position.debtor) ? 'BUSINESS_TO_EMPLOYEE' : 'EMPLOYEE_TO_BUSINESS',
  }
}

/** True when a reloaded position no longer matches what the form was based on (the user must review it). */
export function basisChanged(basis, latest) {
  if (!basis) return false
  if (!latest) return true
  return latest.revision !== basis.revision || latest.positionId !== basis.positionId || compareCurrency(latest.outstanding, basis.outstanding) !== 0
    || latest.debtor.kind !== basis.debtor.kind || latest.debtor.membershipId !== basis.debtor.membershipId
}

const amountField = (maximum, overMessage) => z.string().trim().regex(amountPattern, amountMessage)
  .refine((value) => !amountPattern.test(value) || !isZeroCurrency(value), 'Enter an amount greater than zero.')
  .refine((value) => !amountPattern.test(value) || maximum == null || compareCurrency(value, maximum) <= 0, overMessage)

export const proposalFormSchema = (outstanding) => z.object({
  amount: amountField(outstanding, `This is more than the ${outstanding} currently owed. Enter at most that amount.`),
  transactionDate: z.iso.date({ error: 'Enter the date the payment was made.' }),
  description: z.string().trim().max(500, 'Use at most 500 characters.'),
})

export const compensationFormSchema = (uncompensated) => z.object({
  amount: amountField(uncompensated, `Only ${uncompensated} of this payment is not yet corrected. Enter at most that amount.`),
  transactionDate: z.iso.date({ error: 'Enter a valid date.' }),
  reason: z.string().trim().min(1, 'Explain what was wrong with the confirmed payment.').max(500, 'Use at most 500 characters.'),
})

/** Exact proposal payload (strings for money/IDs, serialized later as exact JSON numbers). */
export function proposalPayload(values, basis) {
  const payload = { positionId: basis.positionId, expectedPositionRevision: Number(basis.revision) }
  if (basis.positionKind === 'BUSINESS_CLAIM') {
    Object.assign(payload, { employeeMembershipId: basis.employee.membershipId, direction: basis.direction })
  } else {
    Object.assign(payload, { debtorMembershipId: basis.debtor.membershipId, creditorMembershipId: basis.creditor.membershipId })
  }
  Object.assign(payload, { amount: values.amount.trim(), transactionDate: values.transactionDate })
  const description = values.description.trim()
  if (description) payload.description = description
  return payload
}

export function compensationPayload(values, settlement) {
  return {
    expectedReceiptRevision: Number(settlement.compensationHead.revision), amount: values.amount.trim(),
    transactionDate: values.transactionDate, reason: values.reason.trim(),
  }
}

/** What would remain owed if this exact amount were confirmed against the balance as loaded (exact minor units). */
export function remainingAfter(outstanding, amount) {
  const value = String(amount ?? '').trim()
  if (!amountPattern.test(value) || !isCurrencyAmount(outstanding) || compareCurrency(value, outstanding) > 0) return null
  return subtractCurrency(outstanding, value)
}

/** May the signed-in member propose a correction (compensation) to this confirmed payment? */
export function canCompensate(settlement, me) {
  if (settlement?.state !== 'CONFIRMED' || !settlement.compensationHead || !me) return false
  if (compareCurrency(settlement.compensationHead.uncompensatedAmount, '0') <= 0) return false
  if (settlement.positionKind === 'BUSINESS_CLAIM') {
    const employee = employeeOf(settlement)
    return Boolean(employee && (isMe(employee.membershipId, me) || isRepresentative(me)))
  }
  return [settlement.debtor, settlement.creditor].some((party) => isMe(party.membershipId, me))
}

/** Settlement requests the operation builder accepts; the action is part of the durable record. */
export const responseOperation = (group, settlement, action) => ({
  kind: 'group-settlement-respond', groupId: String(group.id), settlementId: String(settlement.id), action,
  payload: { expectedRevision: settlement.revision, expectedPositionRevision: settlement.positionRevision },
})

export const compensationResponseOperation = (group, compensation, action) => ({
  kind: 'group-compensation-respond', groupId: String(group.id), settlementId: String(compensation.settlementId),
  compensationId: String(compensation.id), action,
  payload: { expectedRevision: compensation.revision, expectedReceiptRevision: compensation.receiptRevision },
})

const messages = {
  FEATURE_DISABLED: 'Recording payments is not available right now. Existing records stay visible.',
  POSITION_STALE: 'This balance changed since it was loaded (for example an expense was corrected or another payment was confirmed). The latest balance has been loaded; review it before trying again.',
  SETTLEMENT_EXCEEDS_BALANCE: 'The amount is more than is currently owed in that direction. The latest balance has been loaded; review it before trying again.',
  SETTLEMENT_STATE_INVALID: 'This has already been answered, withdrawn or invalidated. The latest state has been loaded.',
  SELF_CONFIRMATION_FORBIDDEN: 'You cannot answer your own proposal or confirm your own reimbursement. The other side must respond.',
  SETTLEMENT_PARTY_REQUIRED: 'Only the people involved in this balance (or, for the business, another owner or admin) can do that.',
  BUSINESS_REPRESENTATIVE_REQUIRED: 'Nobody else can act for the business on this claim. The group owner must first appoint another admin (Members → Make admin). If the proposer is no longer an owner or admin, reject it and ask for a new proposal.',
  GROUP_POSITION_NOT_FOUND: 'This balance was not found in this group.',
  GROUP_SETTLEMENT_NOT_FOUND: 'This payment record does not exist in this group or is not visible to you.',
  COMPENSATION_EXCEEDS_RECEIPT: 'This is more than the part of the payment not yet corrected. The latest details have been loaded.',
  REVISION_CONFLICT: 'This record changed since you opened it (perhaps in another tab or by the other side). The latest version has been loaded; review it before trying again.',
  IDEMPOTENCY_PAYLOAD_MISMATCH: 'This retry did not match the original request, so nothing was recorded. Review the saved operation above.',
}

const unreachable = 'Unable to reach the service. Please try again.'
const unknownOutcome = 'The result is unknown. Use “Retry original operation” above; do not submit it again as a new one.'

/** Message for a settlement write; unknown outcomes say so instead of claiming failure. */
export function settlementErrorMessage(error) {
  if (error?.errorCode && messages[error.errorCode]) return messages[error.errorCode]
  if (!error?.status) {
    // Local refusals (nothing was sent) carry their own message; anything else may or may not have been applied.
    const local = (error instanceof ApiError || error?.name === 'Error') && error.message && error.message !== unreachable
      && !error.message.startsWith('An unexpected error')
    return local ? error.message : unknownOutcome
  }
  if (error.status >= 500 || error.status === 408 || error.status === 429) return unknownOutcome
  return groupErrorMessage(error)
}

/** Codes after which the record shown is out of date: the page reloads it and asks the user to review. */
export const staleCodes = new Set([
  'POSITION_STALE', 'SETTLEMENT_EXCEEDS_BALANCE', 'SETTLEMENT_STATE_INVALID', 'REVISION_CONFLICT', 'GROUP_WRITE_CONFLICT',
  'COMPENSATION_EXCEEDS_RECEIPT', 'BUSINESS_REPRESENTATIVE_REQUIRED', 'SETTLEMENT_PARTY_REQUIRED', 'MEMBER_INACTIVE',
])

/** Maps backend field errors onto the form's fields. */
export function mapSettlementFieldErrors(errors) {
  if (!errors || typeof errors !== 'object') return []
  return Object.entries(errors).filter(([field, message]) => typeof message === 'string'
    && ['amount', 'transactionDate', 'description', 'reason'].includes(field))
}
