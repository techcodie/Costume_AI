/**
 * THE BIG-DATA WITNESSES CAN FAIL (tests/big-data-witnesses.ts). A witness that passes on the frame's own text, or
 * on a table the amplifier never touched, proves nothing about the big data; these hold the parts that decide it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FRAME_PARTS, MARKER, WITNESSES, WITNESS_FLOOR, witnessFor, witnessTablesNotGrown } from '../tests/big-data-witnesses';
import { planFor, type Slots } from '../tests/no-break-plan';

const grownAll = WITNESSES.map((w) => ({ table: w.table, added: 15, note: null }));
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string): string => readFileSync(path.join(WEB, file), 'utf8');

describe('the big-data witnesses', () => {
  it('are each a page the designer opens, or the check would never run', () => {
    const slots: Slots = { project: 'p1', character: 'c1', performer: 'a1', vendor: 'v1', request: 'r1', spec: 's1', script: 'sc1', costume: 'k1' };
    const designer = planFor(slots).roles.find((r) => r.role.name === 'designer');
    expect(designer).toBeDefined();
    const opened = new Set((designer?.urls ?? []).map((u) => u.split('?')[0]));
    expect(WITNESSES.length).toBeGreaterThan(5);
    for (const w of WITNESSES) expect(opened.has(w.path), w.path).toBe(true);
  });

  it('pair each page with the table its FIRST view lists, which is not always the one its name suggests', () => {
    // The sweep opens each address as the plan lists it and clicks nothing, so a witness counts the view the page
    // opens on. Each line below is a fact a pairing rests on: if one moves, re-read which table that view lists.
    // /tailor-requests opens a designer on the workshop directory (the 'dir' pill); the requests are the 'req' pill.
    expect(read('app/tailor-requests/page.tsx')).toMatch(/const pill: TailorPill = composing \? 'req' : [^;\n]*\? asked : 'dir';/);
    expect(read('components/people/TailorStudio.tsx'))
      .toMatch(/if \(pill === 'dir' && workshops === null\) \{\s+const r = await people<\{ workshops: Workshop\[\] \}>\('GET', '\/api\/tailor-directory'\);/);
    // The directory lists vendors of kind 'tailor': the kind a vendor gets when none is named, as the seed's are not.
    expect(read('../api/src/routes/people-studio.ts')).toMatch(/from vendors v where v\.kind = 'tailor' and v\.retired_at is null/);
    const schema = read('../../packages/db/src/schema.ts');
    const at = schema.indexOf("export const vendors = pgTable('vendors', {");
    expect(at).toBeGreaterThan(-1);
    const vendorsTable = schema.slice(at, schema.indexOf('\nexport const ', at + 1));
    expect(vendorsTable).toContain("kind: text('kind').notNull().default('tailor')");
    expect(read('tests/big-data-seed.ts')).toMatch(/insert into vendors \(org_id, name, created_by\) values \(\$\{orgId\}::uuid, \$\{`\$\{MARKER\}/);
    expect(witnessFor('/tailor-requests')?.table).toBe('vendors');
    // /designer/clients opens on the production houses (the 'houses' sub-tab); the personal clients are the other one.
    const clients = read('components/DesignerScreens.tsx');
    expect(clients).toMatch(/const \[sub, setSub\] = useState<'houses' \| 'personal'>\('houses'\);/);
    expect(clients).toMatch(/fetch\('\/api\/production-houses'\)/);
    expect(witnessFor('/designer/clients')?.table).toBe('production_houses');
  });

  it('are found by address, the query left off, and never by position', () => {
    expect(witnessFor('/notes?production=p1')?.table).toBe('notepad_notes');
    expect(witnessFor('/notes/abc')).toBeUndefined();
    expect(witnessFor('/settings')).toBeUndefined();
  });

  it('name every witness table the amplifier did not grow, with its reason', () => {
    expect(witnessTablesNotGrown(grownAll)).toEqual([]);
    const projectsAlone = grownAll.map((a) => a.table === 'projects'
      ? { table: 'projects', added: 0, note: "left alone: a required stored object's address" } : a);
    expect(witnessTablesNotGrown(projectsAlone)).toEqual(["projects (/projects): left alone: a required stored object's address"]);
    const vendorsMissing = grownAll.filter((a) => a.table !== 'vendors');
    // Two pages list vendors, and each would be checked on a short list, so each is named.
    expect(witnessTablesNotGrown(vendorsMissing)).toEqual([
      'vendors (/vendors): the amplifier returned no row for it',
      'vendors (/tailor-requests): the amplifier returned no row for it',
    ]);
  });

  it('ask for more marked rows than the seed draws before it is amplified', () => {
    // Before amplification: at most two marker rows a witness table, each naming the marker at most three times.
    expect(WITNESS_FLOOR).toBeGreaterThan(2 * 3);
    // After it: one marker row and its 15 copies (big-data.sql gives a table of one to eight rows 15 copies each).
    expect(WITNESS_FLOOR).toBeLessThanOrEqual(16);
    expect(MARKER).toMatch(/^[A-Z][a-z]+$/);
  });

  it('leave the frame out: the crumbs, the page head and the side menu, which name the marker on every page', () => {
    for (const part of ['.pageshell__crumbs', '.pageshell__svhead', '[data-testid="sidebar"]', '[data-testid="ctxbar"]']) {
      expect(FRAME_PARTS, part).toContain(part);
    }
  });
});
