export async function api(
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.status === 401) location.reload()
  const data = await res.json().catch(() => null)
  if (!res.ok || data === null)
    throw Error(data?.error || 'PostDrop is unavailable. Try again shortly.')
  return data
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
