export function shouldFadeNavigation(previous, next) {
  if (previous === next) return false
  const workspace = /^\/groups\/([1-9]\d*)\/?$/
  const create = /^\/groups\/([1-9]\d*)\/expenses\/new\/?$/
  const previousGroup = previous.match(workspace) || previous.match(create)
  const nextGroup = next.match(workspace) || next.match(create)
  return !(previousGroup && nextGroup && previousGroup[1] === nextGroup[1])
}
