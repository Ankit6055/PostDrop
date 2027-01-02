export * from './auth-schema'
import {
  sqliteTable,
  text,
  integer,
  index,
  primaryKey,
  real,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'
import { user } from './auth-schema'
const owned = () => ({
  id: text().primaryKey(),
  owner: text()
    .notNull()
    .references(() => user.id),
  updated: integer().notNull(),
})
export const assets = sqliteTable(
  'media_assets',
  {
    ...owned(),
    name: text().notNull(),
    size: integer().notNull(),
    upload: text().notNull(),
    fingerprint: text().notNull(),
    status: text().notNull(),
    parts: text().notNull().default('{}'),
    info: text(),
  },
  (t) => [
    index('asset_owner').on(t.owner, t.fingerprint),
    index('asset_owner_active')
      .on(t.owner, t.size)
      .where(sql`status!='removed'`),
    index('stored_assets')
      .on(t.updated)
      .where(sql`status!='removed'`),
  ],
)
export const posts = sqliteTable(
  'posts',
  {
    ...owned(),
    draft: text().notNull(),
    original: text()
      .notNull()
      .references(() => assets.id),
    alternate: text().references(() => assets.id),
    // Publishing history still points at a deleted draft, so the row stays.
    deleted: integer(),
  },
  (t) => [
    index('post_owner').on(t.owner, t.updated),
    index('post_owner_active')
      .on(t.owner, t.updated)
      .where(sql`deleted IS NULL`),
    // Cleanup asks which videos are still in use.
    index('post_original').on(t.original),
    index('post_alternate').on(t.alternate),
  ],
)
const identity = () => ({
  ...owned(),
  provider: text().notNull(),
  mode: text().notNull(),
  external: text().notNull(),
  label: text().notNull(),
  // The Google account a channel was connected with. Empty when Google gave no
  // real one, and missing for Instagram and for channels connected before this.
  email: text(),
  secret: text().notNull(),
  expires: integer().notNull(),
  // Whether the creator also let PostDrop read this account's statistics.
  insights: integer(),
  // What else the creator allowed on YouTube, as in 'manage revenue'.
  extras: text(),
})
export const connections = sqliteTable(
  'connected_accounts',
  {
    ...identity(),
    problem: text(),
    // Last time the provider confirmed this account.
    checked: integer(),
    // Last time a renewal was tried, so one that fails can't block the others.
    attempted: integer(),
  },
  (t) => [
    uniqueIndex('connected_identity').on(
      t.owner,
      t.mode,
      t.provider,
      t.external,
    ),
    index('connected_provider').on(t.mode, t.provider, t.external),
    index('connected_insights')
      .on(t.mode, t.provider, t.insights)
      .where(sql`problem IS NULL`),
  ],
)
// The last answer from Instagram or YouTube, so opening a page again is quick.
// It goes when the account does.
export const insights = sqliteTable(
  'account_insights',
  {
    account: text()
      .notNull()
      .references(() => connections.id, { onDelete: 'cascade' }),
    // What was asked, as in 'overview:30'.
    kind: text().notNull(),
    at: integer().notNull(),
    data: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.account, t.kind] }),
    index('old_insights').on(t.at),
    index('insights_kind_at').on(t.kind, t.at, t.account),
  ],
)
// YouTube prepares how often thumbnails were seen as one file a day. This is the
// order for those files, and how far they were read.
export const reachOrders = sqliteTable('reach_orders', {
  account: text()
    .primaryKey()
    .references(() => connections.id, { onDelete: 'cascade' }),
  // YouTube's own name for the order, once there is one.
  job: text(),
  // When YouTube made the last file that was read.
  seen: text(),
  attempted: integer().notNull(),
})
// What those files say about each video, as YouTube gives it.
export const reachDays = sqliteTable(
  'reach_days',
  {
    account: text()
      .notNull()
      .references(() => connections.id, { onDelete: 'cascade' }),
    // As YYYY-MM-DD.
    day: text().notNull(),
    video: text().notNull(),
    impressions: integer().notNull(),
    // How many of a hundred led to a view.
    rate: real(),
  },
  (t) => [
    primaryKey({ columns: [t.account, t.video, t.day] }),
    index('reach_by_day').on(t.day, t.account),
  ],
)
// How a post grew, as the platforms only tell what it has at the moment. A row
// without numbers says that they were asked for in vain.
export const readings = sqliteTable(
  'post_readings',
  {
    account: text()
      .notNull()
      .references(() => connections.id, { onDelete: 'cascade' }),
    // The platform's own name for the post.
    post: text().notNull(),
    at: integer().notNull(),
    views: integer(),
    likes: integer(),
    comments: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.account, t.post, t.at] }),
    index('old_readings').on(t.at),
  ],
)
// What each creator used of the YouTube quota that everyone shares, by Pacific
// day. Uploads have an allowance of their own.
export const quotaDays = sqliteTable(
  'youtube_quota',
  {
    // As YYYY-MM-DD.
    day: text().notNull(),
    owner: text().notNull(),
    used: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.owner] })],
)
export const grants = sqliteTable(
  'oauth_grants',
  {
    ...identity(),
    session: text().notNull(),
    stage: text().notNull(),
    // The connected account being renewed, unless another one is being added.
    account: text(),
  },
  (t) => [
    index('grant_owner').on(t.owner, t.mode, t.session, t.stage, t.updated),
    index('grant_updated').on(t.updated),
  ],
)
// Google consents that were given up here and still have to be ended there. They
// outlive the account and the user, so nothing refers to either.
export const revocations = sqliteTable(
  'revocations',
  {
    id: text().primaryKey(),
    owner: text().notNull(),
    external: text().notNull(),
    secret: text().notNull(),
    created: integer().notNull(),
    attempted: integer(),
  },
  (t) => [
    index('revocation_owner').on(t.owner),
    index('revocation_external').on(t.external),
    index('revocation_created').on(t.created),
  ],
)
// How many uploads were started on YouTube each Pacific day, by everyone
// together. Kept apart from the jobs, since one job can start several.
export const uploadDays = sqliteTable('youtube_uploads', {
  // As YYYY-MM-DD.
  day: text().primaryKey(),
  used: integer().notNull(),
})
// What a creator wants the assistant to know for every post.
export const memories = sqliteTable(
  'memories',
  {
    ...owned(),
    text: text().notNull(),
  },
  (t) => [index('memory_owner').on(t.owner, t.updated)],
)
// How many messages each creator sent the assistant, by UTC day.
export const assistantDays = sqliteTable(
  'assistant_days',
  {
    // As YYYY-MM-DD.
    day: text().notNull(),
    owner: text().notNull(),
    used: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.owner] })],
)
export const jobs = sqliteTable(
  'publish_jobs',
  {
    ...owned(),
    post: text()
      .notNull()
      .references(() => posts.id),
    asset: text()
      .notNull()
      .references(() => assets.id),
    provider: text().notNull(),
    mode: text().notNull(),
    external: text().notNull(),
    label: text().notNull(),
    metadata: text().notNull(),
    status: text().notNull(),
    checkpoint: text().notNull().default('{}'),
    reason: text(),
    // What lets a job that needs attention continue: 'reconnect' or 'resume'.
    fix: text(),
    link: text(),
    remote: text(),
    version: integer().notNull().default(1),
    due: integer().notNull(),
    started: integer(),
    dispatched: integer(),
    tries: integer().notNull().default(0),
    // When the job's account stopped being connected.
    detached: integer(),
  },
  (t) => [
    // Erased jobs no longer name their channel, so any number may remain.
    uniqueIndex('destination')
      .on(t.post, t.provider, t.mode, t.external)
      .where(sql`external != ''`),
    index('due_jobs').on(t.status, t.due),
    index('job_owner').on(t.owner, t.mode, t.updated),
    index('job_post').on(t.post),
    index('job_asset').on(t.asset),
    // Counts a day's posts across all creators.
    index('job_days').on(t.mode, t.provider, t.due),
    index('job_owner_due').on(t.owner, t.mode, t.due),
    index('job_owner_daily')
      .on(t.owner, t.mode, t.provider, t.due)
      .where(sql`status!='canceled'`),
    index('job_external_daily')
      .on(t.mode, t.provider, t.external, t.due)
      .where(sql`status!='canceled'`),
    index('job_due_active')
      .on(t.mode, t.due)
      .where(sql`status IN ('scheduled','uploading','processing')`),
    index('job_active')
      .on(t.owner, t.status)
      .where(sql`status NOT IN ('published','canceled')`),
    index('job_detached')
      .on(t.detached)
      .where(sql`detached IS NOT NULL`),
    index('job_account_published')
      .on(t.owner, t.mode, t.provider, t.external, t.due)
      .where(sql`status='published' AND remote IS NOT NULL`),
  ],
)
export const attempts = sqliteTable(
  'publish_attempts',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    job: text()
      .notNull()
      .references(() => jobs.id),
    version: integer().notNull(),
    at: integer().notNull(),
    status: text().notNull(),
    reason: text(),
  },
  (t) => [
    index('job_attempts').on(t.job, t.at),
    index('attempt_status_at').on(t.status, t.at, t.job),
    index('attempt_job_id').on(t.job, t.id),
  ],
)
