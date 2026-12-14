/**
 * Real stack only. A missing API or database FAILS — it never skips.
 *
 * Same discipline as packages/db and apps/api, and the reason is stronger here:
 * these are the only tests that prove the screen renders what the parser
 * actually produced rather than what a fixture said it produced. A suite that
 * stands down when the stack is absent reports success with that unverified.
 */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { expect, type BrowserContext, type Page, type Response } from '@playwright/test';

import { WEB_ORIGIN } from './ports';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CORPUS = path.join(
  HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'corpus',
);

const PORT = process.env['POSTGRES_PORT'] ?? '5432';

/**
 * THIS SUITE'S OWN DATABASE, never the shared one.
 *
 * @costume/db, @costume/api and this suite all reset a schema before seeding,
 * and turbo runs their test tasks concurrently. Sharing a database means
 * whichever finishes first drops the others' tables mid-run — intermittently,
 * and looking exactly like a flake. Isolating removes the shared thing rather
 * than trying to sequence access to it.
 */
export const WEB_TEST_DB = 'costume_web_e2e';
const OWNER_BASE =
  process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;
const APP_BASE =
  process.env['DATABASE_URL_APP'] ?? `postgres://costume_app:costume_app@localhost:${PORT}/costume`;

function withDb(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

/** The server the test database lives on — for preflight and CREATE DATABASE. */
export const SERVER_URL = OWNER_BASE;
export const OWNER_URL = withDb(OWNER_BASE, WEB_TEST_DB);
export const APP_URL = withDb(APP_BASE, WEB_TEST_DB);

/**
 * REFUSE OR RESTORE CONNECTIONS TO THIS SUITE'S DATABASE.
 *
 * Here rather than in the one spec that disables them, because TWO places need
 * it and they must not drift: `unreadable-is-not-empty.spec.ts` turns
 * connections off to prove a failed read is not an empty one, and
 * `global-setup.ts` turns them back on before every run in case a previous run
 * died holding them off.
 *
 * ── WHY THE RESTORE CANNOT ONLY BE IN A `finally` ──
 *
 * A `finally` covers a failed assertion. It does not cover the process being
 * killed — Ctrl-C, a crashed worker, a laptop closing — between disabling and
 * restoring. That leaves the database refusing connections with nothing on
 * disk explaining why, and the next person to run ANY suite gets "database is
 * not currently accepting connections" from a test they have never read.
 *
 * So the recovery is at suite START and idempotent: enabling connections that
 * are already enabled is a no-op. Nobody should have to know this test exists
 * in order to recover from it.
 *
 * `WEB_TEST_DB` is interpolated with `unsafe` because a database name cannot be
 * a bind parameter in DDL. It is a module constant, never anything a caller
 * supplies, and `assertOwnDatabase` refuses any value but this suite's own.
 */
export async function setConnections(allowed: boolean): Promise<void> {
  assertOwnDatabase();
  const admin = postgres(SERVER_URL, { max: 1, onnotice: () => {} });
  try {
    // The database may not exist yet on a first run. `alter database` on a
    // missing one throws, and at suite start that would be a confusing failure
    // about a database nobody has created rather than a clean create below.
    const exists = await admin`select 1 from pg_database where datname = ${WEB_TEST_DB}`;
    if (exists.length === 0) return;

    await admin.unsafe(
      `alter database ${WEB_TEST_DB} with allow_connections ${allowed ? 'true' : 'false'}`,
    );
    if (!allowed) {
      // Existing pooled connections survive the ALTER, so the API would keep
      // answering from them. Terminated explicitly, which is what makes this a
      // real outage rather than a flag nobody notices.
      await admin`
        select pg_terminate_backend(pid) from pg_stat_activity
        where datname = ${WEB_TEST_DB} and pid <> pg_backend_pid()`;
    }
  } finally {
    await admin.end({ timeout: 5 });
  }
}

/**
 * THE GUARD ON THE NAME, and it is not ceremony.
 *
 * `setConnections` runs destructive DDL against whatever `WEB_TEST_DB` says. If
 * a refactor ever pointed that at the shared development database — or at
 * `costume` itself — this suite would take it offline instead, and it would do
 * so QUIETLY, because every assertion in the spec would still pass. The test
 * would be green and the developer's database would be unusable.
 */
export function assertOwnDatabase(): void {
  if (WEB_TEST_DB !== 'costume_web_e2e') {
    throw new Error(
      `REFUSING to alter connections on "${WEB_TEST_DB}".\n\n`
      + '  This suite disables connections to prove that an unreadable list is not\n'
      + '  an empty one, and it may only ever do that to its OWN database.\n'
      + '  WEB_TEST_DB is expected to be "costume_web_e2e".\n\n'
      + '  If the suite database was renamed deliberately, change the expected\n'
      + '  name here in the same commit — never widen this check.',
    );
  }
}

export const JWT_SECRET = process.env['JWT_SECRET'] ?? 'web-e2e-secret-at-least-32-characters!!';
// This suite's own origin, never the dev server's. See ports.ts.
export const WEB_BASE = process.env['WEB_BASE_URL'] ?? WEB_ORIGIN;

/** HS256, hand-signed. The API verifies tokens it does not issue — see lib/api.ts. */
export function signToken(sub: string, sid?: string): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(sid === undefined ? { sub } : { sub, sid })}`;
  const signature = createHmac('sha256', JWT_SECRET).update(data).digest('base64url');
  return `${data}.${signature}`;
}

export interface Seeded { orgId: string; userId: string; projectId: string; token: string }

/**
 * Seed as the OWNER, read through the app. Seeding through the API would make
 * the test depend on the thing it is setting up.
 */
export async function seedOrg(label: string): Promise<Seeded> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const orgId = randomUUID();
    await sql`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${label})`;
    const [user] = await sql<{ id: string }[]>`
      insert into users (email) values (${`${label}-${orgId}@e2e.test`}) returning id`;
    await sql`insert into memberships (org_id, user_id, role)
              values (${orgId}, ${user?.id ?? ''}, 'designer')`;
    const [project] = await sql<{ id: string }[]>`
      insert into projects (org_id, title) values (${orgId}, ${`${label} Feature`}) returning id`;
    /*
     * A REAL SESSION BEHIND THE TOKEN (Update 5, Prompt 6). The token names a
     * `sessions` row, as every sign-in's does, so the API checks it exactly as
     * it checks a person's: revoke the row and this spec's requests are refused.
     */
    const [session] = await sql<{ id: string }[]>`
      insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${user?.id ?? ''}, ${orgId}, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return {
      orgId,
      userId: user?.id ?? '',
      projectId: project?.id ?? '',
      token: signToken(user?.id ?? '', session?.id ?? ''),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * The version of sir's reference-pictures consent form (14 Dec 2026), as components/ReferencePictures.tsx and
 * apps/api/src/routes/reference-pictures.ts both name it. reference-pictures.spec.ts asserts the three agree.
 */
export const REFERENCE_CONSENT_VERSION = '2026-12-14';

/** The consent recorded, as the person's own "Agree and continue" records it, so a spec about something else is not stopped by the form. */
export async function seedReferenceConsent(s: Pick<Seeded, 'orgId' | 'userId'>): Promise<void> {
  if (s.userId === '' || s.orgId === '') return;
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    // A spec may hand over a person or studio it has already removed; there is then nobody to record a consent for.
    await sql`insert into reference_consents (org_id, user_id, version)
              select o.id, u.id, ${REFERENCE_CONSENT_VERSION} from orgs o, users u where o.id = ${s.orgId}::uuid and u.id = ${s.userId}::uuid
              on conflict do nothing`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * The session is set directly — a real `sessions` row behind a token naming it (seedOrg) — so specs about something else do not type a password. sign-in.spec.ts and accounts.spec.ts drive the forms.
 * The reference-pictures consent is recorded with it; reference-pictures.spec.ts takes it away to meet the form.
 */
export async function useSession(context: BrowserContext, s: Seeded): Promise<void> {
  await seedReferenceConsent(s);
  const url = new URL(WEB_BASE);
  await context.addCookies([
    { name: 'costume_token', value: s.token, domain: url.hostname, path: '/', httpOnly: true },
    { name: 'costume_org', value: s.orgId, domain: url.hostname, path: '/', httpOnly: true },
    { name: 'costume_project', value: s.projectId, domain: url.hostname, path: '/', httpOnly: true },
  ]);
}

/** The corpus expectation — the independent statement of what a fixture means. */
export async function expectation(name: string): Promise<{ scenes: { slug: string }[]; pageCount?: number }> {
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(path.join(CORPUS, 'expected', `${name}.json`), 'utf8'));
}

export function fixturePath(name: string): string {
  return path.join(CORPUS, 'scripts', name);
}

/**
 * Seed a script that carries a low-confidence warning, with scenes.
 *
 * WHY THIS IS SEEDED RATHER THAN PARSED. No PDF in the corpus produces a
 * warn-severity warning: they are all well-formed enough that margin confidence
 * holds. The documents that DO trigger `low_margin_confidence` are short,
 * heavily furnished ones — a few revised pages, watermarked, under an NDA —
 * which is exactly the material that cannot be committed as a fixture.
 *
 * This is a DATABASE fixture, not a mocked response. The row is written to the
 * real Postgres, read by the real API through its real policies, and rendered
 * by the real page. Nothing is intercepted. What it cannot prove is that the
 * PARSER emits the warning — packages/screenplay-parser owns that — only that
 * the warning reaches the screen when it exists, which is the gap this suite is
 * responsible for.
 */
export async function seedWarnedScript(
  s: Seeded,
  /**
   * Extra warnings to append, verbatim. Used to seed N occurrences of ONE code
   * so the strip's grouping can be asserted on a known N. Seeded rather than
   * parsed for the same reason as above, and for one more: the repetition being
   * tested is a property of the RENDERER, so the honest input is a row carrying
   * exactly N of them, not a document that happens to produce roughly that many.
   */
  extra: { code: string; severity: string; message: string; page?: number }[] = [],
): Promise<{ scriptId: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [script] = await sql<{ id: string }[]>`
      insert into scripts (
        org_id, project_id, filename, sha256, source_format, parser_version,
        page_count, scene_count, parse_profile, warnings, status
      ) values (
        ${s.orgId}::uuid, ${s.projectId}::uuid, 'revised-pages.pdf',
        ${createHash('sha256').update(`warned-${s.projectId}`).digest('hex')},
        'pdf', '0.1.0', 3, 2,
        ${sql.json({
          style: 'intext', confidence: 0.61, hasSceneNumbers: false, isShootingScript: false,
          candidateCounts: { intext: 2, custom: 2, numbered: 0, scene_keyword: 0, none: 0 },
        } as never)},
        ${sql.json([
          {
            code: 'low_margin_confidence',
            severity: 'warn',
            message: 'Margin profile confidence 0.42 is below the trust threshold.',
          },
          ...extra,
        ] as never)},
        'ready'
      ) returning id`;
    const scriptId = script?.id ?? '';
    for (let i = 0; i < 2; i += 1) {
      await sql`
        insert into scenes (
          org_id, project_id, script_id, scene_index, order_key, display_number,
          fingerprint, slug_fingerprint, slug_occurrence, slug, int_ext, location_parts,
          time_of_day, body, boundary_rule_id, eighths, eighths_source,
          page_start, page_end, printed_page_start
        ) values (
          ${s.orgId}::uuid, ${s.projectId}::uuid, ${scriptId}::uuid, ${i}, ${(i + 1) * 1000},
          ${`${22 + i}`}, ${`wfp-${i}`}, 'wsfp', ${i},
          ${`INT. REVISED ROOM ${i} - NIGHT`}, 'INT', ${sql.array([`REVISED ROOM ${i}`])},
          'NIGHT', ${`body ${i}`}, 'slug.intext.v1', ${10 + i}, 'measured',
          ${i + 1}, ${i + 1}, ${`${22 + i}`}
        )`;
    }
    return { scriptId };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * WAIT FOR THE BREAKDOWN, AND NAME THE STATE WHEN IT DOES NOT ARRIVE.
 *
 * ── WHY THIS EXISTS ──
 *
 * `expect(getByTestId('scene-count')).toBeVisible()` fails with
 *
 *     Locator: getByTestId('scene-count')
 *     Error: element(s) not found
 *
 * and that one message is produced by every distinct failure this page has:
 * a crashed page, an error panel, an un-hydrated input that swallowed the file,
 * a session that was not applied, and a parse that is genuinely slow. They are
 * different bugs with different fixes and the suite reports them identically.
 *
 * That is what made the intermittent unreadable for weeks. Three re-runs each
 * concluded "did not reproduce", because a re-run of a passing test says
 * nothing and the failing run is the one nobody is watching.
 *
 * So this asks the page what state it is in — `data-phase` is published for
 * exactly this — and puts it in the message. The next failure, local or in CI,
 * arrives as a sentence instead of a locator.
 *
 * ── A STATE NAME IS NOT YET A CAUSE ──
 *
 * `data-phase error` narrowed a whole class away on its first real sighting: it
 * proved a CI failure was NOT the hydration race, because `data-hydrated` was
 * true and the page had rendered its own refusal. That is the fix working.
 *
 * It then stopped one step short. SIX distinct paths in SceneStudio set
 * `error` — no upload URL, a failed PUT, a refused POST, a failed load, a
 * network throw, and a parse the API rejected — and the message named none of
 * them. The reason WAS on the page the whole time: `ParseErrorPanel` publishes
 * `data-code`, a headline and a primary line, and the 600-character body slice
 * spent every one of its characters on the sidebar before reaching any of it.
 *
 * So the panel's own fields are read directly rather than scraped out of the
 * page text, and they lead. A generic slice is the fallback for the states that
 * have no panel, not the primary evidence.
 *
 * ── AND IT IS NOT A RETRY ──
 *
 * It waits once, for the same timeout, and fails. Retrying would convert the
 * one informative event into a green tick, which is the same shape as a skip
 * counted as a pass.
 */
/**
 * THE PAGE CAN ANSWER: its skeleton has gone and its <main> has hydrated.
 *
 * Since Prompt 15j every route streams in behind a skeleton, and React 19.2
 * holds a streamed page back for a moment, so `goto`'s load event no longer
 * means React is listening. `setInputFiles`, `focus`, `selectOption`,
 * `pressSequentially` and a one-shot read do not wait for React, and an event
 * before hydration is lost — a file never uploaded, an option never saved.
 * Call this after a `goto` or `reload` and before the first of those.
 * `PageMain` sets `data-page-hydrated`; a page without the shared shell has its own.
 */
/**
 * CLICKS AN ITEM IN THE TEACHER'S SIDE MENU (30 November 2026). His cards show
 * their first three items and fold the rest behind "+N more", so an item may be
 * drawn but hidden: the card holding it is opened first. Found by its key.
 */
export async function clickSideItem(page: Page, key: string): Promise<void> {
  const item = page.getByTestId(`nav-${key}`);
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) {
    await page.locator('[data-testid^="sidebar-group-"]').filter({ has: item }).locator('[data-testid^="sidebar-fold-"]').click();
  }
  await item.click();
}

/**
 * OPENS THE PAGE'S HELP. The teacher's frame (30 November 2026) has no Help button of its own: his Support
 * panel's "Help centre" opens it, on a page that has a guide.
 */
export async function openHelp(page: Page): Promise<void> {
  await page.getByTestId('care-strip-care').click();
  await page.getByTestId('support-help-centre').click();
  await expect(page.getByTestId('help-panel')).toBeVisible();
}

export async function pageReady(page: Page): Promise<void> {
  await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('main#main[data-page-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
}

/**
 * NOT FOUND — AS A STREAMED PAGE CAN SAY IT.
 *
 * Since Prompt 15j a route answers with its skeleton before its server parts
 * are read, so its status line is sent before the page knows the record is
 * missing. Next then renders the not-found page and marks it `noindex`, and the
 * status stays 200; its documentation says so. A route that decides before it
 * streams still answers 404. Either way the page must say not found — never
 * the record, never "the API is unreachable".
 */
export async function expectNotFound(page: Page, response: Response | null, why: string): Promise<void> {
  await expect(page.getByText('This page could not be found.'), why).toBeVisible();
  const status = response?.status() ?? 0;
  if (status !== 404) {
    expect(status, `${why}: not found is a 404, or a 200 once the page has begun to stream`).toBe(200);
    // Next writes the tag more than once on a streamed not-found page; at least one is the claim.
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first(), `${why}: streamed, so marked noindex`).toBeAttached();
  }
}

export async function expectBreakdown(page: Page, timeout = 60_000): Promise<void> {
  try {
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout });
  } catch {
    const studio = page.getByTestId('scene-studio');
    const panel = page.getByTestId('parse-error');
    /*
     * EVERY PROBE IS BOUNDED, and that is not a detail.
     *
     * Reading a locator that does not exist AUTO-WAITS for it. Five of the six
     * error paths never render this panel, so unbounded reads would add four
     * full timeouts to exactly the failures this helper exists to explain — a
     * diagnostic that makes diagnosis slower. Caught in the first full run
     * after it was written, as a 90s timeout on a page sitting in `empty`.
     *
     * One second, because each of these is either already on the page or is
     * never coming. Nothing here is waiting for work to finish.
     */
    const probe = { timeout: 1_000 };
    const [phase, hydrated, code, status, headline, server] = await Promise.all([
      studio.getAttribute('data-phase', probe).catch(() => null),
      studio.getAttribute('data-hydrated', probe).catch(() => null),
      panel.getAttribute('data-code', probe).catch(() => null),
      panel.getAttribute('data-status', probe).catch(() => null),
      page.getByTestId('error-headline').innerText(probe).catch(() => null),
      // textContent, NOT innerText: the server's wording sits inside a closed
      // <details>, and innerText returns '' for anything not rendered. An empty
      // string here would read as "the server said nothing", which is a lie.
      page.getByTestId('error-server-message').textContent(probe).catch(() => null),
    ]);
    const headings = await page.locator('h1, h2').allInnerTexts().catch(() => []);
    const text = (await page.locator('body').innerText().catch(() => '')).trim();
    // The panel's fields only exist in the `error` phase. Saying so beats an
    // empty line, which reads as "looked and found nothing" for the other five.
    const absent = '(no parse-error panel — this failure is not a refusal)';
    throw new Error(
      'scene-count never appeared, and the page was not merely slow.\n'
      + `  data-phase     ${phase ?? '(no scene-studio element — the page did not render)'}\n`
      + `  data-hydrated  ${hydrated ?? '(absent)'}\n`
      + `  error code     ${code ?? absent}\n`
      + `  http status    ${status ?? absent}\n`
      + `  error headline ${headline ?? absent}\n`
      + `  server said    ${server?.trim() || absent}\n`
      + `  headings       ${headings.join(' | ') || '(none)'}\n`
      + `  page text      ${text.slice(0, 600).replace(/\n+/g, ' ⏎ ')}`,
    );
  }
}


/**
 * SEED A LOOK FOR EVERY COSTUME, so a spec has garments to work with.
 *
 * ── WHY EVERY COSTUME AND NOT THE FIRST ──
 *
 * The costume table is ordered by evidence, so the API's array index is not
 * the row index. Seeding one costume and clicking `nth(index)` opened a
 * different one, which is how that was found. Seeding all of them removes the
 * coupling between the fixture and the sort order entirely.
 *
 * ── AND WHY IT IS HERE RATHER THAN IN A SPEC ──
 *
 * Two specs need garments. A second copy of this would be a second place for
 * the derived-key conversion below to be got wrong, and getting it wrong is
 * silent: an unresolvable scene key is an ABSENCE, not a failure.
 */
export async function seedLooks(
  page: import('@playwright/test').Page,
  orgId: string,
  items: { item: string; layer: string; worn: boolean }[],
): Promise<{ scriptId: string; count: number }> {
  const scriptId = await page.evaluate(async () => {
    const r = await fetch('/api/drafts');
    return (await r.json() as { scripts: { id: string }[] }).scripts[0]?.id ?? '';
  });
  const costumes = await page.evaluate(async (id) => {
    const r = await fetch(`/api/scripts/${id}/budget`);
    const body = await r.json() as {
      costumes: { id: string; character: string; sceneRowIds: string[] }[];
    };
    return body.costumes;
  }, scriptId);
  expect(costumes.length, 'no costumes derived — nothing to summarise').toBeGreaterThan(0);

  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    /*
     * DERIVED KEYS, because the column refuses row uuids.
     *
     * `/budget` reports `sceneRowIds` as row uuids — that is what the UI looks a
     * scene up by, inside the request that derived them. Storing them is the
     * defect: a re-parse replaces every scene row, and 0 of 304 stored uuids
     * resolved after one. The fixture converts rather than the constraint
     * bending.
     */
    const sceneRows = await sql<{ id: string; fingerprint: string }[]>`
      select id::text, fingerprint from scenes where script_id = ${scriptId}::uuid`;
    const fingerprintById = new Map(sceneRows.map((r) => [r.id, r.fingerprint]));
    const derived = (keys: string[]): string[] => keys.map((k) => {
      const fp = fingerprintById.get(k);
      // Loud: a key that does not resolve means the fixture is seeding work
      // against scenes that are not there.
      if (fp === undefined) throw new Error(`scene ${k} not found for the fixture`);
      return `p:${fp}`;
    });
    for (const c of costumes) {
      await sql`
        insert into costume_looks (
          org_id, script_id, costume_key, "character", scene_keys, items,
          provider, model, prompt_version, status, is_current
        ) values (
          ${orgId}, ${scriptId}::uuid, ${c.id}, ${c.character},
          ${derived(c.sceneRowIds)}, ${sql.json(items)},
          'seeded', 'seeded-1', 'look-v5', 'ok', true
        )`;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  return { scriptId, count: costumes.length };
}

/**
 * ── THE COSTUME-RECORD FIXTURES, SHARED BY THE SPECS THAT NEED A RECORD ──
 *
 * These lived inside `assign-colour.spec.ts` while it was the only spec that
 * opened a costume record. Condition state needs the same three steps — rates,
 * garments, a palette — and a second copy would be a second place for the
 * "wait before deciding a costume has no record" race below to be got wrong.
 */

/** A rate card, so the budget has figures a state can move. */
export async function setRates(
  orgId: string, projectId: string, userId: string,
): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * The garments a costume's record shows.
 *
 * Seeded rather than extracted: a look comes from the model, and these suites
 * run against the fake provider. What is under test is what a designer DOES to
 * a garment, which needs garments to exist and does not care where they came
 * from.
 */
export const RECORD_ITEMS = [
  { item: 'wool overcoat', layer: 'outer', worn: true },
  { item: 'cotton shirt', layer: 'base', worn: true },
  { item: 'leather boots', layer: 'footwear', worn: true },
];

/**
 * A PALETTE, because assigning is choosing FROM one.
 *
 * The assign control does not render without a palette, deliberately: a picker
 * over an empty set is a control that cannot do anything.
 */
export async function setPalette(page: Page): Promise<void> {
  const failure = await page.evaluate(async () => {
    const list = await (await fetch('/api/drafts')).json() as { scripts: { id: string }[] };
    const id = list.scripts[0]?.id;
    if (id === undefined) return 'no script to set a palette on';
    const r = await fetch(`/api/scripts/${id}/palette`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'test palette',
        colours: [
          { word: 'navy', role: 'key', reason: 'seeded by a spec' },
          { word: 'burgundy', role: 'key', reason: 'seeded by a spec' },
          { word: 'sage', role: 'neutral', reason: 'seeded by a spec' },
        ],
      }),
    });
    return r.ok ? null : `palette PUT ${r.status}: ${await r.text()}`;
  });
  // LOUD. A silently absent palette would make every assertion after it vacuous.
  expect(failure, 'the palette fixture did not write').toBeNull();
}

/** A costume with garments, reached from its own row. */
export async function openACostume(page: Page): Promise<void> {
  await page.goto('/costume');
  await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
  const rows = page.getByTestId('budget-open');
  const total = await rows.count();
  expect(total, 'no costumes derived — nothing after this is a test').toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('budget-open').nth(i).click();
    await expect(page.getByTestId('costume-detail')).toBeVisible();
    /*
     * ── WAIT BEFORE DECIDING A COSTUME HAS NO RECORD ──
     *
     * `count()` reads the DOM once, right now. The record renders after its
     * own fetch resolves, so a bare `count() > 0` asks the question before the
     * answer exists and treats "not yet" as "not ever" — skipping a costume
     * that does have garments and eventually exhausting the list.
     *
     * It passed 16 of 16 alone and failed roughly one full run in three, which
     * is exactly what a race looks like.
     */
    const record = page.getByTestId('costume-record');
    try {
      await expect(record).toBeVisible({ timeout: 5_000 });
      return;
    } catch {
      // Genuinely no garments on this costume. Try the next one.
    }
  }
  throw new Error('no costume rendered a record — nothing after this is a test');
}
