import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/schema.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? 'postgres://costume:costume@localhost:5432/costume',
  },
  // Emitted SQL is committed and reviewed by hand. `drizzle-kit push` is
  // deliberately not wired up: it diffs against a live database and applies
  // changes without producing a file anybody reads.
  strict: true,
  verbose: true,
});
