let sequence = 0
let pending = null

function measureButton(button) {
  if (!button?.isConnected || typeof button.getBoundingClientRect !== 'function') return null
  const bounds = button.getBoundingClientRect()
  if (!bounds) return null
  const { left, top, width, height } = bounds
  if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  // Bounds and the root snapshot share layout-viewport coordinates, even when the keyboard pans the visible area.
  const viewport = window.visualViewport
  const x = viewport?.offsetLeft ?? 0
  const y = viewport?.offsetTop ?? 0
  const right = x + (viewport?.width ?? window.innerWidth)
  const bottom = y + (viewport?.height ?? window.innerHeight)
  if (left + width <= x || top + height <= y || left >= right || top >= bottom) return null
  const { borderRadius, backgroundColor, visibility } = window.getComputedStyle(button)
  if (visibility === 'hidden') return null
  return { left, top, width, height, borderRadius, backgroundColor }
}

export function prepareDashboardHandoff(destination, button) {
  pending = null
  const path = destination.split('?')[0].replace(/\/+$/, '') || '/'
  if (path !== '/dashboard' || typeof window.document.startViewTransition !== 'function'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  const bounds = measureButton(button)
  if (!bounds) return null
  const token = ++sequence
  pending = { token, bounds }
  return token
}

export function updateDashboardHandoff(token, button) {
  if (pending && pending.token === token) pending.bounds = measureButton(button)
}

export function takeDashboardHandoff(token, navigationType) {
  if (!pending || navigationType !== 'REPLACE' || pending.token !== token) return null
  const handoff = pending
  pending = null
  return handoff.bounds
}

export function clearDashboardHandoff(token) {
  if (token === undefined || pending?.token === token) pending = null
}
