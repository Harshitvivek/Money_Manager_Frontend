import { absoluteCurrency, compareCurrency } from '../../utils/currency.js'

/** Public group identity only: display name and username. */
export function memberLabel(ref) {
  if (!ref?.username) return 'A member'
  return ref.displayName ? `${ref.displayName} (@${ref.username})` : `@${ref.username}`
}

export function partyLabel(party, myMembershipId) {
  if (!party) return '—'
  if (party.kind === 'BUSINESS') return `${party.name} (business)`
  if (myMembershipId != null && party.membershipId === String(myMembershipId)) return 'You'
  return memberLabel(party)
}

export const isMe = (membershipId, me) => me != null && String(membershipId) === String(me.id)

/** Direction of a member's net (positive: the group or business owes them) with its absolute amount. */
export function netDirection(value) {
  const sign = compareCurrency(value, '0')
  return { sign, amount: absoluteCurrency(value) }
}

export const expenseStatusLabels = { POSTED: 'Posted', REVERSED: 'Reversed' }
export const splitLabels = { EQUAL: 'Split equally', EXACT: 'Exact amounts', PERCENT: 'Percentages' }

export const changeKindLabels = { CREATED: 'Posted', CORRECTED: 'Corrected', REVERSED: 'Reversed' }

/** "You owe Bob", "Bob owes you", "Office (business) owes you". */
export function owesPhrase(debtor, creditor, me) {
  const debtorMe = debtor.kind === 'MEMBER' && isMe(debtor.membershipId, me)
  const creditorMe = creditor.kind === 'MEMBER' && isMe(creditor.membershipId, me)
  return `${debtorMe ? 'You owe' : `${partyLabel(debtor)} owes`} ${creditorMe ? 'you' : partyLabel(creditor)}`
}

export function balancePhrase(position, me) {
  if (!position.debtor || !position.creditor) return 'Settled up'
  const name = (party) => party.kind === 'BUSINESS' ? 'Business' : isMe(party.membershipId, me) ? 'You' : memberLabel(party)
  const debtor = name(position.debtor)
  const creditor = name(position.creditor)
  return `${debtor} ${debtor === 'You' ? 'owe' : 'owes'} ${creditor === 'You' ? 'you' : creditor}`
}

const partyKey = (party) => (party ? `${party.kind}:${party.membershipId ?? party.businessEntityId}` : null)

/** True when a previewed change leaves me owing money back on a position where I was not already the debtor. */
export function owesBack(position, me) {
  const after = position.after.debtor
  return Boolean(after && after.kind === 'MEMBER' && isMe(after.membershipId, me) && partyKey(after) !== partyKey(position.before.debtor))
}
