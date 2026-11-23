/**
 * POWERPOINT EXPORT (D40) — Update 5, Prompt 13d.
 *
 * What is asserted, by downloading each deck and reading its slides' XML (the
 * file is a zip; it is opened here with no library, from its central
 * directory, so the check is on the file a person would open):
 *
 *   - Research: a title slide, the answer with its citations, and a sources
 *     slide; the answer's text is in the deck, under the line naming who wrote
 *     it and from how many sources, and each source is named by its label.
 *   - The proposal: a title slide plus one slide per section switched on —
 *     switching one off takes its slide away — in the page's own words, so a
 *     part with nothing in it says why rather than being left blank.
 */
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

import { expect, test, type Download, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/** Every file in a zip, by name, from its central directory (stored or deflated). */
function unzip(buf: Buffer): Map<string, string> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip: no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, string>();
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`not a central directory entry at ${at}`);
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (method === 0) out.set(name, data.toString('utf8'));
    else if (method === 8) out.set(name, inflateRawSync(data).toString('utf8'));
    else throw new Error(`${name}: compression method ${method} is not read here`);
    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** The deck's slides' XML, in slide order (ppt/slides/slide1.xml, slide2.xml, …). */
async function slidesOf(download: Download): Promise<string[]> {
  const path = await download.path();
  const files = unzip(readFileSync(path));
  const names = [...files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)?.[1]) - Number(/(\d+)\.xml$/.exec(b)?.[1]));
  return names.map((n) => files.get(n) ?? '');
}

async function downloadOf(page: Page, testid: string): Promise<Download> {
  const waiting = page.waitForEvent('download');
  await page.getByTestId(testid).click();
  return waiting;
}

test('research downloads as a deck: a title slide, the answer with its citations, and a sources slide', async ({ page, context }) => {
  const org = await seedOrg('pptx-research');
  await useSession(context, org);
  await withOwner((sql) => sql`insert into saved_articles (org_id, title, url, created_by)
    values (${org.orgId}, 'Gabardine for the night watch', 'https://notes.example/gabardine', ${org.userId}::uuid)`);
  await page.goto('/research');
  await pageReady(page);
  await page.getByTestId('research-question').pressSequentially('gabardine');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-point')).toHaveCount(1);
  await page.getByTestId('research-write').click();
  await expect(page.getByTestId('research-answer-by')).toHaveText('Written by the FAKE provider (no model ran) from 1 of your sources');
  await expect(page.getByTestId('research-answer-paragraph')).toHaveCount(1);

  const download = await downloadOf(page, 'research-ppt');
  expect(download.suggestedFilename()).toBe('costume-ai-research.pptx');
  const slides = await slidesOf(download);
  expect(slides, 'a title slide, the answer, and the sources').toHaveLength(3);
  expect(slides[0]).toContain('Costume AI Research');
  expect(slides[0]).toContain('gabardine');
  expect(slides[1]).toContain('The answer');
  expect(slides[1]).toContain('Written by the FAKE provider (no model ran) from 1 of your sources');
  expect(slides[1]).toContain('FAKE ANSWER, no model ran: source S1 is');
  expect(slides[1]).toContain('[S1]');
  expect(slides[2]).toContain('Sources');
  expect(slides[2]).toContain('S1. Saved link — Gabardine for the night watch (https://notes.example/gabardine)');
});

test('the proposal downloads as a deck: a title slide and one slide per section switched on', async ({ page, context }) => {
  const org = await seedOrg('pptx-proposal');
  await useSession(context, org);
  await page.goto(`/projects/${org.projectId}/proposal`);
  await expect(page.getByTestId('proposal-document')).toBeVisible();

  const all = await slidesOf(await downloadOf(page, 'proposal-ppt'));
  // Nine sections, every one on: the cover is the title slide, the other eight a slide each.
  expect(all).toHaveLength(9);
  expect(all[0]).toContain('pptx-proposal Feature');
  expect(all[0]).toContain('Costume design proposal');
  expect(all.findIndex((x) => x.includes('Scenes &amp; script'))).toBeGreaterThan(0);
  // A part with nothing in it says why, as the page does.
  expect(all.some((x) => x.includes('No script has been read yet, so there are no scenes.'))).toBe(true);
  expect(all.some((x) => x.includes('No timeline yet.'))).toBe(true);

  // Timeline off: its slide goes, and nothing else does.
  await page.getByTestId('proposal-toggle-timeline').click();
  await expect(page.getByTestId('proposal-toggle-timeline')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('proposal-section-timeline')).toHaveCount(0);
  const fewer = await slidesOf(await downloadOf(page, 'proposal-ppt'));
  expect(fewer).toHaveLength(8);
  expect(fewer.some((x) => x.includes('No timeline yet.'))).toBe(false);
});
