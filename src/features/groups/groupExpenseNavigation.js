import { positiveLongId } from '../../utils/longId.js'

const key = (userId, groupId, tab) => `group-expense-focus:${userId}:${groupId}:${tab}`

export function rememberExpenseFocus(userId, groupId, tab, expenseId) {
  sessionStorage.setItem(key(userId, groupId, tab), String(expenseId))
}

export function restoreExpenseFocus(userId, groupId, tab) {
  const storageKey = key(userId, groupId, tab)
  const id = positiveLongId(sessionStorage.getItem(storageKey))
  sessionStorage.removeItem(storageKey)
  if (id) document.querySelector(`a[href="/groups/${groupId}/expenses/${id}"]`)?.focus({ preventScroll: true })
}
