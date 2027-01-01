import { useEffect } from 'react'

// Keeps the screen on for as long as it's needed. Once it goes dark, a phone
// stops what the page is doing.
export function useAwake(needed: boolean) {
  useEffect(() => {
    if (!needed || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let over = false
    // The browser takes it back whenever the page is out of sight.
    const hold = () => {
      if (document.hidden) return
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (over) void next.release()
          else lock = next
        },
        // Not when the battery is low, for example.
        () => {},
      )
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [needed])
}
