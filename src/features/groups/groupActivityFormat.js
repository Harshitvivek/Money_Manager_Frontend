export function activityDayKey(value) {
  const date = new Date(value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function relativeActivityDay(value, now = new Date()) {
  const day = activityDayKey(value)
  if (day === activityDayKey(now)) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  return day === activityDayKey(yesterday) ? 'Yesterday' : null
}

export function balanceLabel(groupType, sign) {
  if (sign === 0) return 'Settled up overall'
  if (groupType === 'BUSINESS_EXPENSES') return sign > 0 ? 'Business owes you' : 'You owe the business'
  return sign > 0 ? 'You’re owed overall' : 'You owe overall'
}

export function activityTitle(event) {
  if (event.kind === 'SETTLEMENT') {
    return {
      PENDING: 'Settlement requested',
      CONFIRMED: 'Settlement confirmed',
      REJECTED: 'Settlement rejected',
      CANCELLED: 'Settlement withdrawn',
      INVALIDATED: 'Settlement invalidated',
    }[event.status] ?? 'Settlement updated'
  }
  const noun = event.expenseKind === 'BUSINESS' ? 'Work expense' : 'Expense'
  if (event.kind === 'CREATED') return event.description || noun
  return `${noun} ${event.kind === 'CORRECTED' ? 'corrected' : 'reversed'}`
}
