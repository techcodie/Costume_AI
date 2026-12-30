/**
 * CLOSET, beyond the list of pieces (designer-home's CLOSET): the work canvas — pieces planned on the week's days
 * and on occasions — and the Lookbook of looks composed on a board (0257).
 *
 * Every piece a client names is read through RLS before it is written: a foreign key is checked without row
 * security, so without that read one org could pin another's piece to its own canvas.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';

const SLOT = /^(d:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)|o:.{1,40})$/;
const MAX_PIECES = 60;

interface Place { itemId: string; x: number; y: number; scale: number; z: number }
interface Look { name: string; slot: string | null; tags: string[]; notes: string | null; items: Place[] }

const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function readPlace(v: unknown): Place | null {
  if (typeof v !== 'object' || v === null) return null;
  const p = v as Record<string, unknown>;
  const { itemId, x, y, scale, z } = p;
  if (typeof itemId !== 'string' || !UUID.test(itemId) || !whole(x, 0, 4000) || !whole(y, 0, 4000) || !whole(scale, 40, 220) || !whole(z, 0, 1000)) return null;
  return { itemId: itemId.toLowerCase(), x, y, scale, z };
}

function readLook(body: Record<string, unknown>): Look | { error: string } {
  const unknown = unknownFields(body, ['name', 'slot', 'tags', 'notes', 'items']);
  if (unknown.length > 0) return { error: `unknown field(s): ${unknown.join(', ')}` };
  const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
  if (name === '' || name.length > 120) return { error: 'name is required, 120 characters or fewer' };
  const slot = body['slot'] ?? null;
  if (slot !== null && (typeof slot !== 'string' || !SLOT.test(slot))) return { error: 'slot must be a day or an occasion' };
  const tags = body['tags'] ?? [];
  if (!Array.isArray(tags) || tags.length > 6 || !tags.every((t): t is string => typeof t === 'string' && t.trim() !== '' && t.length <= 20)) return { error: 'tags must be up to 6 short words' };
  const rawNotes = body['notes'] ?? '';
  if (typeof rawNotes !== 'string' || rawNotes.trim().length > 2000) return { error: 'notes must be 2000 characters or fewer' };
  const raw = body['items'];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_PIECES) return { error: `items must hold 1 to ${MAX_PIECES} pieces` };
  const items: Place[] = [];
  for (const one of raw) {
    const place = readPlace(one);
    if (place === null) return { error: 'each item needs a piece and its place on the board' };
    if (items.some((i) => i.itemId === place.itemId)) return { error: 'a piece can be on the board once' };
    items.push(place);
  }
  return { name, slot, tags, notes: rawNotes.trim() === '' ? null : rawNotes.trim(), items };
}

/** True when every id is one of this org's closet pieces (read through RLS). */
async function allInCloset(tx: OrgTx, ids: readonly string[]): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`select id from library_items where library = 'closet' and id = any(${ids as string[]}::uuid[])`;
  return rows.length === new Set(ids).size;
}

async function writePlaces(tx: OrgTx, orgId: string, lookId: string, items: readonly Place[]): Promise<void> {
  for (const i of items) {
    await tx`insert into closet_look_items (look_id, item_id, org_id, x, y, scale_pct, z)
             values (${lookId}::uuid, ${i.itemId}::uuid, ${orgId}::uuid, ${i.x}, ${i.y}, ${i.scale}, ${i.z})`;
  }
}

async function plan(tx: OrgTx, orgId: string, slot: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    await tx`insert into closet_plan (org_id, slot, item_id) values (${orgId}::uuid, ${slot}, ${id}::uuid) on conflict do nothing`;
  }
}

export function registerCloset(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/closet/board', orgRoute(async ({ tx }) => {
    const planned = await tx<{ slot: string; item_id: string }[]>`select slot, item_id from closet_plan order by created_at, item_id`;
    const occasions = await tx<{ name: string }[]>`select name from closet_occasions order by created_at, id`;
    const looks = await tx<{ id: string; name: string; slot: string | null; tags: string[]; notes: string | null; updated_at: Date }[]>`
      select id, name, slot, tags, notes, updated_at from closet_looks order by updated_at desc, id`;
    const places = await tx<{ look_id: string; item_id: string; x: number; y: number; scale_pct: number; z: number }[]>`
      select look_id, item_id, x, y, scale_pct, z from closet_look_items order by z, item_id`;
    return {
      plan: planned.map((p) => ({ slot: p.slot, itemId: p.item_id })),
      occasions: occasions.map((o) => o.name),
      looks: looks.map((l) => ({
        id: l.id, name: l.name, slot: l.slot, tags: l.tags, notes: l.notes, updatedAt: l.updated_at.toISOString(),
        items: places.filter((p) => p.look_id === l.id).map((p) => ({ itemId: p.item_id, x: p.x, y: p.y, scale: p.scale_pct, z: p.z })),
      })),
    };
  }));

  app.post('/v1/closet/plan', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const { slot, itemIds } = body;
    if (typeof slot !== 'string' || !SLOT.test(slot)) return reply.code(400).send({ error: 'slot must be a day or an occasion' });
    if (!Array.isArray(itemIds) || itemIds.length === 0 || itemIds.length > MAX_PIECES || !itemIds.every((i): i is string => typeof i === 'string' && UUID.test(i))) {
      return reply.code(400).send({ error: `itemIds must hold 1 to ${MAX_PIECES} pieces` });
    }
    const ids = itemIds.map((i) => i.toLowerCase());
    if (!(await allInCloset(tx, ids))) return reply.code(404).send({ error: 'piece not found' });
    await plan(tx, membership.orgId, slot, ids);
    return reply.code(204).send(undefined);
  }));

  app.delete('/v1/closet/plan', orgRoute(async ({ tx, request, reply }) => {
    const { slot, itemId } = request.query as { slot?: string; itemId?: string };
    if (slot === undefined || itemId === undefined || !SLOT.test(slot) || !UUID.test(itemId)) return reply.code(400).send({ error: 'slot and itemId are required' });
    await tx`delete from closet_plan where slot = ${slot} and item_id = ${itemId}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/closet/occasions', orgRoute(async ({ tx, membership, request, reply }) => {
    const raw = ((request.body ?? {}) as Record<string, unknown>)['name'];
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name === '' || name.length > 40) return reply.code(400).send({ error: 'name is required, 40 characters or fewer' });
    const added = await tx<{ id: string }[]>`
      insert into closet_occasions (org_id, name) values (${membership.orgId}::uuid, ${name}) on conflict do nothing returning id`;
    if (added.length === 0) return reply.code(409).send({ error: 'That occasion already exists' });
    return reply.code(201).send({ name });
  }));

  app.post('/v1/closet/looks', orgRoute(async ({ tx, membership, request, reply }) => {
    const look = readLook((request.body ?? {}) as Record<string, unknown>);
    if ('error' in look) return reply.code(400).send({ error: look.error });
    if (!(await allInCloset(tx, look.items.map((i) => i.itemId)))) return reply.code(404).send({ error: 'piece not found' });
    const [row] = await tx<{ id: string }[]>`
      insert into closet_looks (org_id, name, slot, tags, notes, created_by)
      values (${membership.orgId}::uuid, ${look.name}, ${look.slot}, ${look.tags}, ${look.notes}, ${membership.userId}::uuid) returning id`;
    if (row === undefined) throw new Error('impossible: the look insert returned no row');
    await writePlaces(tx, membership.orgId, row.id, look.items);
    if (look.slot !== null) await plan(tx, membership.orgId, look.slot, look.items.map((i) => i.itemId));
    return reply.code(201).send({ id: row.id });
  }));

  app.patch('/v1/closet/looks/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'look id must be a uuid' });
    const look = readLook((request.body ?? {}) as Record<string, unknown>);
    if ('error' in look) return reply.code(400).send({ error: look.error });
    if (!(await allInCloset(tx, look.items.map((i) => i.itemId)))) return reply.code(404).send({ error: 'piece not found' });
    const updated = await tx<{ id: string }[]>`
      update closet_looks set name = ${look.name}, slot = ${look.slot}, tags = ${look.tags}, notes = ${look.notes}, updated_at = now()
      where id = ${id}::uuid returning id`;
    if (updated.length === 0) return reply.code(404).send({ error: 'look not found' });
    await tx`delete from closet_look_items where look_id = ${id}::uuid`;
    await writePlaces(tx, membership.orgId, id, look.items);
    if (look.slot !== null) await plan(tx, membership.orgId, look.slot, look.items.map((i) => i.itemId));
    return { id };
  }));

  app.delete('/v1/closet/looks/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'look id must be a uuid' });
    const rows = await tx<{ id: string }[]>`delete from closet_looks where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'look not found' });
    return reply.code(204).send(undefined);
  }));
}
