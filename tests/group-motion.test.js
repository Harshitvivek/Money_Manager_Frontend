import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmedNewEntries, confirmedSettlementPosition, rememberConfirmedBalance, takeConfirmedBalance } from '../src/features/groups/groupMotion.js'

test('only newly requested, confirmed feed entries animate', () => {
  const old = { source: 1, id: '1', kind: 'CREATED' }
  const expense = { source: 1, id: '2', kind: 'CREATED' }
  const pending = { source: 2, id: '3', kind: 'SETTLEMENT', status: 'PENDING' }
  const confirmed = { source: 2, id: '4', kind: 'SETTLEMENT', status: 'CONFIRMED' }
  assert.deepEqual(confirmedNewEntries([old], [confirmed, pending, expense, old]), ['2:4', '1:2'])
  assert.deepEqual(confirmedNewEntries([old], [expense]), [])
  assert.deepEqual(confirmedNewEntries([old], [old]), [])
})

test('a receipt acknowledgement and fresh matching balance are required for one tint', () => {
  const operation = { kind: 'group-settlement-respond', action: 'confirm', settlementId: '4' }
  const ack = { resourceType: 'GROUP_SETTLEMENT', resourceId: '4', receiptId: '5' }
  const settlement = { id: '4', positionId: '9007199254740993' }
  assert.equal(confirmedSettlementPosition(operation, ack, settlement), settlement.positionId)
  assert.equal(confirmedSettlementPosition({ ...operation, action: 'reject' }, ack, settlement), null)
  assert.equal(confirmedSettlementPosition(operation, { ...ack, receiptId: null }, settlement), null)
  assert.equal(confirmedSettlementPosition(operation, { ...ack, resourceId: '9' }, settlement), null)
  rememberConfirmedBalance('1', '2', settlement.positionId, 1000)
  assert.equal(takeConfirmedBalance('1', '2', [settlement], 1000, 1001), null)
  assert.equal(takeConfirmedBalance('1', '2', [{ positionId: '9007199254740992' }], 1001, 1002), null)
  assert.equal(takeConfirmedBalance('1', '2', [settlement], 1001, 1002), settlement.positionId)
  assert.equal(takeConfirmedBalance('1', '2', [settlement], 1001, 1002), null)
  rememberConfirmedBalance('1', '2', settlement.positionId, 1000)
  assert.equal(takeConfirmedBalance('1', '2', [settlement], 70001, 70001), null)
})
