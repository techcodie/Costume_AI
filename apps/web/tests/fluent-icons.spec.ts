/**
 * THE VENDORED COLOUR ICONS ARE WHAT THEY SAY THEY ARE (Update 5, Prompt 17.4).
 *
 * `public/icons/fluent/` holds Microsoft's Fluent Emoji "Color" SVGs, copied
 * in under the MIT licence (D26). Three claims, each read from the files:
 *
 *   - the manifest and the folder name the same icons, as sets — a slug with
 *     no file is a broken picture on screen, a file with no slug is an asset
 *     nothing can ask for by name (FluentIcon only accepts manifest slugs);
 *   - the licence travels with them, as the licence requires;
 *   - each file is a plain picture: an SVG with no script, no event handler
 *     and nothing fetched from elsewhere. They are drawn through <img>, which
 *     runs no script anyway, but a file that carried one would be one copy
 *     away from somewhere that does.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/icons/fluent');

test.describe('the Fluent colour icons', () => {
  test('the manifest and the folder name the same icons, and the licence is beside them', () => {
    const manifest = JSON.parse(readFileSync(path.join(DIR, 'manifest.json'), 'utf8')) as Record<string, string>;
    const slugs = Object.keys(manifest).sort();
    const files = readdirSync(DIR).filter((f) => f.endsWith('.svg')).map((f) => f.replace(/\.svg$/, '')).sort();
    // Non-vacuity: the twenty-six the prompt names (areas and roles) at least.
    expect(slugs.length, 'the manifest is empty or nearly so').toBeGreaterThanOrEqual(26);
    expect(files).toEqual(slugs);
    for (const [slug, name] of Object.entries(manifest)) {
      expect(slug, `${slug} is not a kebab-case slug`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(name.trim(), `${slug} has no emoji name`).not.toBe('');
    }
    const licence = readFileSync(path.join(DIR, 'LICENSE'), 'utf8');
    expect(licence).toContain('MIT License');
    expect(licence).toContain('Copyright (c) Microsoft Corporation.');
  });

  test('every icon is a plain SVG picture: no script, no handler, nothing fetched from elsewhere', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.svg'));
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const f of files) {
      const svg = readFileSync(path.join(DIR, f), 'utf8');
      if (!svg.trimStart().startsWith('<svg')) offenders.push(`${f}: does not start with <svg`);
      if (/<script|<foreignObject|javascript:/i.test(svg)) offenders.push(`${f}: carries script or foreign content`);
      if (/\son[a-z]+\s*=/i.test(svg)) offenders.push(`${f}: carries an event handler`);
      if (/(?:xlink:)?href\s*=\s*["'](?!#)/i.test(svg)) offenders.push(`${f}: references something outside itself`);
    }
    expect(offenders).toEqual([]);
  });
});
