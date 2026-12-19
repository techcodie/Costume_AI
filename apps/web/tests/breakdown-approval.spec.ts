/**
 * THE BREAKDOWN SENT TO THE DIRECTOR FOR APPROVAL (0233), in real browsers, one per person.
 *
 * Sir, 18 December 2026: the analysis comes out as a saved document and goes to
 * the director for approval. What is asserted, and why it is the claim worth
 * checking:
 *
 *   - the costume team sends the breakdown on screen from Scene Studio, and it is
 *     saved as version 1 — the number the server says after the send, never one
 *     the page predicted;
 *   - the director finds it on their review page and in Needs you, opens the
 *     document, and it prints the script as it was sent: the rows counted, then
 *     listed BY SCENE KEY;
 *   - asking for changes needs a comment, and one typed key by key (a test
 *     that types one character asserts nothing) is stored whole and shown on the
 *     document, in Scene Studio and on the production's Scenes tab;
 *   - a second version replaces the first: the first can no longer be decided —
 *     refused by the server, not merely hidden — and the director's approval of
 *     the second reads Approved everywhere;
 *   - after each send, and beside the approval, the card says the breakdown on
 *     screen still reads as the newest version did;
 *   - a reminder straight after the send is refused by the once-a-day rule (the
 *     send told the director already), on the card and in the database;
 *   - a cast member on the same production, and a studio in another org, get the
 *     same words as for an address that holds nothing;
 *   - a production with no director member sends BY LINK: the director opens it
 *     in a browser with no session, asks for changes and approves, and the
 *     decisions are stored as the link's, never as a person's. The link reads
 *     "opened" only once a browser has run the page: a preview fetching it does
 *     not count, nor does the team opening it signed in. Withdrawn, it opens
 *     nothing, and a new link opens the version.
 *
 * Every version is found by its id (`data-approval`), every scene by its key
 * (`data-scene`), never by its place in a list. Each test seeds its own org.
 */
import { createHash, randomBytes } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { pageReady, seedOrg, seedWarnedScript, signToken, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** apps/api/src/routes/breakdown-approvals.ts `NOT_HERE`; the page prints the same words. */
const NOT_HERE = 'No breakdown version here, or not one you can open.';
const NOWHERE_ID = '11111111-1111-4111-8111-111111111111';
/** The two scenes seedWarnedScript writes, by their derived keys (fingerprints wfp-0 and wfp-1). */
const SCENE_KEYS = ['p:wfp-0', 'p:wfp-1'];
const APPROVAL_HREF = /^\/breakdown\/approvals\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/* Typed key by key, so a field that dropped characters would fail on the stored text. */
const FIRST_MESSAGE = 'Please look at the night scenes first.';
const CHANGES = 'The coat in the war room should be darker, and add a scarf.';
const SECOND_MESSAGE = 'The coat is darker now; the scarf is in.';
const APPROVAL_NOTE = 'Approved for the first fitting.';
/** A director without an account, reached by link (corpus vocabulary). */
const LINK_NAME = 'Dragutin Milosavljevic';
const LINK_EMAIL = 'dragutin@approval.e2e';
const LINK_URL = /^https?:\/\/[^/]+\/breakdown\/approvals\/link\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/;

/** A guest of the studio, on its production in `role`, with their own session (as portals.spec.ts seeds one). */
async function guest(org: Seeded, name: string, role: 'director' | 'cast'): Promise<Seeded> {
  return withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, display_name, persona)
      values (${`${name.toLowerCase()}-${randomBytes(4).toString('hex')}@approval.e2e`}, ${name}, ${role}) returning id`;
    const userId = u?.id ?? '';
    let character: string | null = null;
    if (role === 'cast') {
      // A cast member plays somebody (project_members_cast_has_character).
      const [c] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`;
      character = c?.id ?? null;
    }
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role, character_id)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${userId}::uuid, ${role}, ${character})`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, userId, token: signToken(userId, s?.id ?? '') };
  });
}

async function as(browser: Browser, who: Seeded): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

/**
 * The session cookies as the app sets them: sameSite strict (lib/session-cookies.ts). The fixture adds them with the
 * browser's default, which a cross-site click DOES send, so a step about arriving from another site would test a
 * browser that does not exist. Each such step also asserts the render saw no session — the control that it is real.
 */
async function strictSession(context: BrowserContext): Promise<void> {
  const ours = (await context.cookies()).filter((c) => c.name.startsWith('costume_'));
  expect(ours.length, 'no session cookies to make strict').toBeGreaterThan(0);
  await context.addCookies(ours.map((c) => ({ ...c, sameSite: 'Strict' as const })));
}

/**
 * The director's link page is signed out and has no app shell, so no PageMain
 * marks it hydrated. Its decision controls mark themselves: a click before
 * React attaches the handlers would go nowhere.
 */
async function linkPageReady(page: Page): Promise<void> {
  await expect(page.getByTestId('approval-doc')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('approval-decide')).toHaveAttribute('data-decide-ready', 'true', { timeout: 30_000 });
}

async function openStudio(page: Page): Promise<void> {
  await page.goto('/scene');
  await pageReady(page);
  await expect(page.locator('[data-testid="scene-studio"][data-hydrated="true"]')).toBeVisible();
}

/** The keys of one Needs you source, as the web's own proxy returns them. */
async function needKeys(page: Page, source: string): Promise<string[]> {
  const r = await page.request.get('/api/needs-me');
  expect(r.status(), await r.text()).toBe(200);
  const body = await r.json() as { sources: { key: string; items: { key: string }[] }[]; failed: string[] };
  expect(body.failed, 'a Needs you source failed, so an empty one would mean nothing').toEqual([]);
  return (body.sources.find((s) => s.key === source)?.items ?? []).map((i) => i.key).sort();
}

/** The version's stored decisions, read as the owner — what the server kept, not what a page drew. */
async function storedDecisions(approvalId: string): Promise<{ kind: string; comment: string | null; as_role: string; by_user: string }[]> {
  const rows = await withOwner((sql) => sql<{ kind: string; comment: string | null; as_role: string; by_user: string }[]>`
    select kind, comment, as_role, by_user::text as by_user from breakdown_approval_decisions
    where approval_id = ${approvalId}::uuid order by created_at, id`);
  // Plain rows, so an equality reads only the columns.
  return rows.map((r) => ({ kind: r.kind, comment: r.comment, as_role: r.as_role, by_user: r.by_user }));
}

/**
 * Sends the breakdown on screen from Scene Studio's card to the production's one
 * director, and returns the version's id as the page names it after the send.
 */
async function sendFromStudio(page: Page, directorId: string, message: string, version: number, preview: string): Promise<string> {
  const card = page.getByTestId('approval-card');
  await expect(card).not.toHaveAttribute('data-state', 'loading');
  await card.getByTestId('approval-card-send').click();
  // Before anything is sent: what this send would change since the last version, worked out by the server.
  await expect(card.getByTestId('approval-send-preview')).toHaveAttribute('data-state', 'ready');
  await expect(card.getByTestId('approval-send-preview-headline')).toHaveText(preview);
  // One director on the production, so the one box, by their account, chosen already.
  await expect(card.getByTestId('approval-send-to')).toHaveCount(1);
  await expect(card.locator(`[data-testid="approval-send-to"][data-person="${directorId}"]`)).toBeChecked();
  const field = card.getByTestId('approval-send-message');
  await field.pressSequentially(message);
  await expect(field).toHaveValue(message);
  await card.getByTestId('approval-send-button').click();

  const done = card.getByTestId('approval-send-done');
  await expect(done).toContainText(`Sent as version ${version}.`);
  const open = done.getByRole('link', { name: `Open version ${version}` });
  await expect(open).toHaveAttribute('href', APPROVAL_HREF);
  const id = APPROVAL_HREF.exec((await open.getAttribute('href')) ?? '')?.[1] ?? '';
  expect(id, 'the send named no version').not.toBe('');
  // The card reads the versions again, and its newest is the one just sent.
  await expect(card.getByTestId('approval-card-version')).toHaveAttribute('data-approval', id);
  await expect(card.getByTestId('approval-card-version')).toContainText(`Version ${version} ·`);
  // The breakdown on screen was just frozen into this version, so the card finds nothing changed since.
  const drift = card.getByTestId('approval-card-drift');
  await expect(drift).toHaveAttribute('data-state', 'same');
  await expect(drift).toContainText(`The breakdown on screen reads as version ${version} did.`);
  return id;
}

test('the designer sends the breakdown, the director asks for changes, approves the next version, and every surface says so', async ({ page, context, browser }) => {
  const org = await seedOrg('approval-journey');
  const director = await guest(org, 'Mira', 'director');
  const { scriptId } = await seedWarnedScript(org);
  await useSession(context, org);

  /* ── The costume team sends version 1 from Scene Studio. ── */
  await openStudio(page);
  const card = page.getByTestId('approval-card');
  await expect(card).toHaveAttribute('data-state', 'not-sent');
  await expect(card.getByTestId('approval-card-none')).toBeVisible();
  const v1 = await sendFromStudio(page, director.userId, FIRST_MESSAGE, 1, 'Nothing has been sent for approval yet: this sends all 2 scenes.');
  await expect(card).toHaveAttribute('data-state', 'waiting');
  await expect(card.getByTestId('approval-card-version')).toContainText('to Mira (not opened yet)');

  // A reminder straight after the send is refused by the once-a-day rule — the send itself told Mira — and says so.
  await card.getByTestId('approval-card-remind').click();
  await expect(card.getByTestId('approval-card-remind-result')).toHaveText('Mira was told about version 1 less than a day ago; a reminder can go a day after that.');
  const reminders = await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from notifications where user_id = ${director.userId}::uuid and title like 'Reminder:%'`);
  expect(reminders.map((r) => r.n)).toEqual([0]);

  // Saved as the server says: version 1 of this production, made from the script on screen, to the director.
  const saved = await withOwner((sql) => sql<{ version: number; script_id: string; project_id: string; message: string; to: string[] }[]>`
    select a.version, a.script_id::text as script_id, a.project_id::text as project_id, a.message,
      array(select r.user_id::text from breakdown_approval_recipients r where r.approval_id = a.id) as "to"
    from breakdown_approvals a where a.id = ${v1}::uuid`);
  expect(saved.map((r) => ({ version: r.version, script_id: r.script_id, project_id: r.project_id, message: r.message, to: [...r.to] })))
    .toEqual([{ version: 1, script_id: scriptId, project_id: org.projectId, message: FIRST_MESSAGE, to: [director.userId] }]);

  const d = await as(browser, director);
  try {
    /* ── The director finds it on their review page and in Needs you. ── */
    expect(await needKeys(d.page, 'breakdowns'), 'the version waits for the director in Needs you').toEqual([v1]);
    await d.page.goto('/portal/reviews');
    await pageReady(d.page);
    const listed = d.page.getByTestId('director-breakdown');
    await expect(listed).toHaveCount(1);
    await expect(listed).toHaveAttribute('data-approval', v1);
    await expect(listed.getByTestId('director-breakdown-state')).toHaveText('Waiting for the director’s decision');
    await listed.getByTestId('director-breakdown-open').click();
    await expect(d.page).toHaveURL(new RegExp(`/breakdown/approvals/${v1}$`));

    /* ── The document: the studio's letterhead, the script as sent, counted and then listed by key. ── */
    const doc = d.page.getByTestId('approval-doc');
    await expect(doc).toHaveAttribute('data-version', '1');
    await expect(doc).toHaveAttribute('data-state', 'waiting');
    await expect(d.page.getByTestId('approval-letterhead')).toHaveText('approval-journey');
    await expect(d.page.getByTestId('approval-scene-count')).toHaveText('2');
    const rows = d.page.getByTestId('bd-row');
    await expect(rows).toHaveCount(SCENE_KEYS.length);
    expect((await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-scene') ?? ''))).sort()).toEqual([...SCENE_KEYS].sort());
    await expect(d.page.getByTestId('approval-message')).toContainText(FIRST_MESSAGE);
    // Their first reading is recorded, and the document says so beside their name.
    await expect(d.page.locator(`[data-testid="approval-to"] [data-person="${director.userId}"]`)).toContainText('(opened ');
    // The first version is said to be the first, not compared with nothing.
    await expect(d.page.getByTestId('approval-changes')).toContainText('The first version sent');
    await expect(d.page.getByTestId('approval-change')).toHaveCount(0);

    /*
     * ── The mailed link, clicked in webmail by the director who IS signed in. ── The navigation is cross-site, so
     * the sameSite-strict session is withheld and the page refuses as if signed out. One click on the page itself
     * is same-site, carries the session, and opens the document — no second sign-in.
     */
    await strictSession(d.page.context());
    const webmail = 'http://director-mail.test/';
    const mailed = new URL(`/breakdown/approvals/${v1}`, d.page.url()).href;
    await d.page.route(webmail, (route) => route.fulfill({ contentType: 'text/html', body: `<a id="open-mailed" href="${mailed}">Open the breakdown</a>` }));
    await d.page.goto(webmail);
    await d.page.locator('#open-mailed').click();
    await expect(d.page.getByTestId('print-no-session')).toBeVisible();
    await expect(d.page.getByTestId('print-reopen-link')).toHaveAttribute('href', `/breakdown/approvals/${v1}`);
    await d.page.getByTestId('print-reopen-link').click();
    await expect(d.page.getByTestId('approval-doc')).toHaveAttribute('data-approval', v1);
    await d.page.unroute(webmail);
    // And reached signed in, the sign-in page says the way on rather than only offering to sign in again.
    await d.page.goto(`/sign-in?next=${encodeURIComponent(`/breakdown/approvals/${v1}`)}`);
    await expect(d.page.getByTestId('sign-in-continue').getByRole('link', { name: 'Continue to the page you were opening' }))
      .toHaveAttribute('href', `/breakdown/approvals/${v1}`);
    await d.page.goto(`/breakdown/approvals/${v1}`);
    await expect(d.page.getByTestId('approval-doc')).toHaveAttribute('data-approval', v1);

    /* ── Asking for changes needs a comment. ── */
    await expect(d.page.getByTestId('approval-decide')).toBeVisible();
    await d.page.getByTestId('approval-request-changes').click();
    await expect(d.page.getByTestId('approval-decide-error')).toHaveText('Say what should change in the comment, then press Request changes.');
    expect(await storedDecisions(v1), 'a request for changes with no comment was stored').toEqual([]);

    const comment = d.page.getByTestId('approval-comment');
    await comment.pressSequentially(CHANGES);
    await expect(comment).toHaveValue(CHANGES);
    await d.page.getByTestId('approval-request-changes').click();
    await expect(d.page.getByTestId('approval-state')).toHaveAttribute('data-state', 'changes');
    const decisions = d.page.getByTestId('approval-decision');
    await expect(decisions).toHaveCount(1);
    await expect(decisions).toHaveAttribute('data-kind', 'changes');
    await expect(decisions.getByTestId('approval-decision-comment')).toHaveText(CHANGES);
    expect(await storedDecisions(v1)).toEqual([{ kind: 'changes', comment: CHANGES, as_role: 'director', by_user: director.userId }]);
    // Nothing waits for the director now; the costume team has the request.
    expect(await needKeys(d.page, 'breakdowns')).toEqual([]);
    expect(await needKeys(page, 'breakdowns'), 'the request for changes waits for the costume team').toEqual([v1]);

    /* ── The costume team reads it in Scene Studio and on the production's Scenes tab. ── */
    await openStudio(page);
    await expect(card).toHaveAttribute('data-state', 'changes');
    await expect(card.getByTestId('approval-card-version')).toHaveAttribute('data-approval', v1);
    await expect(card.getByTestId('approval-card-version')).toContainText('to Mira (opened)');
    await expect(card.getByTestId('approval-card-state')).toContainText('Changes requested');
    await expect(card.getByTestId('approval-card-comment')).toHaveText(CHANGES);
    await card.getByTestId('approval-card-all').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/scenes#breakdown-approvals$`));
    await expect(page.getByTestId('approval-history-row')).toHaveCount(1);
    const firstRow = page.locator(`[data-testid="approval-history-row"][data-approval="${v1}"]`);
    await expect(firstRow).toHaveAttribute('data-state', 'changes');
    await expect(firstRow.getByTestId('approval-history-state')).toContainText(CHANGES);

    /* ── Version 2 replaces version 1. ── */
    await openStudio(page);
    const v2 = await sendFromStudio(page, director.userId, SECOND_MESSAGE, 2, 'No scene has changed since version 1: all 2 scenes read as they did.');
    expect(v2).not.toBe(v1);
    await expect(card).toHaveAttribute('data-state', 'waiting');

    // Version 1 is kept as it was, and can no longer be decided: said on the page, and refused by the server.
    await d.page.goto(`/breakdown/approvals/${v1}`);
    await expect(d.page.getByTestId('approval-doc')).toHaveAttribute('data-version', '1');
    await expect(d.page.getByTestId('approval-superseded')).toContainText('version 2');
    await expect(d.page.getByTestId('approval-superseded').getByRole('link', { name: 'version 2' })).toHaveAttribute('href', `/breakdown/approvals/${v2}`);
    await expect(d.page.getByTestId('approval-decide')).toHaveCount(0);
    await expect(d.page.getByTestId('approval-decide-refused')).toHaveText('Version 2 has been sent since. Decide on that one.');
    const late = await d.page.request.post(`/api/portal/breakdown-approvals/${v1}/decisions`, { data: { kind: 'approved', comment: null } });
    expect(late.status(), await late.text()).toBe(409);
    expect(await storedDecisions(v1), 'a decision on a replaced version was stored').toHaveLength(1);

    /* ── The director approves version 2. ── */
    expect(await needKeys(d.page, 'breakdowns')).toEqual([v2]);
    await d.page.goto('/portal/reviews');
    await pageReady(d.page);
    const newest = d.page.getByTestId('director-breakdown');
    await expect(newest).toHaveCount(1);
    await expect(newest).toHaveAttribute('data-approval', v2);
    await expect(newest).toContainText('(1 earlier version)');
    await newest.getByTestId('director-breakdown-open').click();
    await expect(d.page.getByTestId('approval-doc')).toHaveAttribute('data-version', '2');
    // The same script, unchanged: said in words, and nothing listed as changed.
    await expect(d.page.getByTestId('approval-changes-count')).toHaveText('No scene changed: all 2 scenes read as they did in version 1.');
    await expect(d.page.getByTestId('approval-change')).toHaveCount(0);

    const note = d.page.getByTestId('approval-comment');
    await note.pressSequentially(APPROVAL_NOTE);
    await expect(note).toHaveValue(APPROVAL_NOTE);
    await d.page.getByTestId('approval-approve').click();
    await expect(d.page.getByTestId('approval-state')).toHaveAttribute('data-state', 'approved');
    await expect(d.page.getByTestId('approval-state')).toContainText('Approved by Mira (director)');
    await expect(d.page.locator('[data-testid="approval-decision"][data-kind="approved"]').getByTestId('approval-decision-comment')).toHaveText(APPROVAL_NOTE);
    expect(await storedDecisions(v2)).toEqual([{ kind: 'approved', comment: APPROVAL_NOTE, as_role: 'director', by_user: director.userId }]);
    // Approving twice is refused by the server, not merely hidden.
    const twice = await d.page.request.post(`/api/portal/breakdown-approvals/${v2}/decisions`, { data: { kind: 'approved', comment: null } });
    expect(twice.status(), await twice.text()).toBe(409);
    expect(await needKeys(d.page, 'breakdowns')).toEqual([]);
    expect(await needKeys(page, 'breakdowns')).toEqual([]);

    /* ── Approved, in Scene Studio and on the Scenes tab; version 1 kept, marked as replaced. ── */
    await openStudio(page);
    await expect(card).toHaveAttribute('data-state', 'approved');
    await expect(card.getByTestId('approval-card-version')).toHaveAttribute('data-approval', v2);
    await expect(card.getByTestId('approval-card-state')).toContainText('Approved');
    // And the approval still describes the breakdown on screen: nothing has changed since version 2.
    await expect(card.getByTestId('approval-card-drift')).toHaveAttribute('data-state', 'same');
    await card.getByTestId('approval-card-all').click();
    await expect(page).toHaveURL(new RegExp(`/projects/${org.projectId}/scenes#breakdown-approvals$`));
    await expect(page.getByTestId('approval-history-row')).toHaveCount(2);
    await expect(page.locator(`[data-testid="approval-history-row"][data-approval="${v2}"]`)).toHaveAttribute('data-state', 'approved');
    const replaced = page.locator(`[data-testid="approval-history-row"][data-approval="${v1}"]`);
    await expect(replaced).toHaveAttribute('data-state', 'changes');
    await expect(replaced.getByTestId('approval-history-state')).toContainText('replaced by version 2');

    // The costume team reads the document too, and is offered no decision on it.
    await page.goto(`/breakdown/approvals/${v2}`);
    await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-state', 'approved');
    await expect(page.getByTestId('approval-decide')).toHaveCount(0);
  } finally {
    await d.close();
  }
});

test('a cast member on the production, and a studio elsewhere, get the same words as for an address that holds nothing', async ({ page, context, browser }) => {
  const org = await seedOrg('approval-closed');
  const director = await guest(org, 'Mira', 'director');
  const actor = await guest(org, 'Ana', 'cast');
  const elsewhere = await seedOrg('approval-elsewhere');
  const { scriptId } = await seedWarnedScript(org);
  await useSession(context, org);

  const sent = await page.request.post('/api/breakdown-approvals', { data: { scriptId, to: [director.userId], message: null } });
  expect(sent.status(), await sent.text()).toBe(201);
  const { id } = await sent.json() as { id: string };

  // The studio itself, at an address that holds nothing: the same words.
  await page.goto(`/breakdown/approvals/${NOWHERE_ID}`);
  await expect(page.getByTestId('approval-missing')).toHaveText(NOT_HERE);

  for (const [who, label] of [[actor, 'a cast member on the production'], [elsewhere, 'a designer in another studio']] as const) {
    const other = await as(browser, who);
    try {
      await other.page.goto(`/breakdown/approvals/${id}`);
      await expect(other.page.getByTestId('approval-missing'), label).toHaveText(NOT_HERE);
      await expect(other.page.getByTestId('approval-doc'), label).toHaveCount(0);
      const read = await other.page.request.get(`/api/portal/breakdown-approvals/${id}`);
      expect(read.status(), label).toBe(404);
      const decide = await other.page.request.post(`/api/portal/breakdown-approvals/${id}/decisions`, { data: { kind: 'approved', comment: null } });
      expect(decide.status(), label).toBe(404);
    } finally {
      await other.close();
    }
  }
  expect(await storedDecisions(id), 'somebody who may not open the version decided on it').toEqual([]);

  // Signed out — the director's mailed link opened in another browser: refused in print, with the way in and back.
  const signedOut = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const visitor = await signedOut.newPage();
    await visitor.goto(`/breakdown/approvals/${id}`);
    await expect(visitor.getByTestId('print-no-session')).toBeVisible();
    await expect(visitor.getByTestId('approval-doc')).toHaveCount(0);
    await expect(visitor.locator('input[type="password"]')).toHaveCount(0);
    await expect(visitor.getByTestId('print-sign-in-link'))
      .toHaveAttribute('href', `/sign-in?next=${encodeURIComponent(`/breakdown/approvals/${id}`)}`);
  } finally {
    await signedOut.close();
  }

  // Nobody opened it: the version still says so beside the director's name.
  await page.goto(`/breakdown/approvals/${id}`);
  await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-approval', id);
  await expect(page.locator(`[data-testid="approval-to"] [data-person="${director.userId}"]`)).toContainText('(not opened yet)');
});

test('with no director on the production, the breakdown goes by link to a director without an account, who opens it signed out and decides', async ({ page, context, browser }) => {
  const org = await seedOrg('approval-by-link');
  await seedWarnedScript(org);
  await useSession(context, org);

  await openStudio(page);
  const card = page.getByTestId('approval-card');
  await expect(card).toHaveAttribute('data-state', 'not-sent');
  await card.getByTestId('approval-card-send').click();
  // No director with an account: said, with the way to invite one, and no box to tick for nobody.
  await expect(card.getByTestId('approval-no-director')).toBeVisible();
  await expect(card.getByTestId('approval-no-director').getByRole('link')).toHaveAttribute('href', '/settings?tab=team');
  await expect(card.getByTestId('approval-send-to')).toHaveCount(0);

  // A send to nobody is refused before anything is saved.
  await card.getByTestId('approval-send-button').click();
  await expect(card.getByTestId('approval-send-error')).toHaveText('Enter the director’s name and email address to send it by link.');
  const none = await withOwner((sql) => sql<{ id: string }[]>`select id::text as id from breakdown_approvals where project_id = ${org.projectId}::uuid`);
  expect(none.map((r) => r.id), 'a version was saved with nobody to send it to').toEqual([]);

  // Typed key by key: a field that dropped or reordered characters fails on the stored row below.
  const nameField = card.getByTestId('approval-link-name');
  await nameField.pressSequentially(LINK_NAME);
  await expect(nameField).toHaveValue(LINK_NAME);
  const emailField = card.getByTestId('approval-link-email');
  await emailField.pressSequentially(LINK_EMAIL);
  await expect(emailField).toHaveValue(LINK_EMAIL);
  await card.getByTestId('approval-send-button').click();
  await expect(card.getByTestId('approval-send-done')).toContainText('Sent as version 1.');
  await expect(card.getByTestId('approval-card-drift')).toHaveAttribute('data-state', 'same');

  // The link, shown once to copy. Only its secret's hash is kept, beside the name and address typed.
  const urlField = card.getByTestId('approval-link-url');
  await expect(urlField).toHaveValue(LINK_URL);
  const linkPath = new URL(await urlField.inputValue()).pathname;
  const secret = linkPath.slice(linkPath.lastIndexOf('.') + 1);
  const stored = await withOwner((sql) => sql<{ name: string; email: string; token_sha256: string }[]>`
    select l.name, l.email, l.token_sha256 from breakdown_approval_links l
    join breakdown_approvals a on a.id = l.approval_id where a.project_id = ${org.projectId}::uuid`);
  expect(stored.map((r) => ({ name: r.name, email: r.email, hash: r.token_sha256 })))
    .toEqual([{ name: LINK_NAME, email: LINK_EMAIL, hash: createHash('sha256').update(secret).digest('hex') }]);
  await expect(card.getByTestId('approval-card-version')).toContainText(`to ${LINK_NAME}, by link (not opened yet)`);
  const linksOpened = async (): Promise<boolean[]> => (await withOwner((sql) => sql<{ opened: boolean }[]>`
    select l.first_opened_at is not null as opened from breakdown_approval_links l
    join breakdown_approvals a on a.id = l.approval_id where a.project_id = ${org.projectId}::uuid order by l.created_at, l.id`)).map((r) => r.opened);

  /* ── The director, with no account, opens the link in a browser of their own: no session at all. ── */
  const outside = await browser.newContext();
  try {
    // A link preview (a chat app fetching the page to show it) renders the page without running it: not an opening.
    const preview = await outside.request.get(linkPath);
    expect(preview.status()).toBe(200);
    expect(await linksOpened(), 'a fetch of the page was recorded as the director opening it').toEqual([false]);

    // Nor is the team checking the link from its own signed-in browser. The page reports the opening either way; the
    // report's route receives the session and records nothing for the studio's own browser.
    const isReport = (r: { url: () => string; request: () => { method: () => string } }): boolean =>
      r.url().includes('/opened') && r.request().method() === 'POST';
    const sameSiteReport = page.waitForResponse(isReport);
    await page.goto(linkPath);
    await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-version', '1');
    await expect(page.getByTestId('approval-link-team')).toContainText(`not counted as ${LINK_NAME} opening it`);
    expect((await sameSiteReport).status()).toBe(204);
    expect(await linksOpened()).toEqual([false]);

    // And reached the way the team really reaches it: clicked in webmail or a chat site. That navigation is
    // cross-site, so the sameSite-strict session cookies are withheld and the page renders as if signed out; only
    // the page's own same-origin report carries the session.
    await strictSession(page.context());
    const elsewhere = 'http://director-mail.test/';
    const linkHref = new URL(linkPath, page.url()).href;
    await page.route(elsewhere, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<a id="open-the-link" href="${linkHref}">The costume breakdown</a>`,
    }));
    await page.goto(elsewhere);
    const crossSiteReport = page.waitForResponse(isReport);
    await page.locator('#open-the-link').click();
    await expect(page.getByTestId('approval-doc')).toHaveAttribute('data-version', '1');
    // The render saw no session — the control that this click really was cross-site, so the step tests what it says.
    await expect(page.getByTestId('approval-link-team')).toHaveCount(0);
    expect((await crossSiteReport).status()).toBe(204);
    expect(await linksOpened(), 'the team’s own click from another site was recorded as the director opening it').toEqual([false]);
    await page.unroute(elsewhere);

    const d = await outside.newPage();
    await d.goto(linkPath);
    await linkPageReady(d);
    // Open in the director's browser, the page reports the opening itself (the control for the two above).
    await expect.poll(linksOpened, { message: 'the page, open in a browser, did not report the opening' }).toEqual([true]);
    await expect(d.getByTestId('approval-link-team')).toHaveCount(0);
    const doc = d.getByTestId('approval-doc');
    await expect(doc).toHaveAttribute('data-version', '1');
    await expect(doc).toHaveAttribute('data-state', 'waiting');
    await expect(d.getByTestId('approval-link-note')).toContainText(`Sent to ${LINK_NAME} by link: it opens version 1 of this breakdown only`);
    // A link can be forwarded: its holder is told of this link alone, and the list says it is not everyone.
    await expect(d.getByTestId('approval-to')).toContainText(`${LINK_NAME}, by link`);
    await expect(d.getByTestId('approval-to-link-only')).toHaveCount(1);
    await expect(d.locator('[data-testid="approval-to"] [data-person]')).toHaveCount(0);
    const rows = d.getByTestId('bd-row');
    await expect(rows).toHaveCount(SCENE_KEYS.length);
    expect((await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-scene') ?? ''))).sort()).toEqual([...SCENE_KEYS].sort());
    // Nothing on it needs a session: no way into the studio or the portal is offered.
    await expect(d.locator('a[href="/scene"], a[href="/portal/reviews"], a[href^="/projects/"]')).toHaveCount(0);

    // Asking for changes needs a comment, typed key by key.
    await d.getByTestId('approval-request-changes').click();
    await expect(d.getByTestId('approval-decide-error')).toHaveText('Say what should change in the comment, then press Request changes.');
    const comment = d.getByTestId('approval-comment');
    await comment.pressSequentially(CHANGES);
    await expect(comment).toHaveValue(CHANGES);
    await d.getByTestId('approval-request-changes').click();
    await expect(d.getByTestId('approval-state')).toHaveAttribute('data-state', 'changes');
    const byLink = d.locator('[data-testid="approval-decision"][data-via-link="true"]');
    await expect(byLink).toHaveCount(1);
    await expect(byLink).toContainText(`by ${LINK_NAME} (director, through the link sent to them)`);
    await expect(byLink.getByTestId('approval-decision-comment')).toHaveText(CHANGES);

    await d.getByTestId('approval-approve').click();
    await expect(d.getByTestId('approval-state')).toHaveAttribute('data-state', 'approved');
    await expect(d.locator('[data-testid="approval-decision"][data-via-link="true"]')).toHaveCount(2);
  } finally {
    await outside.close();
  }

  // What the server kept: two decisions, each by the link and by no person, the comment whole.
  const decided = await withOwner((sql) => sql<{ kind: string; comment: string | null; as_role: string; person: boolean; link: boolean }[]>`
    select d.kind, d.comment, d.as_role, d.by_user is not null as person, d.by_link is not null as link
    from breakdown_approval_decisions d join breakdown_approvals a on a.id = d.approval_id
    where a.project_id = ${org.projectId}::uuid order by d.created_at, d.id`);
  expect(decided.map((r) => ({ kind: r.kind, comment: r.comment, as_role: r.as_role, person: r.person, link: r.link }))).toEqual([
    { kind: 'changes', comment: CHANGES, as_role: 'director', person: false, link: true },
    { kind: 'approved', comment: null, as_role: 'director', person: false, link: true },
  ]);

  /* ── The costume team reads it in Scene Studio: approved, and the link opened. ── */
  await openStudio(page);
  await expect(card).toHaveAttribute('data-state', 'approved');
  await expect(card.getByTestId('approval-card-version')).toContainText(`to ${LINK_NAME}, by link (opened)`);

  /* ── A link with one character changed opens nothing, signed out. ── */
  const stranger = await browser.newContext();
  try {
    const s = await stranger.newPage();
    await s.goto(`${linkPath.slice(0, -1)}${linkPath.endsWith('A') ? 'B' : 'A'}`);
    await expect(s.getByTestId('approval-link-unknown')).toContainText(NOT_HERE);
    await expect(s.getByTestId('approval-doc')).toHaveCount(0);

    /* ── Withdrawn by the costume team, the real link opens nothing either; what it decided stays. ── */
    const live = card.getByTestId('approval-link-live');
    await expect(live).toHaveCount(1);
    await live.getByRole('button', { name: `Withdraw ${LINK_NAME}’s link` }).click();
    await expect(card.getByTestId('approval-link-live')).toHaveCount(0);
    await expect(card.getByTestId('approval-card-version')).toContainText(`to ${LINK_NAME}, by link (withdrawn)`);
    await expect(card).toHaveAttribute('data-state', 'approved');
    await s.goto(linkPath);
    await expect(s.getByTestId('approval-link-closed')).toHaveText('The costume team has withdrawn this link. Ask them for a new one.');
    await expect(s.getByTestId('approval-doc')).toHaveCount(0);

    /* ── A new link to the same version, made from the card, opens it again; the withdrawn one still does not. ── */
    await card.getByTestId('approval-card-link').click();
    const form = card.getByTestId('approval-link-form');
    const again = form.getByTestId('approval-link-name');
    await again.pressSequentially(LINK_NAME);
    await expect(again).toHaveValue(LINK_NAME);
    const againEmail = form.getByTestId('approval-link-email');
    await againEmail.pressSequentially(LINK_EMAIL);
    await expect(againEmail).toHaveValue(LINK_EMAIL);
    await form.getByTestId('approval-link-make').click();
    const newUrl = form.getByTestId('approval-link-url');
    await expect(newUrl).toHaveValue(LINK_URL);
    const newPath = new URL(await newUrl.inputValue()).pathname;
    expect(newPath, 'the new link is the withdrawn one').not.toBe(linkPath);
    await s.goto(newPath);
    await linkPageReady(s);
    await expect(s.getByTestId('approval-doc')).toHaveAttribute('data-version', '1');
    await expect(s.getByTestId('approval-decide')).toBeVisible();
    await s.goto(linkPath);
    await expect(s.getByTestId('approval-link-closed')).toBeVisible();
  } finally {
    await stranger.close();
  }
});
