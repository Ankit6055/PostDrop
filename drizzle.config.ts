import { defineConfig } from 'drizzle-kit'

// Generates SQL migrations into ./apps/api/migrations, which wrangler applies to D1
// (see "migrations_dir" in wrangler.jsonc and the db:migrate:* scripts).
export default defineConfig({
  schema: './apps/api/src/db/schema.ts',
  out: './apps/api/migrations',
  dialect: 'sqlite',
})
