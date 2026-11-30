import { defineConfig } from 'drizzle-kit'

// Generates SQL migrations into ./drizzle, which wrangler applies to D1
// (see "migrations_dir" in wrangler.jsonc and the db:migrate:* scripts).
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
})
