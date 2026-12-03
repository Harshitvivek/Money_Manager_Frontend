import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmedSettlementPosition, rememberConfirmedBalance, rememberConfirmedFeed, takeConfirmedBalance, takeConfirmedFeed, visibleExpenseOrigin } from '../src/features/groups/groupMotion.js'

test('shared expense motion requires the exact visible activity source', () => {
  const rect = { left: 10, top: 20, right: 350, bottom: 100, width: 340, height: 80 }
  const source = { expenseId: '9007199254740993', tab: 'activity', element: {
    isConnected: true, classList: { contains: (name) => name === 'group-activity-card' }, getBoundingClientRect: () => rect,
  } }
  const viewport = { width: 390, height: 844 }
  assert.equal(visibleExpenseOrigin(source, '9007199254740993', viewport), rect)
  assert.equal(visibleExpenseOrigin(source, '9007199254740992', viewport), null)
  assert.equal(visibleExpenseOrigin({ ...source, tab: 'expenses' }, source.expenseId, viewport), null)
  assert.equal(visibleExpenseOrigin({ ...source, element: { ...source.element, isConnected: false } }, source.expenseId, viewport), null)
  assert.equal(visibleExpenseOrigin(source, source.expenseId, { width: 300, height: 844 }), null)
  assert.equal(visibleExpenseOrigin(null, source.expenseId, viewport), null)
})

test('only an acknowledged operation and its fresh authoritative event produce one feed effect', () => {
  const operation = { kind: 'group-settlement-respond', action: 'confirm', groupId: '2', settlementId: '9' }
  const ack = { resourceType: 'GROUP_SETTLEMENT', resourceId: '9', receiptId: '7' }
  const event = { source: 2, id: '9007199254740993', resourceId: '9', kind: 'SETTLEMENT', status: 'CONFIRMED' }
  rememberConfirmedFeed('1', { ...operation, action: 'reject' }, ack, 1000)
  assert.equal(takeConfirmedFeed('1', '2', event, 1001, 1001), null)
  rememberConfirmedFeed('1', operation, { ...ack, receiptId: null }, 1000)
  assert.equal(takeConfirmedFeed('1', '2', event, 1001, 1001), null)
  rememberConfirmedFeed('1', operation, ack, 1000)
  assert.equal(takeConfirmedFeed('1', '2', event, 999, 1001), null)
  assert.equal(takeConfirmedFeed('1', '2', { ...event, status: 'PENDING' }, 1001, 1001), null)
  assert.equal(takeConfirmedFeed('1', '2', { ...event, resourceId: '8' }, 1001, 1001), null)
  assert.equal(takeConfirmedFeed('1', '2', event, 1001, 1001), '2:9007199254740993')
  assert.equal(takeConfirmedFeed('1', '2', event, 1002, 1002), null)
  rememberConfirmedFeed('1', { kind: 'group-expense-create', groupId: '2' }, { resourceType: 'GROUP_EXPENSE', resourceId: '4' }, 1000)
  assert.equal(takeConfirmedFeed('1', '2', { source: 1, id: '6', resourceId: '4', kind: 'CREATED', status: 'POSTED' }, 1001, 1001), '1:6')
  rememberConfirmedFeed('1', operation, ack, 1000)
  assert.equal(takeConfirmedFeed('1', '2', event, 70001, 70001), null)
})

test('a receipt acknowledgement and fresh matching balance are required for one tint', () => {
  const operation = { kind: 'group-settlement-respond', action: 'confirm', settlementId: '4' }
  const ack = { resourceType: 'GROUP_SETTLEMENT', resourceId: '4', receiptId: '5' }
  const settlement = { id: '4', positionId: '9007199254740993' }
  assert.equal(confirmedSettlementPosition(operation, ack, settlement), settlement.positionId)
  assert.equal(confirmedSettlementPosition({ ...operation, action: 'reject' }, ack, settlement), null)
  assert.equal(confirmedSettlementPosition(operation, { ...ack, receiptId: null }, settlement), null)
  assert.equal(confirmedSettlementPosition(operation, { ...ack, resourceId: '9' }, settlement), null)
  rememberConfirmedBalance('1', '2', settlement.positionId, 2, 1000)
  assert.equal(takeConfirmedBalance('1', '2', [{ ...settlement, revision: 3 }], 999, 1001), null)
  assert.equal(takeConfirmedBalance('1', '2', [{ ...settlement, revision: 2 }], 1001, 1002), null)
  assert.equal(takeConfirmedBalance('1', '2', [{ positionId: '9007199254740992', revision: 3 }], 1001, 1002), null)
  assert.equal(takeConfirmedBalance('1', '2', [{ ...settlement, revision: 3 }], 1001, 1002), settlement.positionId)
  assert.equal(takeConfirmedBalance('1', '2', [{ ...settlement, revision: 3 }], 1001, 1002), null)
  rememberConfirmedBalance('1', '2', settlement.positionId, 2, 1000)
  assert.equal(takeConfirmedBalance('1', '2', [{ ...settlement, revision: 3 }], 70001, 70001), null)
})
