const confirmedBalances = new Map()
const lifetime = 60_000
const key = (userId, groupId) => `${userId}:${groupId}`

export function confirmedSettlementPosition(operation, acknowledgement, settlement) {
  if (operation?.kind !== 'group-settlement-respond' || operation.action !== 'confirm'
      || acknowledgement?.resourceType !== 'GROUP_SETTLEMENT' || !acknowledgement.receiptId
      || acknowledgement.resourceId !== operation.settlementId || settlement?.id !== operation.settlementId) return null
  return settlement.positionId
}

// Visual hints are deliberately memory-only: a reload or restored route must not replay them.
export function rememberConfirmedBalance(userId, groupId, positionId, acknowledgedAt = Date.now()) {
  confirmedBalances.set(key(userId, groupId), { positionId: String(positionId), acknowledgedAt })
}

export function takeConfirmedBalance(userId, groupId, positions, updatedAt, now = Date.now()) {
  const id = key(userId, groupId)
  const hint = confirmedBalances.get(id)
  if (!hint) return null
  if (now - hint.acknowledgedAt > lifetime) {
    confirmedBalances.delete(id)
    return null
  }
  if (updatedAt <= hint.acknowledgedAt || !positions.some((position) => position.positionId === hint.positionId)) return null
  confirmedBalances.delete(id)
  return hint.positionId
}

const eventKey = (event) => `${event.source}:${event.id}`

// Compare only after the user explicitly requests the latest page, never on a background refetch.
export function confirmedNewEntries(previous, next) {
  const boundary = previous[0] && eventKey(previous[0])
  const index = boundary ? next.findIndex((event) => eventKey(event) === boundary) : next.length
  if (boundary && index < 0) return []
  return next.slice(0, index).filter((event) =>
    event.kind === 'CREATED' || (event.kind === 'SETTLEMENT' && event.status === 'CONFIRMED')).map(eventKey)
}
