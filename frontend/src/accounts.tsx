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
    <div id="connections">
      {data.mode === 'demo' && (
        <p className="note">
          Demo — no live publishing. These connect sample accounts, and nothing
          is posted.
        </p>
      )}
      <div className="card list">
        {platforms.map((p) => {
          const a = data.accounts.find((a) => a.provider === p)
          return (
            <div key={p} className="bar">
              <span>
                <PlatformIcon name={p} />
                <span>
                  <b>{p === 'instagram' ? 'Instagram' : 'YouTube'}</b>
                  <small className="meta">
                    {a ? (
                      <>
                        <span>{a.label}</span>
                        <span>{a.external}</span>
                      </>
                    ) : (
                      'Not connected'
                    )}
                  </small>
                  {a &&
                    (a.problem ||
                      (p === 'instagram' && a.expires < Date.now())) && (
                      <small className="error">
                        Permission expired. Reconnect.
                      </small>
                    )}
                </span>
              </span>
              <div>
                <button
                  className="secondary"
                  disabled={busy}
                  aria-label={(a ? 'Reconnect ' : 'Connect ') + p}
                  onClick={() => act('/connect/' + p)}
                >
                  {a ? 'Reconnect' : 'Connect'}
                </button>
                {a && (
                  <button
                    className="quiet"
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
      </div>
      <span role="alert">{error}</span>
    </div>
  )
}
