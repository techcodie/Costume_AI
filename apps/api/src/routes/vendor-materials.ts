/**
 * A SUPPLIER'S PRICE LIST — preview36's Fabric Library (0196).
 *
 * preview36's Tailors page ends on a fabric supplier; its card opens "Fabric
 * Library — Available materials", each with a price per metre or per piece, and
 * "Add Fabric" puts one into the costing. These routes keep that list. Adding a
 * material to a costing is the budget's own route (`POST /v1/projects/:id/
 * budget-lines`, category 'material'), so the line carries the price agreed on
 * the day and every lock, archive and currency rule the budget already has.
 *
 *   GET    /v1/vendors/:id/materials
 *   POST   /v1/vendors/:id/materials           { name, unit, priceMinor, currency?, note? }
 *   DELETE /v1/vendors/:id/materials/:material
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** budget_lines' goods units, so a material always fits a costing line (0092's `budget_lines_unit_valid`). */
export const MATERIAL_UNITS = ['m', 'pc', 'set', 'pair', 'lot'] as const;
const MAX_PRICE_MINOR = 100_000_000_000;

interface Row { id: string; name: string; unit: string; price_minor: string | number; currency: string; note: string | null; created_at: Date }

const shown = (r: Row) => ({
  id: r.id, name: r.name, unit: r.unit, priceMinor: Number(r.price_minor), currency: r.currency, note: r.note, createdAt: r.created_at.toISOString(),
});

async function vendorOf(tx: OrgTx, id: string): Promise<{ id: string; name: string } | null> {
  if (!UUID.test(id)) return null;
  const [v] = await tx<{ id: string; name: string }[]>`select id, name from vendors where id = ${id}::uuid`;
  return v ?? null;
}

async function list(tx: OrgTx, vendorId: string) {
  const rows = await tx<Row[]>`
    select id, name, unit, price_minor, currency, note, created_at from vendor_materials
    where vendor_id = ${vendorId}::uuid order by lower(name), id`;
  return rows.map(shown);
}

type Read = { ok: true; value: { name: string; unit: string; priceMinor: number; currency: string; note: string | null } } | { ok: false; error: string };

function read(body: Record<string, unknown>): Read {
  const unknownKeys = Object.keys(body).filter((k) => !['name', 'unit', 'priceMinor', 'currency', 'note'].includes(k));
  if (unknownKeys.length > 0) return { ok: false, error: `unknown field(s): ${unknownKeys.join(', ')}` };
  const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
  if (name === '' || name.length > 120) return { ok: false, error: 'Name the material in 1 to 120 characters.' };
  const unit = body['unit'];
  if (typeof unit !== 'string' || !(MATERIAL_UNITS as readonly string[]).includes(unit)) {
    return { ok: false, error: `Choose a unit: ${MATERIAL_UNITS.join(', ')}.` };
  }
  const price = body['priceMinor'];
  if (typeof price !== 'number' || !Number.isInteger(price) || price < 0 || price > MAX_PRICE_MINOR) {
    return { ok: false, error: 'Give a price of zero or more.' };
  }
  const currency = body['currency'] === undefined ? 'INR' : body['currency'];
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return { ok: false, error: 'A currency is three capital letters, such as INR.' };
  const rawNote = body['note'];
  if (rawNote !== undefined && rawNote !== null && typeof rawNote !== 'string') return { ok: false, error: 'A note is words.' };
  const note = typeof rawNote === 'string' && rawNote.trim() !== '' ? rawNote.trim() : null;
  if (note !== null && note.length > 500) return { ok: false, error: 'Keep a note to 500 characters.' };
  return { ok: true, value: { name, unit, priceMinor: price, currency, note } };
}

export function registerVendorMaterials(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/vendors/:id/materials', orgRoute(async ({ tx, request, reply }) => {
    const v = await vendorOf(tx, (request.params as { id: string }).id);
    if (v === null) return reply.code(404).send({ error: 'That supplier is not in this studio’s directory.' });
    return { vendor: v, units: MATERIAL_UNITS, materials: await list(tx, v.id) };
  }));

  app.post('/v1/vendors/:id/materials', orgRoute(async ({ tx, membership, request, reply }) => {
    const v = await vendorOf(tx, (request.params as { id: string }).id);
    if (v === null) return reply.code(404).send({ error: 'That supplier is not in this studio’s directory.' });
    const r = read((request.body ?? {}) as Record<string, unknown>);
    if (!r.ok) return reply.code(400).send({ error: r.error });
    const m = r.value;
    const [made] = await tx<{ id: string }[]>`
      insert into vendor_materials (org_id, vendor_id, name, unit, price_minor, currency, note, created_by)
      values (${membership.orgId}::uuid, ${v.id}::uuid, ${m.name}, ${m.unit}, ${m.priceMinor}, ${m.currency}, ${m.note}, ${membership.userId}::uuid)
      on conflict (vendor_id, lower(btrim(name))) do nothing returning id`;
    if (made === undefined) return reply.code(409).send({ error: `${v.name} already lists ${m.name}.` });
    return reply.code(201).send({ id: made.id, materials: await list(tx, v.id) });
  }));

  app.delete('/v1/vendors/:id/materials/:material', orgRoute(async ({ tx, request, reply }) => {
    const { id, material } = request.params as { id: string; material: string };
    const v = await vendorOf(tx, id);
    if (v === null || !UUID.test(material)) return reply.code(404).send({ error: 'That material is not on this supplier’s list.' });
    const gone = await tx`delete from vendor_materials where id = ${material}::uuid and vendor_id = ${v.id}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'That material is not on this supplier’s list.' });
    return { materials: await list(tx, v.id) };
  }));
}
