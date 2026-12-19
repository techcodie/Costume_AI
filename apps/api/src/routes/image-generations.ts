/**
 * IMAGE GENERATION FROM A BRIEF — Update 5, Prompt 10c.
 *
 *   POST /v1/image-briefs/:id/generate {marked?}   :id is the brief's id as the page knows it
 *   GET  /v1/image-generations                     newest first, and this month's count
 *
 * THE PICTURE SENT is the brief's reference with its numbered markers drawn on
 * it — drawn by the BROWSER, with the very code that makes "Download the marked
 * picture", and sent as a PNG (`marked`). The pack had the server composite
 * it; the browser already draws it exactly, and decoding every picture format
 * a person might upload and drawing numbers on the server would be a second,
 * different drawing. The server checks what it is given is a PNG of a sane
 * size; the words come from the SAVED brief, never from the request.
 *
 * THE WORDS are the brief's own (composePrompt: the words typed or said, then
 * each marker's note by its number), after one sentence telling the image
 * service the circles are marks, not part of the costume.
 *
 * SIZES: 1024 and 2048 are drawn at that size (gpt-image-2 draws both
 * natively, read 2026-11-22); 512 is drawn at 1024 and halved, so it is truly
 * 512; 4096 is refused — the service's largest picture is 3840 × 2160, and an
 * enlarged picture is never called 4K.
 *
 * The picture is kept as an `org_files` picture with an `image_generations`
 * row — the receipt Prompt 11's monthly limit counts, which outlives its brief.
 * The money is recorded the moment the picture arrives, before it is stored.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { monthBounds } from '../ai-budget.js';
import { generationGate, payForImage } from '../billing/wallet.js';
import { halve, pngSize, readPng, UnsupportedPng, writePng } from '../images/png.js';
import { FAKE_IMAGE_MODEL, FakeImageRefused } from '../images/fake-image.js';
import { extensionFor, pictureSize } from '../images/picture-type.js';
import {
  drawBriefImage, drawFailure, ImageCapabilityMissing, ImageProviderUnavailable, ImageRefused, logNoPicture, noPictureSentence,
} from '../images/provider.js';
import { storageKeyFor, type Storage } from '../storage.js';

/** The marked picture, decoded: a PNG up to 8 MB. */
const MARKED_MAX_BYTES = 8 * 1024 * 1024;
/** What image_generations.prompt holds (0127). */
const MAX_PROMPT = 8_000;

/**
 * Said when no image service is configured — to the person in the Image
 * workspace, so it names no setting (as routes/hairstyles.ts says it). The
 * operator's sentence, with the variable to set, stays in the error class.
 */
export const IMAGE_WORKSPACE_NOT_SET_UP = 'Image generation is not set up for this studio yet, so no picture can be generated.';

/** Said first when a marked picture is sent: the circles are marks, not costume. */
export const MARKS_ARE_NOT_COSTUME = 'Change the attached costume reference picture as described. Its numbered circles only mark where each change is wanted: do not draw the circles or their numbers.';

/** The brief's whole prompt, as the Image workspace composes it (lib/image-briefs.ts `composePrompt`). */
export function composeBriefPrompt(prompt: string | null, markers: readonly { n: number; note: string | null }[]): string {
  const notes = [...markers]
    .filter((m) => (m.note ?? '').trim() !== '')
    .sort((a, b) => a.n - b.n)
    .map((m) => `[Marker ${m.n}: ${(m.note ?? '').trim()}]`);
  return [(prompt ?? '').trim(), ...notes].filter((x) => x !== '').join(' ');
}

/** What a person reads under a picture: the brief's own words, without the sentence about the marks. */
export function captionOf(prompt: string): string {
  return prompt.startsWith(`${MARKS_ARE_NOT_COSTUME} `) ? prompt.slice(MARKS_ARE_NOT_COSTUME.length + 1) : prompt;
}

/**
 * The name a person reads under a picture, from the model id the row records —
 * never from the provider that is configured NOW, which may not be the one
 * that drew it. Workers AI ids begin `@cf/`; every other id is OpenAI's.
 */
export function imageModelLabel(model: string): string {
  if (model === FAKE_IMAGE_MODEL) return 'the FAKE image provider (no model ran)';
  return model.startsWith('@cf/') ? `Cloudflare ${model}` : `OpenAI ${model}`;
}

function decodeMarked(raw: unknown): Uint8Array | 'absent' | 'invalid' {
  if (raw === undefined || raw === null) return 'absent';
  if (typeof raw !== 'string') return 'invalid';
  const base64 = raw.startsWith('data:image/png;base64,') ? raw.slice('data:image/png;base64,'.length) : raw;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return 'invalid';
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'));
  if (bytes.length === 0 || bytes.length > MARKED_MAX_BYTES) return 'invalid';
  const size = pngSize(bytes);
  if (size === null || size.width < 16 || size.height < 16 || size.width > 4096 || size.height > 4096) return 'invalid';
  return bytes;
}

const dated = (d: Date | string): string => new Date(d).toISOString();

export function registerImageGenerations(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  app.post('/v1/image-briefs/:id/generate', { bodyLimit: 12 * 1024 * 1024 }, orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const { id } = request.params as { id: string };
    if (id.trim() === '' || id.length > 200) return reply.code(404).send({ error: 'brief not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'marked');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });

    const [brief] = await tx<{ id: string; reference_file_id: string | null; prompt: string | null; size: string }[]>`
      select id, reference_file_id, prompt, size from image_briefs where client_id = ${id}`;
    if (brief === undefined) return reply.code(404).send({ error: 'brief not found' });
    if (brief.size === '4096') {
      return reply.code(400).send({ error: 'size_not_offered', message: '4096 px · 4K is not offered by the image service yet. Choose 2048 px or smaller.' });
    }
    const markers = await tx<{ n: number; note: string | null }[]>`select n, note from image_brief_markers where brief_id = ${brief.id}::uuid`;
    const composed = composeBriefPrompt(brief.prompt, markers);
    if (composed === '') {
      return reply.code(400).send({ error: 'nothing_to_draw', message: 'Describe the image, or write what should change at a marker, before generating.' });
    }

    let reference: { bytes: Uint8Array; filename: string; contentType: string } | null = null;
    if (brief.reference_file_id !== null) {
      const marked = decodeMarked(body['marked']);
      if (marked === 'absent') return reply.code(400).send({ error: 'marked_picture_missing', message: 'This brief has a reference picture: send the marked picture with the request.' });
      if (marked === 'invalid') return reply.code(400).send({ error: 'marked_picture_invalid', message: 'The marked picture must be a PNG of 16 to 4,096 pixels a side, up to 8 MB.' });
      reference = { bytes: marked, filename: 'marked-reference.png', contentType: 'image/png' };
    }
    const prompt = reference === null ? composed : `${MARKS_ARE_NOT_COSTUME} ${composed}`;
    if (prompt.length > MAX_PROMPT) {
      return reply.code(400).send({ error: 'prompt_too_long', message: `The brief's words and notes come to ${prompt.length} characters; at most ${MAX_PROMPT} can be sent. Shorten them.` });
    }

    // Update 5, Prompt 11: the plan's generations this month (D14), before the image service is asked;
    // past them, the credit wallet pays (0192), once the picture is kept.
    const gate = await generationGate(tx);
    if (gate.kind === 'refused') return reply.code(402).send(gate.refusal);

    const drawnAt = brief.size === '2048' ? 2048 : 1024;
    const failure = drawFailure();
    let image;
    try {
      image = await drawBriefImage({ prompt, size: drawnAt === 2048 ? '2048x2048' : '1024x1024', reference, failure });
    } catch (error) {
      if (error instanceof ImageProviderUnavailable) return reply.code(503).send({ error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP });
      if (error instanceof ImageCapabilityMissing) return reply.code(409).send({ error: 'image_capability_missing', message: error.message });
      if (error instanceof ImageRefused || error instanceof FakeImageRefused) {
        return reply.code(422).send({ error: 'image_refused', message: 'The image service declined to draw this brief, so nothing was kept. Change the words or the reference and try again.' });
      }
      throw error;
    }
    if (image === null) {
      // The service's own words are the platform's: logged for the platform team, never sent to a studio.
      logNoPicture(request.log, failure);
      return reply.code(502).send({ error: 'image_provider_failed', message: noPictureSentence(failure) });
    }

    // The money left when the picture arrived: recorded now, before anything can fail.
    await recordUsage({ kind: 'image', inputTokens: image.inputTokens, outputTokens: image.outputTokens, costUsd: image.costUsd });

    const got = pictureSize(image.bytes);
    if (got === null || got.width !== drawnAt || got.height !== drawnAt) {
      return reply.code(502).send({
        error: 'image_wrong_size',
        message: `The image service returned ${got === null ? 'something that is not a PNG or a JPEG' : `a ${got.width} × ${got.height} picture`}, not the ${drawnAt} × ${drawnAt} asked for, so it was not kept.`,
      });
    }
    let contentType = image.contentType;
    let bytes = image.bytes;
    let size = String(drawnAt);
    let notice: string | null = null;
    if (brief.size === '512') {
      try {
        bytes = writePng(halve(readPng(image.bytes)));
        size = '512';
        contentType = 'image/png';
      } catch (error) {
        if (!(error instanceof UnsupportedPng)) throw error;
        notice = 'This picture could not be made smaller here, so it is kept at 1024 px.';
      }
    }

    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(membership.orgId, 'org', sha);
    await storage.put(key, bytes, contentType);
    const day = new Date().toISOString().slice(0, 10);
    const [file] = await tx<{ id: string }[]>`
      insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${membership.orgId}, null, 'picture', ${key}, ${sha}, ${bytes.length}, ${contentType}, ${`generated-${day}-${size}px.${extensionFor(contentType)}`}, ${membership.userId})
      returning id`;
    if (file === undefined) throw new Error('org_files insert returned no row');
    const [row] = await tx<{ id: string; created_at: Date }[]>`
      insert into image_generations (org_id, brief_id, file_id, model, size, prompt, input_tokens, output_tokens, cost_usd, created_by)
      values (${membership.orgId}, ${brief.id}::uuid, ${file.id}::uuid, ${image.model}, ${size}, ${prompt},
              ${image.inputTokens}, ${image.outputTokens}, ${image.costUsd}, ${membership.userId}::uuid)
      returning id, created_at`;
    if (row === undefined) throw new Error('image_generations insert returned no row');
    const walletLeft = await payForImage(tx, gate, 'An image in the Image workspace');
    const { month } = monthBounds();
    const [count] = await tx<{ n: number }[]>`
      select count(*)::int as n from image_generations where created_at >= (${month}::date::timestamp at time zone 'UTC')`;

    return reply.code(201).send({
      generation: {
        id: row.id, briefId: id, fileId: file.id, size, model: image.model, modelLabel: imageModelLabel(image.model),
        prompt, caption: captionOf(prompt), costUsd: image.costUsd, createdAt: dated(row.created_at),
      },
      generatedThisMonth: count?.n ?? 0,
      notice,
      ...(walletLeft === null ? {} : { walletCreditsLeft: walletLeft }),
    });
  }));

  app.get('/v1/image-generations', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; brief_client_id: string | null; file_id: string; model: string; size: string; prompt: string; created_at: Date }[]>`
      select g.id, b.client_id as brief_client_id, g.file_id, g.model, g.size, g.prompt, g.created_at
      from image_generations g left join image_briefs b on b.id = g.brief_id
      order by g.created_at desc, g.id desc
      limit 60`;
    const { month } = monthBounds();
    const [counts] = await tx<{ month: number; total: number }[]>`
      select count(*) filter (where created_at >= (${month}::date::timestamp at time zone 'UTC'))::int as month, count(*)::int as total
      from image_generations`;
    return {
      generations: rows.map((r) => ({
        id: r.id, briefId: r.brief_client_id, fileId: r.file_id, size: r.size, model: r.model,
        modelLabel: imageModelLabel(r.model), prompt: r.prompt, caption: captionOf(r.prompt), createdAt: dated(r.created_at),
      })),
      generatedThisMonth: counts?.month ?? 0,
      total: counts?.total ?? 0,
    };
  }));
}
