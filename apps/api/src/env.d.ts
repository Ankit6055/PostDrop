// Live secrets are intentionally absent from Wrangler's local type generation.
interface CloudflareBindings {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  R2_ACCOUNT_ID?: string
  R2_ACCESS_KEY_ID?: string
  R2_SECRET_ACCESS_KEY?: string
  TOKEN_KEY?: string
  IG_CLIENT_ID?: string
  IG_CLIENT_SECRET?: string
  IG_CONFIG_ID?: string
  IG_VERSION?: string
  YT_CLIENT_ID?: string
  YT_CLIENT_SECRET?: string
  LI_CLIENT_ID?: string
  LI_CLIENT_SECRET?: string
  LI_VERSION?: string
  LI_ANALYTICS?: string
  ALLOW_PUBLISH?: string
  YT_DAILY_UPLOADS?: string
  LIMITER?: RateLimit
}
