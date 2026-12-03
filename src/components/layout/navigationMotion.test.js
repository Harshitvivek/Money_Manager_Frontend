import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { shouldFadeNavigation } from './navigationMotion.js'

test('only page changes fade, not the group expense sheet transition', () => {
  assert.equal(shouldFadeNavigation('/groups/1', '/groups/1'), false)
  assert.equal(shouldFadeNavigation('/groups/1', '/groups/1/expenses/new'), false)
  assert.equal(shouldFadeNavigation('/groups/1/expenses/new', '/groups/1'), false)
  assert.equal(shouldFadeNavigation('/groups/1', '/groups/2'), true)
  assert.equal(shouldFadeNavigation('/groups/1/expenses/7', '/groups/1'), true)
  assert.equal(shouldFadeNavigation('/dashboard', '/transactions'), true)
})
