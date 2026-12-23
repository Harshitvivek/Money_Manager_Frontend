import test from 'node:test'
import assert from 'node:assert/strict'
import { clearDashboardHandoff, prepareDashboardHandoff, takeDashboardHandoff, updateDashboardHandoff } from './signInHandoff.js'

const geometry = { left: 80, top: 220, width: 240, height: 48, borderRadius: '12px', backgroundColor: 'rgb(22, 117, 87)' }
const button = { isConnected: true, getBoundingClientRect: () => geometry }

test.beforeEach(() => {
  globalThis.window = {
    document: { startViewTransition() {} },
    innerWidth: 375, innerHeight: 800,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => geometry,
  }
})
test.afterEach(() => { delete globalThis.window })

test('dashboard handoff carries a snapshot once through replacement navigation', () => {
  const { left, top, width, height } = geometry
  const bounds = { left, top, width, height }
  const token = prepareDashboardHandoff('/dashboard?view=month', { ...button, getBoundingClientRect: () => bounds })
  bounds.top = 0
  assert.equal(takeDashboardHandoff(token, 'POP'), null)
  assert.deepEqual(takeDashboardHandoff(token, 'REPLACE'), geometry)
  assert.equal(takeDashboardHandoff(token, 'REPLACE'), null)
  assert.equal(takeDashboardHandoff(undefined, 'REPLACE'), null)
})

test('other destinations and invalid button bounds do not start a reveal', () => {
  const token = prepareDashboardHandoff('/dashboard', button)
  assert.equal(prepareDashboardHandoff('/settings', button), null)
  assert.equal(takeDashboardHandoff(token, 'REPLACE'), null)
  for (const changes of [{ width: 0 }, { top: NaN }, { left: -320 }, { top: 800 }]) {
    assert.equal(prepareDashboardHandoff('/dashboard', { ...button, getBoundingClientRect: () => ({ ...geometry, ...changes }) }), null)
  }
  assert.equal(prepareDashboardHandoff('/dashboard', null), null)
  assert.equal(prepareDashboardHandoff('/dashboard', { ...button, getBoundingClientRect: () => null }), null)
  assert.equal(prepareDashboardHandoff('/dashboard', { ...button, isConnected: false }), null)
})

test('viewport changes update the visible origin without adding page scroll or subtracting keyboard pan', () => {
  window.scrollY = 340
  window.visualViewport = { offsetTop: 300, offsetLeft: 0, width: 375, height: 400 }
  assert.equal(prepareDashboardHandoff('/dashboard', button), null)
  window.visualViewport.offsetTop = 180
  const token = prepareDashboardHandoff('/dashboard', button)
  window.visualViewport = { offsetTop: 0, offsetLeft: 0, width: 375, height: 800 }
  const final = { ...geometry, top: 450.25 }
  updateDashboardHandoff(token, { ...button, getBoundingClientRect: () => final })
  assert.deepEqual(takeDashboardHandoff(token, 'REPLACE'), final)
})

test('unsupported and reduced-motion sign-ins bypass measurement and discard stale geometry', () => {
  const token = prepareDashboardHandoff('/dashboard', button)
  const unmeasured = { isConnected: true, getBoundingClientRect: () => assert.fail('unexpected measurement') }
  window.matchMedia = () => ({ matches: true })
  assert.equal(prepareDashboardHandoff('/dashboard', unmeasured), null)
  assert.equal(takeDashboardHandoff(token, 'REPLACE'), null)
  window.matchMedia = () => ({ matches: false })
  delete window.document.startViewTransition
  assert.equal(prepareDashboardHandoff('/dashboard', unmeasured), null)
})

test('a cancelled handoff cannot play on a later visit', () => {
  const token = prepareDashboardHandoff('/dashboard/', button)
  clearDashboardHandoff()
  assert.equal(takeDashboardHandoff(token, 'REPLACE'), null)
})
