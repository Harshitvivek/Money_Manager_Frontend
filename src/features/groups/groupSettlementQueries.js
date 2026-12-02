import { getGroupSettlement, listGroupSettlements } from '../../api/groupSettlement.api.js'
import { getGroupPosition, listPaymentDecisions, listPositionActivity } from '../../api/groupExpense.api.js'
import { groupKeys, pageSize } from './groupRules.js'

const sub = (userId, groupId, name, ...rest) => [...groupKeys.group(userId, groupId), name, ...rest]
const noClientErrorRetry = (count, error) => !(error?.status >= 400 && error?.status < 500) && count < 2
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
    queryFn: ({ signal }) => getGroupPosition(groupId, positionId, { signal }),
    retry: noClientErrorRetry,
  }),
  positionActivity: (userId, groupId, positionId, page) => ({
    queryKey: sub(userId, groupId, 'position-activity', String(positionId), page),
    queryFn: ({ signal }) => listPositionActivity(groupId, positionId, { page, signal }),
    retry: noClientErrorRetry,
  }),
  decisions: (userId, groupId, page = 0) => ({
    queryKey: sub(userId, groupId, 'payment-decisions', page),
    queryFn: ({ signal }) => listPaymentDecisions(groupId, { page, signal }),
    retry: noClientErrorRetry,
  }),
}
