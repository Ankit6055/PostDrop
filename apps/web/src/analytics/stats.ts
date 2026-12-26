import { useEffect, useState } from 'react'
import { api } from '../shared/api'
import type { Extra, Failure } from './metrics'

// Answers stay for as long as the page is open, so going back is instant.
const kept = new Map<string, { at: number; data: unknown }>()
const isFresh = (path: string) =>
  Date.now() - (kept.get(path)?.at ?? 0) < 15 * 60000
export function useStats<T>(account: string, days: string, rest = '') {
  const path = `/analytics/${account}${rest}?days=${days}`
  const [, redraw] = useState(0)
  const [failed, fail] = useState<{ path: string; error: Failure }>()
  const [tries, again] = useState(0)
  const [last, setLast] = useState<{ account: string; path: string }>()
  useEffect(() => {
    let left = false
    const settle = () => {
      if (left) return
      setLast({ account, path })
      redraw((n) => n + 1)
    }
    if (isFresh(path)) {
      settle()
      return
    }
    fail(undefined)
    api(path).then(
      (data) => {
        kept.set(path, { at: Date.now(), data })
        settle()
      },
      (error) => left || fail({ path, error }),
    )
    return () => {
      left = true
    }
  }, [account, path, tries])
  // Another period of the same account stays up until its answer is in.
  const shown = kept.has(path)
    ? path
    : last?.account === account
      ? last.path
      : path
  return {
    data: kept.get(shown)?.data as (T & Extra) | undefined,
    // Only while there's something newer on its way.
    waiting: shown !== path && failed?.path !== path,
    error: failed?.path === path ? failed.error : undefined,
    retry: () => {
      // Older numbers may have come with a problem, so ask for them again.
      const old = kept.get(path)
      if (old) old.at = 0
      again((n) => n + 1)
    },
  }
}
