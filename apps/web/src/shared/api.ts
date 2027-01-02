import { forgetAll, release } from './keep'
import { stopKeeping } from './last'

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
  forgetAll()
  release()
  stopKeeping()
  try {
    // Other tabs forget their unsaved work too.
    localStorage.setItem('postdrop-session', 'ended ' + crypto.randomUUID())
  } catch {
    // Other tabs notice on their next request when storage is blocked.
  }
  location.replace('/')
}

// Whether nothing answered, so that a change may or may not have been made.
const lost = 'Can’t reach PostDrop. Check your connection, then try again.'
export const isLost = (e: unknown) => e instanceof Error && e.message === lost

// Sends the browser to sign in again once the session is over.
function guard(res: Response) {
  if (res.status !== 401 || ending) return
  release()
  stopKeeping()
  location.replace(signedOut() ? '/' : '/sign-in?error=session_ended')
}
// For an answer that arrives bit by bit. Fails with the same words as api().
export const stream: typeof fetch = async (input, init) => {
  const res = await fetch(input, init).catch((e) => {
    if (init?.signal?.aborted) throw e
    throw Error(lost)
  })
  guard(res)
  if (res.ok) return res
  const data = await res.json().catch(() => null)
  throw Error(data?.error || 'PostDrop is unavailable. Try again shortly.')
}

export async function api(
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': body instanceof Blob ? body.type : 'application/json',
    },
    body: body instanceof Blob ? body : JSON.stringify(body),
    ...(signal && { signal }),
  }).catch((e) => {
    if (signal?.aborted) throw e
    throw Error(lost)
  })
  guard(res)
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

// How far an upload is. Reading a large file and checking it take a while too.
export type Step = {
  phase: 'reading' | 'sending' | 'checking'
  percent: number
  // About how many seconds are left, once that can be told.
  left?: number
  // Whether the connection broke, and it's about to go on.
  waiting?: boolean
}

const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
async function fingerprint(file: File, signal?: AbortSignal) {
  const hashes: Uint8Array<ArrayBuffer>[] = []
  const partSize = 8388608
  let nextBuf =
    file.size > 0 ? file.slice(0, partSize).arrayBuffer() : undefined
  try {
    for (let i = 0; i < file.size; i += partSize) {
      signal?.throwIfAborted()
      const buf = await nextBuf!
      // Overlap reading the next chunk with hashing the current one.
      nextBuf =
        i + partSize < file.size
          ? file.slice(i + partSize, i + partSize * 2).arrayBuffer()
          : undefined
      hashes.push(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)))
    }
  } finally {
    nextBuf?.catch(() => {})
  }
  const sum = new Uint8Array(
    await crypto.subtle.digest('SHA-256', await new Blob(hashes).arrayBuffer()),
  )
  let out = ''
  for (let i = 0; i < sum.length; i++) out += hex[sum[i]]
  return out
}

// Resolves after a moment, once there's a connection, or when it's canceled.
const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const go = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', go)
      resolve()
    }
    const timer = setTimeout(() => {
      if (navigator.onLine === false)
        addEventListener('online', go, { once: true })
      else go()
    }, ms)
    signal?.addEventListener('abort', go)
  })
// Nothing sent or received for this long means the connection is gone.
const silence = 60000
const put = (
  url: string,
  body: Blob,
  sent: (bytes: number) => void,
  signal?: AbortSignal,
) =>
  new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const stop = () => xhr.abort()
    let timer = setTimeout(stop, silence)
    const over = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
    const fail = () => {
      over()
      reject(Error('Part not sent'))
    }
    signal?.addEventListener('abort', stop)
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => {
      clearTimeout(timer)
      timer = setTimeout(stop, silence)
      sent(e.loaded)
    }
    xhr.onerror = xhr.onabort = fail
    xhr.onload = () => {
      const tag = xhr.getResponseHeader('etag')
      if (xhr.status !== 200 || !tag) return fail()
      over()
      resolve(tag.replace(/^"|"$/g, ''))
    }
    xhr.send(body)
  })

export async function upload(
  file: File,
  report: (step: Step) => void,
  signal?: AbortSignal,
  // How long to wait before each new try of a part.
  waits = [1000, 3000, 8000, 15000],
) {
  report({ phase: 'reading', percent: 0 })
  const print = await fingerprint(file, signal)
  signal?.throwIfAborted()
  const { id, chunk, parts } = await api('/uploads', {
    name: file.name,
    size: file.size,
    fingerprint: print,
  })
  const base = '/uploads/' + id
  const began = Date.now()
  // Without the parts that were there already, which took no time now.
  let fresh = 0
  let percent = 0
  let lastPercent = -1
  let lastWaiting: boolean | undefined
  let lastMinute: number | undefined
  const tell = (at: number, sent: number, waiting?: boolean) => {
    // A part that starts over doesn't move it back.
    percent = Math.max(percent, Math.floor((100 * at) / file.size))
    const time = Date.now() - began
    const left =
      !waiting && sent && time > 3000
        ? ((file.size - at) * time) / sent / 1000
        : undefined
    const minute = left === undefined ? undefined : Math.round(left / 60)
    if (
      !waiting &&
      percent === lastPercent &&
      waiting === lastWaiting &&
      minute === lastMinute
    )
      return
    lastPercent = percent
    lastWaiting = waiting
    lastMinute = minute
    report({
      phase: 'sending',
      percent,
      left,
      waiting,
    })
  }
  for (let start = 0; start < file.size; start += chunk) {
    const part = start / chunk + 1
    const body = file.slice(start, start + chunk)
    for (let n = 0; !parts[part]; n++) {
      signal?.throwIfAborted()
      tell(start, fresh)
      try {
        const { url } = await api(base + '/sign', { part })
        // Sending only notices what is canceled after it began.
        signal?.throwIfAborted()
        const etag = await put(
          url,
          body,
          (sent) => tell(start + sent, fresh + sent),
          signal,
        )
        await api(base + '/ack', { part, etag })
        fresh += body.size
        break
      } catch (e) {
        signal?.throwIfAborted()
        // The server's answer won't change by asking again.
        if ((e as { status?: number }).status! < 500) throw e
        if (n >= waits.length)
          throw Error('Upload interrupted. Select the same file to resume.')
        tell(start, fresh, true)
        await pause(waits[n], signal)
      }
    }
  }
  signal?.throwIfAborted()
  report({ phase: 'checking', percent: 100 })
  return api(base + '/finish', {})
}
