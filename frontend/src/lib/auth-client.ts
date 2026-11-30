import { createAuthClient } from 'better-auth/client'

// The API is served from the same origin (/api/auth), so no baseURL is needed:
// in production postdrop-web forwards /api/* to postdrop-api, and in dev Vite
// proxies /api to `wrangler dev`.
export const authClient = createAuthClient()
