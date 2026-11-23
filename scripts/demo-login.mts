/**
 * A SIGN-IN FOR THE DEMO STUDIO — so a person can open Costume AI with every screen filled.
 *
 *     DATABASE_URL=… DEMO_EMAIL=… DEMO_PASSWORD=… pnpm demo:login
 *
 * `pnpm dev --demo` fills the development studio with sample data a person
 * could plausibly have entered, and marks it `source = 'demo'` so every screen
 * says so. Locally its owner signs in with the development button; a deployed
 * site has no such button (`DEV_LOGIN` refuses production,
 * apps/web/instrumentation.ts). This gives the studio a sign-in of its own, in
 * three idempotent steps:
 *
 *   1. the development studio, its owner and first production, when missing
 *      (scripts/seed.mts);
 *   2. the sample data, when missing (scripts/seed-demo.mts: each tier checks
 *      what is already there and never adds it twice);
 *   3. a DEMO ACCOUNT — DEMO_EMAIL, confirmed, a designer, an admin of the demo
 *      studio — with its password set to DEMO_PASSWORD through
 *      `app.auth_set_password` (0123), hashed exactly as the API hashes one
 *      (`hashPassword`, apps/api/src/auth/credential.ts). Run again with a new
 *      DEMO_PASSWORD to change it.
 *
 * The development user is left exactly as the seed made it: the seed finds
 * that user by its email, and a renamed one would collide with itself.
 *
 * ── IT WAITS FOR THE REAL OWNER ──
 *
 * While no account has a password, the API signs in the configured bootstrap
 * owner (AUTH_EMAIL / AUTH_PASSWORD_HASH) and makes them the platform admin —
 * once (apps/api/src/routes/auth.ts). A password made here first would close
 * that window, and the real owner could never claim the site. So this refuses
 * while no account has a password, unless DEMO_FIRST=1 says the database has no
 * bootstrap owner to wait for (a development database).
 *
 * It also refuses an email that belongs to an account outside the demo studio,
 * and a password shorter than twelve characters. Nothing is printed but what
 * was done: never the password.
 */
import { randomBytes } from 'node:crypto';
import process from 'node:process';

import postgres from 'postgres';

import { hashPassword } from '@costume/api/dist/auth/credential.js';

import { DEV, seed } from './seed.mts';
import { seedDemo } from './seed-demo.mts';

class Refused extends Error {}

async function main(): Promise<void> {
  const pgPort = process.env['POSTGRES_PORT'] ?? '5432';
  const ownerUrl = (process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${pgPort}/costume`).trim();
  const email = (process.env['DEMO_EMAIL'] ?? '').trim().toLowerCase();
  const password = process.env['DEMO_PASSWORD'] ?? '';
  const name = (process.env['DEMO_NAME'] ?? '').trim() || 'Demo designer';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Refused('DEMO_EMAIL is not an email address.');
  if (password.length < 12) throw new Refused('DEMO_PASSWORD must be at least twelve characters.');

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    const [any] = await sql<{ any: boolean }[]>`select app.auth_any_credential() as any`;
    if (any?.any !== true && process.env['DEMO_FIRST'] !== '1') {
      throw new Refused(
        'No account has a password yet, so the bootstrap owner has not signed in. A password made now would\n'
        + '  end the window in which the configured owner (AUTH_EMAIL) claims the site. Sign in as that owner\n'
        + '  first, then run this again. On a development database with no owner to wait for, set DEMO_FIRST=1.',
      );
    }
    const [taken] = await sql<{ id: string }[]>`
      select u.id::text from users u
      where lower(u.email) = ${email}
        and not exists (select 1 from memberships m where m.user_id = u.id and m.org_id = ${DEV.orgId}::uuid)
      limit 1`;
    if (taken !== undefined) throw new Refused('DEMO_EMAIL already belongs to an account outside the demo studio; choose another address.');
  } finally {
    await sql.end({ timeout: 5 });
  }

  // 1 and 2: the studio and its sample data, each step a no-op once done.
  const seeded = await seed(ownerUrl);
  process.stdout.write(`demo studio: ${seeded.created ? 'created' : 'already present'}\n`);
  const minioPort = process.env['MINIO_PORT'] ?? '9000';
  await seedDemo(ownerUrl, {
    endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${minioPort}`,
    region: process.env['S3_REGION'] ?? 'us-east-1',
    bucket: process.env['S3_BUCKET'] ?? 'costume-dev',
    accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
    secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  }, {
    analyse: !process.argv.includes('--no-analyse'),
    log: (line) => process.stdout.write(`${line}\n`),
    webOrigin: process.env['PUBLIC_WEB_URL'] ?? 'http://localhost:3000',
  });

  // 3: the demo account — a separate person, an admin of the demo studio.
  const hash = await hashPassword(password, randomBytes(16));
  const sql2 = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    const [done] = await sql2.begin(async (tx) => {
      await tx`
        insert into users (email, display_name, persona, email_verified_at)
        values (${email}, ${name}, 'designer', now())
        on conflict do nothing`;
      const [user] = await tx<{ id: string }[]>`select id::text from users where lower(email) = ${email}`;
      if (user === undefined) throw new Error('the demo account could not be made');
      await tx`
        update users set persona = coalesce(persona, 'designer'), email_verified_at = coalesce(email_verified_at, now())
        where id = ${user.id}::uuid`;
      await tx`
        insert into memberships (org_id, user_id, role) values (${DEV.orgId}::uuid, ${user.id}::uuid, 'admin')
        on conflict (org_id, user_id) do nothing`;
      await tx`select app.auth_set_password(${user.id}::uuid, ${hash})`;
      return tx<{ name: string }[]>`select name from orgs where id = ${DEV.orgId}::uuid`;
    }) as unknown as { name: string }[];
    process.stdout.write(`demo sign-in: ${email} signs in to "${done?.name ?? 'the demo studio'}" (every figure marked as sample data)\n`);
  } finally {
    await sql2.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${error instanceof Refused ? 'Refused' : 'The demo sign-in failed'}: ${message}\n`);
  process.exit(1);
});
