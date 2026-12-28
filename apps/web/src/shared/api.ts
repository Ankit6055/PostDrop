import { forget, release } from './keep'

let ending = false
// Another tab may have signed out on purpose, rather than the session expiring.
function signedOut() {
  try {
    return localStorage.getItem('postdrop-session')?.startsWith('ended')
  } catch {
    return false
  }
}
// Resolves to an error message, or loads the home page once the session is over,
// so that nothing from it survives here or in other tabs.
export async function endSession(end: () => Promise<string | undefined>) {
  ending = true
  const failure = await end()
  if (failure) {
    ending = false
    return failure
  }
  forget()
  release()
  try {
    // Other tabs forget their unsaved work too.
    localStorage.setItem('postdrop-session', 'ended ' + crypto.randomUUID())
  } catch {
    // Other tabs notice on their next request when storage is blocked.
  }
  location.replace('/')
}

export async function api(
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': body instanceof Blob ? body.type : 'application/json',
    },
    body: body instanceof Blob ? body : JSON.stringify(body),
  }).catch(() => {
    throw Error('Can’t reach PostDrop. Check your connection, then try again.')
  })
  if (res.status === 401 && !ending) {
    release()
    location.replace(signedOut() ? '/' : '/sign-in?error=session_ended')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || data === null)
    throw Object.assign(
      Error(data?.error || 'PostDrop is unavailable. Try again shortly.'),
      { status: res.status, code: data?.code },
    )
  return data
}

// For what the page asks by itself. A connection often drops for a moment, such
// as when a computer wakes up, so it only fails after about 14 seconds.
export async function patiently<T>(ask: () => Promise<T>) {
  for (const wait of [2000, 4000, 8000]) {
    try {
      return await ask()
    } catch (e) {
      const { status = 500 } = e as { status?: number }
      if (status < 500) throw e
    }
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
  return ask()
}

async function fingerprint(file: File) {
  const hashes = []
  for (let i = 0; i < file.size; i += 8388608) {
    hashes.push(
      new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          await file.slice(i, i + 8388608).arrayBuffer(),
        ),
      ),
    )
  }
  const sum = await crypto.subtle.digest(
    'SHA-256',
    await new Blob(hashes).arrayBuffer(),
  )
  return Array.from(new Uint8Array(sum), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
}

export async function upload(file: File, report: (n: number) => void) {
  const { id, chunk, parts } = await api('/uploads', {
    name: file.name,
    size: file.size,
    fingerprint: await fingerprint(file),
  })
  const base = '/uploads/' + id
  for (let start = 0; start < file.size; start += chunk) {
    const part = start / chunk + 1
    if (parts[part]) continue
    const { url } = await api(base + '/sign', { part })
    const etag = await new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', url)
      xhr.upload.onprogress = (e) =>
        report(Math.floor((100 * (start + e.loaded)) / file.size))
      const fail = () =>
        reject(Error('Upload interrupted. Select the same file to resume.'))
      xhr.onerror = fail
      xhr.onload = () => {
        const tag = xhr.getResponseHeader('etag')
        if (xhr.status !== 200 || !tag) return fail()
        resolve(tag.replace(/^"|"$/g, ''))
      }
      xhr.send(file.slice(start, start + chunk))
    })
    await api(base + '/ack', { part, etag })
  }
  report(100)
  return api(base + '/finish', {})
}
