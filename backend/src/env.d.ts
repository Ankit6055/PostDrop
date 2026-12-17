interface CloudflareBindings {
  MEDIA: R2Bucket
  LOCAL_UPLOAD?: string
  R2_ACCOUNT_ID?: string
  R2_ACCESS_KEY_ID?: string
  R2_SECRET_ACCESS_KEY?: string
}
interface CloudflareBindings {
  MODE?: string
  TOKEN_KEY?: string
  IG_CLIENT_ID?: string
  IG_CLIENT_SECRET?: string
  IG_VERSION?: string
  YT_CLIENT_ID?: string
  YT_CLIENT_SECRET?: string
}
interface CloudflareBindings {
  ALLOW_PUBLISH?: string
}
interface CloudflareBindings {
  PUBLISH: Workflow<{ id: string; version: number; due: number }>
}
