import { getGroupSettlement, listGroupSettlements } from '../../api/groupSettlement.api.js'
import { listGroupPositions } from '../../api/groupExpense.api.js'
import { groupKeys, pageSize } from './groupRules.js'

const sub = (userId, groupId, name, ...rest) => [...groupKeys.group(userId, groupId), name, ...rest]
const noClientErrorRetry = (count, error) => !(error?.status >= 400 && error?.status < 500) && count < 2
const POSITION_PAGE = 100
const MAX_POSITION_PAGES = 10

/** Finds one position by reading the member's positions page by page (there is no single-position endpoint). */
async function findPosition(groupId, membershipId, positionId, signal) {
  for (let page = 0; page < MAX_POSITION_PAGES; page += 1) {
    const data = await listGroupPositions(groupId, { params: { membershipId, outstandingOnly: false, page, size: POSITION_PAGE }, signal })
    const match = data.items.find((item) => item.positionId === String(positionId))
    if (match) return match
    if (page + 1 >= data.totalPages) return null
  }
  return null
}

// Every key sits under the group subtree, so a settlement write refreshes settlements, balances, positions and details.
export const groupSettlementQueries = {
  list: (userId, groupId, params) => ({
    queryKey: sub(userId, groupId, 'settlements', params),
    queryFn: ({ signal }) => listGroupSettlements(groupId, { params: { size: pageSize, ...params }, signal }),
    retry: noClientErrorRetry,
  }),
  detail: (userId, groupId, settlementId) => ({
    queryKey: sub(userId, groupId, 'settlement', String(settlementId)),
    queryFn: ({ signal }) => getGroupSettlement(groupId, settlementId, { signal }),
    retry: noClientErrorRetry,
  }),
  position: (userId, groupId, membershipId, positionId) => ({
    queryKey: sub(userId, groupId, 'positions', 'find', String(membershipId), String(positionId)),
    queryFn: ({ signal }) => findPosition(groupId, membershipId, positionId, signal),
    retry: noClientErrorRetry,
  }),
}
