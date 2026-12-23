/**
 * SETTING UP SIR'S ASSISTANT FOR A SPEC ABOUT THE CHAT CORNER (assistant-chat.spec.ts, ai-helper.spec.ts), through
 * his admin routes (lib/assistant-contract.ts) as a platform admin made by SQL, as cms-site.spec.ts makes one.
 *
 * The assistant's switch, pages and library are the platform's, shared by every spec in the run, so each spec takes
 * what it changes back: `restore` puts the settings and messages it read back as they were.
 *
 * The corner is the assistant only while the switch is on AND the library has a searched item: a fresh database has
 * the switch on and the library empty, which leaves the members' helper. A spec that wants the assistant adds a note.
 *
 * 0245: a website writes its answers with AI by default. A spec about the corner starts with Costume AI's own
 * website QUOTING (its "Write answers with AI" off), because that is the shape these specs were written to check;
 * a spec about written answers turns it on with `setWriting`. `restore` puts the switch back as it was found.
 */
import { randomBytes } from 'node:crypto';

import { expect, type APIRequestContext, type Browser, type BrowserContext } from '@playwright/test';

import type {
  AssistantAdminState, AssistantConfig, AssistantItem, AssistantMessages, AssistantNoteInput, AssistantOutputs, AssistantOutputsInput, AssistantPage,
  AssistantPageInput, AssistantSettings,
} from '../lib/assistant-contract';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

export interface AssistantAdmin {
  ctx: BrowserContext;
  request: APIRequestContext;
  /** The settings and messages as they were before the spec changed anything. */
  before: { settings: AssistantSettings; messages: AssistantMessages };
  /** Costume AI's own website's answer settings (0245) as they were, put back by `restore`; absent for an admin a
   *  spec made itself, which changed none. */
  outputsBefore?: AssistantOutputs;
}

const OUTPUTS = '/api/admin/cms/assistant/outputs';
const inputOf = (o: AssistantOutputs, aiAnswers: boolean): AssistantOutputsInput =>
  ({ aiAnswers, longAs: o.longAs, longPages: o.longPages, capUsd: o.capUsd, letterhead: o.letterhead });

async function outputsRead(request: APIRequestContext, website: string | null): Promise<AssistantOutputs> {
  const r = await request.get(`${OUTPUTS}${website === null ? '' : `?website=${encodeURIComponent(website)}`}`);
  expect(r.status(), `the website's answer settings: ${await r.text()}`).toBe(200);
  return await r.json() as AssistantOutputs;
}

/** 0245: a website's "Write answers with AI" (Costume AI's own when `website` is null), everything else as it is. */
export async function setWriting(admin: AssistantAdmin, on: boolean, website: string | null = null): Promise<void> {
  const now = await outputsRead(admin.request, website);
  const r = await admin.request.put(`${OUTPUTS}${website === null ? '' : `?website=${encodeURIComponent(website)}`}`, { data: inputOf(now, on) });
  expect(r.status(), `the website's answer settings: ${await r.text()}`).toBe(200);
}

/** A platform admin in a browser context of their own, and the assistant's settings as they stood. */
export async function assistantAdmin(browser: Browser, label: string): Promise<AssistantAdmin> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  const state = await adminState(ctx.request);
  const outputsBefore = await outputsRead(ctx.request, null);
  const admin: AssistantAdmin = { ctx, request: ctx.request, before: { settings: state.settings, messages: state.messages }, outputsBefore };
  await setWriting(admin, false);
  return admin;
}

export async function adminState(request: APIRequestContext): Promise<AssistantAdminState> {
  const r = await request.get('/api/admin/cms/assistant');
  expect(r.status(), `the assistant's admin state: ${await r.text()}`).toBe(200);
  return await r.json() as AssistantAdminState;
}

/** The settings, changed by `change` from those the spec found, with the messages as they were. */
export async function setSettings(admin: AssistantAdmin, change: Partial<AssistantSettings>): Promise<void> {
  const r = await admin.request.put('/api/admin/cms/assistant/settings', { data: { settings: { ...admin.before.settings, ...change }, messages: admin.before.messages } });
  expect(r.status(), `the assistant's settings: ${await r.text()}`).toBe(200);
}

export async function addNote(admin: AssistantAdmin, note: Omit<AssistantNoteInput, 'projectId'>): Promise<AssistantItem> {
  /* The customer side sends no project, so the API reads the first project's library: the note goes there. */
  const state = await adminState(admin.request);
  const project = state.projects[0];
  expect(project, 'the assistant has no project to add a note to').toBeDefined();
  const r = await admin.request.post('/api/admin/cms/assistant/items', { data: { projectId: project?.id ?? '', ...note } satisfies AssistantNoteInput });
  expect(r.ok(), `adding a note: ${await r.text()}`).toBe(true);
  const item = await r.json() as AssistantItem;
  expect(item.status, 'the note was not indexed, so nothing could find it').toBe('indexed');
  return item;
}

export async function addPage(admin: AssistantAdmin, input: AssistantPageInput): Promise<AssistantPage> {
  const r = await admin.request.post('/api/admin/cms/assistant/pages', { data: input });
  expect(r.ok(), `adding a page opening: ${await r.text()}`).toBe(true);
  return await r.json() as AssistantPage;
}

/** Everything the spec changed, taken back; each step tried whatever happened to the one before. */
export async function restore(admin: AssistantAdmin, made: { itemIds: string[]; pageIds: string[] }): Promise<void> {
  const problems: string[] = [];
  for (const id of made.itemIds) {
    const r = await admin.request.delete(`/api/admin/cms/assistant/items/${encodeURIComponent(id)}`).catch(() => null);
    if (r === null || !r.ok()) problems.push(`item ${id}`);
  }
  for (const id of made.pageIds) {
    const r = await admin.request.delete(`/api/admin/cms/assistant/pages/${encodeURIComponent(id)}`).catch(() => null);
    if (r === null || !r.ok()) problems.push(`page ${id}`);
  }
  const r = await admin.request.put('/api/admin/cms/assistant/settings', { data: admin.before }).catch(() => null);
  if (r === null || !r.ok()) problems.push('the settings');
  const was = admin.outputsBefore;
  if (was !== undefined) {
    const w = await admin.request.put(OUTPUTS, { data: inputOf(was, was.aiAnswers) }).catch(() => null);
    if (w === null || !w.ok()) problems.push('the answer settings');
  }
  await admin.ctx.close();
  expect(problems, 'what the spec changed in the assistant could not all be put back').toEqual([]);
}

/** The corner's config for a page, as anybody reads it. */
export async function publicConfig(request: APIRequestContext, path: string): Promise<AssistantConfig> {
  const r = await request.get(`/api/assistant/config?path=${encodeURIComponent(path)}`);
  expect(r.status(), `the corner's config: ${await r.text()}`).toBe(200);
  const config = await r.json() as AssistantConfig;
  expect(config.on, 'the assistant is not on for this page: its switch is off, or nothing in its library is searched').toBe(true);
  return config;
}

/**
 * A word nothing else in the library holds. Letters only — sir's search reads runs of letters a–z, so a digit would
 * split it — from a–p between "zq" and "x": no stem rule (-ing, -ed, -es, -s) touches its end, and it cannot spell
 * his "stuck" or "confus", which would make the question a cry for help instead.
 */
export function uniqueWord(): string {
  return `zq${randomBytes(5).toString('hex').replace(/[0-9]/g, (d) => 'ghijklmnop'.charAt(Number(d)))}x`;
}
