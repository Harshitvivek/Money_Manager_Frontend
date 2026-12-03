const confirmedBalances = new Map()
const confirmedFeed = new Map()
const lifetime = 60_000
const key = (userId, groupId) => `${userId}:${groupId}`

export function confirmedSettlementPosition(operation, acknowledgement, settlement) {
  if (operation?.kind !== 'group-settlement-respond' || operation.action !== 'confirm'
      || acknowledgement?.resourceType !== 'GROUP_SETTLEMENT' || !acknowledgement.receiptId
      || acknowledgement.resourceId !== operation.settlementId || settlement?.id !== operation.settlementId) return null
  return settlement.positionId
}

// Visual hints are deliberately memory-only: a reload or restored route must not replay them.
export function rememberConfirmedBalance(userId, groupId, positionId, expectedRevision, acknowledgedAt = Date.now()) {
  confirmedBalances.set(key(userId, groupId), { positionId: String(positionId), expectedRevision, acknowledgedAt })
}

export function takeConfirmedBalance(userId, groupId, positions, updatedAt, now = Date.now()) {
  const id = key(userId, groupId)
  const hint = confirmedBalances.get(id)
  if (!hint) return null
  if (now - hint.acknowledgedAt > lifetime) {
    confirmedBalances.delete(id)
    return null
  }
  if (updatedAt < hint.acknowledgedAt || !positions.some((position) =>
    position.positionId === hint.positionId && position.revision > hint.expectedRevision)) return null
  confirmedBalances.delete(id)
  return hint.positionId
}

const eventKey = (event) => `${event.source}:${event.id}`

export function rememberConfirmedFeed(userId, operation, acknowledgement, acknowledgedAt = Date.now()) {
  let hint
  if (operation?.kind === 'group-expense-create' && acknowledgement?.resourceType === 'GROUP_EXPENSE') {
    hint = { source: 1, resourceId: acknowledgement.resourceId, kind: 'CREATED', status: 'POSTED', acknowledgedAt }
  } else if (operation?.kind === 'group-settlement-respond' && operation.action === 'confirm'
      && acknowledgement?.resourceType === 'GROUP_SETTLEMENT' && acknowledgement.receiptId
      && acknowledgement.resourceId === operation.settlementId) {
    hint = { source: 2, resourceId: acknowledgement.resourceId, kind: 'SETTLEMENT', status: 'CONFIRMED', acknowledgedAt }
  }
  if (!hint) return
  const groupKey = key(userId, operation.groupId)
  const hints = confirmedFeed.get(groupKey) ?? new Map()
  hints.set(`${hint.source}:${hint.resourceId}:${hint.kind}`, hint)
  confirmedFeed.set(groupKey, hints)
}

export function takeConfirmedFeed(userId, groupId, event, updatedAt, now = Date.now()) {
  const groupKey = key(userId, groupId)
  const hints = confirmedFeed.get(groupKey)
  if (!hints) return null
  for (const [hintKey, hint] of hints) {
    if (now - hint.acknowledgedAt > lifetime) {
      hints.delete(hintKey)
      continue
    }
    if (updatedAt >= hint.acknowledgedAt && event.source === hint.source && event.resourceId === hint.resourceId
        && event.kind === hint.kind && event.status === hint.status) {
      hints.delete(hintKey)
      if (!hints.size) confirmedFeed.delete(groupKey)
      return eventKey(event)
    }
  }
  if (!hints.size) confirmedFeed.delete(groupKey)
  return null
}

export function visibleExpenseOrigin(source, expenseId, viewport) {
  if (!source || source.expenseId !== String(expenseId) || source.tab !== 'activity'
      || !source.element.isConnected || !source.element.classList.contains('group-activity-card')) return null
  const rect = source.element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= viewport.height
    && rect.left >= 0 && rect.right <= viewport.width ? rect : null
}
