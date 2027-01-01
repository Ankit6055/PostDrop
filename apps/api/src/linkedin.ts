// What every request to LinkedIn has in common.
export const api = 'https://api.linkedin.com/rest/'
export const headersFor = (e: CloudflareBindings) => ({
  // A month, as in 202611. LinkedIn ends each one about a year later.
  'LinkedIn-Version': e.LI_VERSION!,
  'X-Restli-Protocol-Version': '2.0.0',
})
export const postUrn = /^urn:li:(share|ugcPost):\d{1,30}$/
export const linkTo = (urn: string) =>
  'https://www.linkedin.com/feed/update/' + urn + '/'
// An old version, or keys that LinkedIn doesn't take. Nothing a creator can fix.
export const misused = (r: Response, error?: { error?: unknown }) =>
  r.status === 426 ||
  ['invalid_client', 'unauthorized_client', 'invalid_redirect_uri'].includes(
    String(error?.error),
  )
