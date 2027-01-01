// For what can wait until the page has nothing else to do. Safari can't tell, so
// it gets a moment instead. Returns a way to call it off.
export function whenIdle(act: () => void) {
  if (!('requestIdleCallback' in window)) {
    const timer = setTimeout(act, 1000)
    return () => clearTimeout(timer)
  }
  const id = requestIdleCallback(act, { timeout: 4000 })
  return () => cancelIdleCallback(id)
}
