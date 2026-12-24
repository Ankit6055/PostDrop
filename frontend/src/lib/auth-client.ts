import { createAuthClient } from 'better-auth/client'

// The API is served from the same origin (/api/auth), so no baseURL is needed:
// in production postdrop-web forwards /api/* to postdrop-api, and in dev Vite
// proxies /api to `wrangler dev`.
export const authClient = createAuthClient({
  // Looked up on every call, so that worst.ts can stand in during development.
  fetchOptions: { customFetchImpl: (...args) => fetch(...args) },
})
