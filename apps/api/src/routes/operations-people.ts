/**
 * OPERATIONS, HOUSES, PEOPLE, THE CART, BRIEFS AND TRANSCRIPTS — Update 5,
 * Prompt 5 (tables in 0122), on the kept-collections engine (`../kept.ts`).
 *
 *   GET/PUT /v1/kept/:collection             paper-bills · bank-statements · image-briefs · transcription · shop
 *   GET/PUT /v1/kept/:collection/:ownerId    merch-design · house · talent
 *
 * The shop is the signed-in person's own (their saved pieces and cart). A
 * design's production details, a house's profile and a talent's notes are one
 * record per owner, kept under the owner's id. A transcript outlives its
 * video; a marker's number is never given twice on one brief.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { ownerOf, readCollection, registerPartImporters, saveCollection, type Collection } from '../kept.js';
import type { OrgTx } from '../org-context.js';
import { Refused, type Field } from '../records.js';
import type { Storage } from '../storage.js';

const BILL_CATEGORIES = ['Fabric', 'Trims', 'Tailoring', 'Transport', 'Food', 'Rentals', 'Dry-clean', 'Other'] as const;
const PAY_MODES = ['Cash', 'UPI', 'Card', 'Bank transfer', 'Company account'] as const;
const IMAGE_SIZES = ['512', '1024', '2048', '4096'] as const;

const t = (key: string, column: string, max: number, required = false): Field => ({ key, column, spec: { kind: 'text', max, required } });
const doc = (key = 'fileId'): Field => ({ key, column: 'file_id', spec: { kind: 'file', fileKind: ['document', 'picture'] } });

const COLLECTIONS: Record<string, Collection> = {
  'paper-bills': {
    parts: {
      items: {
        table: 'paper_bills',
        fields: [
          { key: 'kind', column: 'kind', spec: { kind: 'enum', options: ['purchase', 'sales'], required: true, fallback: 'purchase' } },
          t('party', 'party', 200), t('reference', 'reference', 80), { key: 'date', column: 'bill_on', spec: { kind: 'date' } },
          { key: 'amount', column: 'amount_minor', spec: { kind: 'money' } },
          { key: 'category', column: 'category', spec: { kind: 'enum', options: BILL_CATEGORIES } },
          { key: 'payMode', column: 'pay_mode', spec: { kind: 'enum', options: PAY_MODES } },
          t('paidBy', 'paid_by', 120), t('note', 'note', 2000),
          { key: 'projectId', column: 'project_id', spec: { kind: 'row', table: 'projects', noun: 'production' } },
          { key: 'sceneKey', column: 'scene_key', spec: { kind: 'scene' } },
          { key: 'characterId', column: 'character_id', spec: { kind: 'row', table: 'characters', noun: 'character' } },
          doc(), t('fileName', 'file_name', 255),
        ],
        stamps: { addedAt: 'created_at' },
        fileMeta: [{ column: 'file_id', typeKey: 'fileType' }],
      },
    },
  },
  'bank-statements': {
    parts: {
      items: {
        table: 'bank_statements',
        fields: [
          t('bank', 'bank', 120, true),
          { key: 'last4', column: 'last4', spec: { kind: 'text', max: 4, pattern: /^[0-9]{4}$/, says: 'must be the last four digits of the account, and only those' } },
          { key: 'from', column: 'from_on', spec: { kind: 'date' } }, { key: 'to', column: 'to_on', spec: { kind: 'date' } },
          doc(), t('fileName', 'file_name', 255),
        ],
        stamps: { addedAt: 'created_at' },
        fileMeta: [{ column: 'file_id', typeKey: 'fileType' }],
      },
    },
  },
  'merch-design': {
    scope: { kind: 'row', table: 'merchandise_designs', noun: 'design', column: 'design_id', itemKey: 'designId' },
    parts: {
      details: {
        table: 'merch_design_production',
        fields: [
          t('printType', 'print_type', 40),
          { key: 'characterId', column: 'character_id', spec: { kind: 'row', table: 'characters', noun: 'character' } },
          { key: 'sceneKey', column: 'scene_key', spec: { kind: 'scene' } },
          { key: 'sizes', column: 'sizes', spec: { kind: 'sizes' } },
          { key: 'unitCost', column: 'unit_cost_minor', spec: { kind: 'money' } },
          t('leadTime', 'lead_time_text', 80), t('notes', 'notes', 2000),
        ],
      },
    },
  },
  house: {
    scope: { kind: 'row', table: 'production_houses', noun: 'production house', column: 'house_id', itemKey: 'houseId' },
    parts: {
      profile: {
        table: 'house_profiles',
        fields: [
          t('about', 'about', 4000), t('contact', 'contact_name', 120), t('contactRole', 'contact_role', 120),
          { key: 'email', column: 'email', spec: { kind: 'email' } }, t('phone', 'phone', 40),
          { key: 'website', column: 'website', spec: { kind: 'https', max: 500 } },
          { key: 'formats', column: 'formats', spec: { kind: 'textlist', max: 80, items: 30 } },
        ],
      },
    },
  },
  talent: {
    scope: { kind: 'row', table: 'talent_profiles', noun: 'person', column: 'talent_id', itemKey: 'talentId' },
    parts: {
      docs: {
        table: 'talent_documents',
        fields: [{ key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: ['document', 'picture'], required: true } }, t('name', 'file_name', 255)],
        stamps: { addedAt: 'created_at' },
        fileMeta: [{ column: 'file_id', typeKey: 'type', sizeKey: 'size' }],
        noUpdatedAt: true,
        conflict: ['org_id', 'talent_id', 'client_id'],
      },
      notes: { table: 'talent_notes', fields: [t('body', 'body', 20000, true)] },
      charges: {
        table: 'talent_charges',
        fields: [t('service', 'service', 120, true), t('unit', 'unit', 60), t('charge', 'charge_text', 120)],
        conflict: ['org_id', 'talent_id', 'client_id'],
      },
    },
  },
  shop: {
    scope: { kind: 'user', column: 'user_id' },
    parts: {
      saved: {
        table: 'shop_saves',
        fields: [{ key: 'itemId', column: 'item_id', spec: { kind: 'row', table: 'library_items', noun: 'catalogue piece', required: true } }],
        noUpdatedAt: true,
        conflict: ['org_id', 'user_id', 'client_id'],
      },
      cart: {
        table: 'shop_cart_items',
        fields: [
          { key: 'itemId', column: 'item_id', spec: { kind: 'row', table: 'library_items', noun: 'catalogue piece', required: true } },
          { key: 'quantity', column: 'quantity', spec: { kind: 'num', min: 0, above: true, max: 1_000_000, required: true } },
        ],
        conflict: ['org_id', 'user_id', 'client_id'],
      },
    },
  },
  'image-briefs': {
    parts: {
      briefs: {
        table: 'image_briefs',
        fields: [
          { key: 'referenceFileId', column: 'reference_file_id', spec: { kind: 'file', fileKind: 'picture' } }, t('referenceName', 'reference_name', 255),
          t('prompt', 'prompt', 4000),
          { key: 'size', column: 'size', spec: { kind: 'enum', options: IMAGE_SIZES, required: true, fallback: '1024' } },
          { key: 'highestMarker', column: 'highest_marker', spec: { kind: 'num', min: 0, max: 1_000_000, integer: true, required: true } },
        ],
        stamps: { savedAt: 'updated_at' },
      },
      markers: {
        table: 'image_brief_markers',
        fields: [
          { key: 'briefId', column: 'brief_id', spec: { kind: 'parent', table: 'image_briefs', noun: 'brief' } },
          { key: 'n', column: 'n', spec: { kind: 'num', min: 0, above: true, max: 1_000_000, integer: true, required: true } },
          { key: 'x', column: 'x', spec: { kind: 'num', min: 0, max: 100, required: true } },
          { key: 'y', column: 'y', spec: { kind: 'num', min: 0, max: 100, required: true } },
          t('note', 'note', 1000),
        ],
      },
    },
  },
  transcription: {
    parts: {
      videos: {
        table: 'transcript_videos',
        fields: [
          t('title', 'title', 200, true), { key: 'url', column: 'video_url', spec: { kind: 'link', max: 1000 } },
          // An uploaded video, or an uploaded recording (Audio transcriptions): the same transcript, lines and job either way.
          { key: 'fileId', column: 'file_id', spec: { kind: 'file', fileKind: ['video', 'audio'] } },
        ],
        // The file's type, read back so a page can tell a recording from a video (audio/… or video/…).
        fileMeta: [{ column: 'file_id', typeKey: 'fileType' }],
        stamps: { addedAt: 'created_at' },
      },
      transcripts: {
        table: 'transcripts',
        fields: [
          // The transcript is kept when its video goes (0122: ON DELETE SET NULL), so removing a video never removes it.
          { key: 'videoId', column: 'video_id', spec: { kind: 'parent', table: 'transcript_videos', noun: 'video', optional: true, keep: true } },
          t('title', 'title', 200, true), t('folder', 'folder', 80, true),
        ],
        stamps: { updatedAt: 'updated_at' },
      },
      lines: {
        table: 'transcript_lines',
        fields: [
          { key: 'transcriptId', column: 'transcript_id', spec: { kind: 'parent', table: 'transcripts', noun: 'transcript' } },
          { key: 'at', column: 'at_text', spec: { kind: 'text', max: 8, pattern: /^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$/, says: 'must be a time as the player shows it, like 0:42 or 1:02:09' } },
          t('text', 'text', 4000, true),
        ],
      },
    },
  },
};

const IMPORTS: Record<string, Record<string, string>> = {
  'paper-bills': { 'paper-bills': 'items' },
  'bank-statements': { 'bank-statements': 'items' },
  'merch-design': { 'merch-design-production': 'details' },
  house: { 'house-profile': 'profile' },
  talent: { 'talent-documents': 'docs', 'talent-notes': 'notes', 'talent-charges': 'charges' },
  shop: { 'shop-saves': 'saved', 'shop-cart': 'cart' },
  'image-briefs': { 'image-briefs': 'briefs', 'image-brief-markers': 'markers' },
  transcription: { 'transcript-videos': 'videos', transcripts: 'transcripts', 'transcript-lines': 'lines' },
};

let importersRegistered = false;

export function registerOperationsPeople(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  if (!importersRegistered) {
    importersRegistered = true;
    for (const [name, names] of Object.entries(IMPORTS)) {
      const c = COLLECTIONS[name];
      if (c !== undefined) registerPartImporters(c, names);
    }
  }

  const read = orgRoute(async ({ tx, membership, request, reply }) => {
    const { collection, ownerId } = request.params as { collection: string; ownerId?: string };
    const c = COLLECTIONS[collection];
    if (c === undefined) return reply.code(404).send({ error: `nothing called ${collection}` });
    const owner = await ownerOf(tx, membership, c, ownerId);
    if (owner === undefined) return reply.code(404).send({ error: c.scope?.kind === 'row' ? `${c.scope.noun} not found` : 'not found' });
    return readCollection(tx, c, owner);
  });

  const write = orgRoute(async ({ tx, membership, request, reply }) => {
    const { collection, ownerId } = request.params as { collection: string; ownerId?: string };
    const c = COLLECTIONS[collection];
    if (c === undefined) return reply.code(404).send({ error: `nothing called ${collection}` });
    const owner = await ownerOf(tx, membership, c, ownerId);
    if (owner === undefined) return reply.code(404).send({ error: c.scope?.kind === 'row' ? `${c.scope.noun} not found` : 'not found' });
    try {
      // In a savepoint: a refused write rolls back only itself, so the answer is a 400, not a failed commit.
      await tx.savepoint(async (sp) => saveCollection(sp as unknown as OrgTx, membership, storage, collection, c, owner, request.body));
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      const e = error as { code?: string; constraint_name?: string };
      if (e.code === '23505' && e.constraint_name === 'image_brief_markers_number_once') return reply.code(409).send({ error: 'that marker number is already on this brief; a number is never given twice' });
      if (e.code === '23505' && e.constraint_name !== undefined && /_once$/.test(e.constraint_name)) return reply.code(409).send({ error: `already kept (${e.constraint_name})` });
      if ((e.code === '23514' || e.code === '23502') && e.constraint_name !== undefined) return reply.code(400).send({ error: `refused by ${e.constraint_name}` });
      throw error;
    }
    return readCollection(tx, c, owner);
  });

  app.get('/v1/kept/:collection', read);
  app.put('/v1/kept/:collection', write);
  app.get('/v1/kept/:collection/:ownerId', read);
  app.put('/v1/kept/:collection/:ownerId', write);
}
