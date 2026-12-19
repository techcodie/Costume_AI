/**
 * SETTING UP SIR'S ASSISTANT FOR A SPEC ABOUT THE CHAT CORNER (assistant-chat.spec.ts, ai-helper.spec.ts), through
 * his admin routes (lib/assistant-contract.ts) as a platform admin made by SQL, as cms-site.spec.ts makes one.
 *
 * The assistant's switch, pages and library are the platform's, shared by every spec in the run, so each spec takes
 * what it changes back: `restore` puts the settings and messages it read back as they were.
 *
 * The corner is the assistant only while the switch is on AND the library has a searched item: a fresh database has
 * the switch on and the library empty, which leaves the members' helper. A spec that wants the assistant adds a note.
 */
import { randomBytes } from 'node:crypto';

import { expect, type APIRequestContext, type Browser, type BrowserContext } from '@playwright/test';

import type {
  AssistantAdminState, AssistantConfig, AssistantItem, AssistantMessages, AssistantNoteInput, AssistantPage, AssistantPageInput, AssistantSettings,
} from '../lib/assistant-contract';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

export interface AssistantAdmin {
  ctx: BrowserContext;
  request: APIRequestContext;
  /** The settings and messages as they were before the spec changed anything. */
  before: { settings: AssistantSettings; messages: AssistantMessages };
}

/** A platform admin in a browser context of their own, and the assistant's settings as they stood. */
export async function assistantAdmin(browser: Browser, label: string): Promise<AssistantAdmin> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  const state = await adminState(ctx.request);
  return { ctx, request: ctx.request, before: { settings: state.settings, messages: state.messages } };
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
