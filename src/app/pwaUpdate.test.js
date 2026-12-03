import test from 'node:test'
import assert from 'node:assert/strict'
import { hasUnsavedFinancialForm } from './pwaUpdate.js'

test('pauses service-worker updates while a financial form has unsaved changes', () => {
  assert.equal(hasUnsavedFinancialForm([
    { dataset: { financialForm: 'true', dirty: 'false' }, closest: () => null },
    { dataset: { financialForm: 'true', dirty: 'true' }, closest: () => null },
  ]), true)
  assert.equal(hasUnsavedFinancialForm([
    { dataset: { financialForm: 'true', dirty: 'false' }, closest: () => null },
    { dataset: { financialForm: 'false', dirty: 'true' }, closest: () => null },
  ]), false)
  assert.equal(hasUnsavedFinancialForm([
    { dataset: { financialForm: 'true', dirty: 'true' }, closest: () => ({}) },
  ]), false)
})
