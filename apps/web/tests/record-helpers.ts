/**
 * Seeding a production's records (Update 5, Prompt 3) for a spec, in the
 * screens' own shapes, through the app's records route with the page's own
 * session — the same path the screens write by. It replaces `keep()` for the
 * collections that moved off the browser.
 */
import { expect, type Page } from '@playwright/test';

const DOCS = new Set(['details', 'proposal']);

/** `removed`: ids taken out of a list — a list save never deletes what it merely leaves out. */
export async function seedRecord(page: Page, projectId: string, collection: string, value: unknown, removed: string[] = []): Promise<void> {
  const body = DOCS.has(collection) ? value : { items: value, removed };
  const r = await page.request.put(`/api/project-records/${projectId}/records/${collection}`, { data: body });
  expect(r.status(), `seeding ${collection}: ${await r.text()}`).toBe(200);
}

/**
 * Seeding the organisation's knowledge (Update 5, Prompt 4): `parts` is the
 * collection's parts as the API holds them, e.g. `{ folders: [...], articles: [...] }`.
 */
export async function seedKnowledge(page: Page, collection: string, parts: Record<string, unknown[]>): Promise<void> {
  const body = Object.fromEntries(Object.entries(parts).map(([name, items]) => [name, { items, removed: [] }]));
  const r = await page.request.put(`/api/knowledge/${collection}`, { data: body });
  expect(r.status(), `seeding ${collection}: ${await r.text()}`).toBe(200);
}
