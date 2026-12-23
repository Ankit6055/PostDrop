import { PlatformIcon } from './brand'
import { useState } from 'react'
import { api } from './api'
export type Platform = 'instagram' | 'youtube'
export type Account = {
  provider: Platform
  label: string
  external: string
  expires: number
  problem?: string
}
export type Accounts = {
  mode: string
  accounts: Account[]
  pending: (Account & { id: string })[]
}
export const platforms: Platform[] = ['instagram', 'youtube']
export function Connections({
  data,
  refresh,
}: {
  data: Accounts
  refresh: () => Promise<void>
}) {
  const [busy, set] = useState(false),
    [error, say] = useState(
      location.search.includes('connection=failed')
        ? 'Reconnect with a Creator or Business account or an owned YouTube channel. Allow all requested permissions.'
        : '',
    )
  async function act(path: string, body = {}, method = 'POST') {
    set(true)
    say('')
    try {
      const { url } = await api(path, body, method)
      if (url) location.assign(url)
      else await refresh()
    } catch (e) {
      say((e as Error).message)
    } finally {
      set(false)
    }
  }
  return (
    <div id="connections" className="panel">
      {data.mode === 'demo' && (
        <p>
          Demo — no live publishing. These connect sample accounts, and nothing
          is posted.
        </p>
      )}
      {platforms.map((p) => {
        const a = data.accounts.find((a) => a.provider === p)
        return (
          <div key={p} className="bar">
            <span>
              <PlatformIcon name={p} />
              {p === 'instagram' ? 'Instagram' : 'YouTube'}{' '}
              {a && (
                <b>
                  {a.label} ({a.external})
                </b>
              )}
              {a &&
                (a.problem || (p === 'instagram' && a.expires < Date.now())) &&
                ' · Permission expired. Reconnect.'}
            </span>
            <div>
              <button disabled={busy} onClick={() => act('/connect/' + p)}>
                {a ? 'Reconnect' : 'Connect'} {p}
              </button>{' '}
              {a && (
                <button
                  disabled={busy}
                  onClick={() => act('/connect/' + p, undefined, 'DELETE')}
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>
        )
      })}
      {data.pending.map((a) => (
        <div key={a.id} className="bar pending">
          <span>
            Use {a.label} ({a.external}) for {a.provider}?
          </span>
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('/confirm', { id: a.id })}
          >
            Confirm connection
          </button>
        </div>
      ))}
      <span role="alert">{error}</span>
    </div>
  )
}
