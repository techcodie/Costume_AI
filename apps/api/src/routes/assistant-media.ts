/**
 * THE ASSISTANT'S VOICE AND PICTURES (0235; assistant/contract.ts, its last section) — sir's 19 December call.
 *
 *   replyMedia      what the chat route sends beside a reply: the words Talk says, when the question was asked by
 *                   voice (assistant/voice.ts), and the pictures of the notes the answer quotes
 *   GET/PUT …/items/:id/pictures   a note's pictures, for his Add data tab (up to four, each with a caption)
 *
 * A picture is one the CMS stored (cms_images, by its sha256) and is shown at its permanent address,
 * /api/cms-image/<sha256>. One that has been on a mood board or in the Image workspace is refused when it is put on
 * a note, and never sent to a customer if it is marked later (0227's register): app.ts answers the refusal with
 * REFERENCE_ONLY_SENTENCE, as it does for every portal table.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import { isUuid, type OrgRouteWrapper } from '../app.js';
import {
  ASSISTANT_CAPTION_MAX, ASSISTANT_NOTE_PICTURES, type AssistantItemPicture, type AssistantPicture, type AssistantPictureInput, type AssistantReply,
  type AssistantReplyMedia,
} from '../assistant/contract.js';
import { spokenOf } from '../assistant/voice.js';
import { cms } from './cms.js';

const SHA = /^[0-9a-f]{64}$/;

/** The one jsonb a select of one function answers. No row at all is not "no pictures": it is a broken call. */
function only<T>(rows: readonly { v: T }[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error('impossible: a select of one function returned no row');
  return row.v;
}

/**
 * The pictures of these notes, each note's in its order, none on the reference-only register (app.assistant_pictures).
 * `sql` is whichever handle the route already holds: the pool for anyone's chat, the admin's own transaction for Try it.
 */
export async function notePictures(sql: postgres.ISql, ids: readonly string[]): Promise<AssistantPicture[]> {
  return only(await sql<{ v: AssistantPicture[] }[]>`select app.assistant_pictures(${sql.array([...ids])}::text[]::uuid[]) as v`);
}

/**
 * What goes with one reply: `spoken` when it was asked by voice, and the pictures of the notes it quotes — `read`
 * once for exactly the items its sources name, and not at all when it names none (a fixed line, or only the
 * customer's own file).
 *
 * The words are the answer and the pictures go with it. When the pictures cannot be read (the database busy or
 * failing), the reply goes without them and says so (`picturesMissing`), rather than the whole answer failing;
 * `missing` hears why, for the log.
 */
export async function replyMedia(reply: AssistantReply, opts: {
  talk: boolean;
  read: (ids: readonly string[]) => Promise<AssistantPicture[]>;
  missing: (err: unknown) => void;
}): Promise<AssistantReplyMedia> {
  const out: AssistantReplyMedia = {};
  if (opts.talk) out.spoken = spokenOf(reply);
  const ids = [...new Set(reply.sources.map((s) => s.itemId).filter((id): id is string => id !== null))];
  if (ids.length === 0) return out;
  try {
    const pictures = await opts.read(ids);
    if (pictures.length > 0) out.pictures = pictures;
  } catch (err) {
    opts.missing(err);
    out.picturesMissing = true;
  }
  return out;
}

/** The PUT's body as the contract sends it, or null when it is not that shape. The database checks every rule again. */
export function picturesIn(raw: unknown): AssistantPictureInput[] | null {
  const b = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  const list = b?.['pictures'];
  if (!Array.isArray(list) || list.length > ASSISTANT_NOTE_PICTURES) return null;
  const out: AssistantPictureInput[] = [];
  for (const p of list as unknown[]) {
    if (typeof p !== 'object' || p === null || Array.isArray(p)) return null;
    const r = p as Record<string, unknown>;
    const sha = r['sha256'];
    const caption = r['caption'] ?? null;
    if (typeof sha !== 'string' || !SHA.test(sha)) return null;
    if (caption !== null && (typeof caption !== 'string' || caption.length > ASSISTANT_CAPTION_MAX * 2)) return null;
    out.push({ sha256: sha, caption });
  }
  return out;
}

export function registerAssistantMedia(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  const base = '/v1/admin/cms/assistant/items/:id/pictures';
  const idOf = (params: unknown): string | null => {
    const id = (params as { id?: unknown }).id;
    return typeof id === 'string' && isUuid(id) ? id.toLowerCase() : null;
  };

  app.get(base, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    return cms(tx, request, reply, async (sp) => only(await sp<{ v: AssistantItemPicture[] }[]>`select app.cms_assistant_item_pictures(${id}::uuid) as v`));
  }));

  // His one Save: the note's pictures become these, in this order. The same list again changes nothing and is not audited.
  app.put(base, orgRoute(async ({ tx, request, reply }) => {
    const id = idOf(request.params);
    if (id === null) return reply.code(404).send({ error: 'There is no such item.' });
    const pictures = picturesIn(request.body);
    if (pictures === null) {
      return reply.code(400).send({ error: `Send the note's pictures: ${ASSISTANT_NOTE_PICTURES} at most, each an uploaded picture with its caption.` });
    }
    return cms(tx, request, reply, async (sp) =>
      only(await sp<{ v: AssistantItemPicture[] }[]>`select app.cms_assistant_item_pictures_set(${id}::uuid, ${JSON.stringify(pictures)}::text::jsonb) as v`));
  }));
}
