/**
 * THE REVISION HISTORY, over HTTP.
 *
 * The properties that matter are not "the list has entries". They are:
 *
 *   - a re-parse is IN it, with the parser version either side. That version
 *     used to be unrecoverable the moment a re-parse succeeded, because
 *     `scripts.parser_version` is overwritten in place and nothing else held
 *     the old one.
 *   - an undo is an ENTRY, not a deletion. The undone operation is still
 *     there, marked. A history that erases what it undid cannot answer "who
 *     undid this", which is the question it exists for.
 *   - the two histories stay separate. A draft is a new script; an edit is an
 *     operation on one.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const EMAIL = 'historian@test';

const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

let app: FastifyInstance;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

async function ensureBucket(): Promise<void> {
  const response = await fetch(`${STORAGE.endpoint}/${STORAGE.bucket}`, { method: 'HEAD' })
    .catch(() => null);
  if (response !== null && response.status !== 404) return;
  // Not skipped when storage is absent — the upload below fails loudly, which
  // is the point. A test that stands down reports success while checking
  // nothing.
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);

  const owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'History Co')`;
    const [user] = await owner<{ id: string }[]>`
      insert into users (email) values (${EMAIL}) returning id`;
    userId = user?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG}, ${userId}::uuid, 'designer')`;
    const [project] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'History') returning id`;
    projectId = project?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }

  await ensureBucket();
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
  });
  await app.ready();

  // A real upload: presign, PUT straight to storage, then tell the API.
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/uploads`,
    headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'history-1' },
    payload: { storageKey, sha256: digest, filename: 'history.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 120_000);

afterAll(async () => { await app?.close(); });

const history = async () => {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/history`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as {
    entries: {
      source: string; kind: string; seq: number | null; at: string;
      author: { id: string | null; email: string | null };
      undoes: number | null; undoneBy: number | null;
      parserVersionBefore: string | null; parserVersionAfter: string | null;
      sceneCountBefore: number | null; sceneCountAfter: number | null;
    }[];
    parseHistoryComplete: boolean;
    model: string;
  };
};

describe('a re-parse says what it would do, before it does it', () => {
  it('previews the diff and writes nothing', async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/history`, headers: auth(),
    });
    const entriesBefore = (before.json() as { entries: unknown[] }).entries.length;

    const preview = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/reparse/preview`, headers: auth(),
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const body = preview.json() as {
      sceneCountNow: number; sceneCountAfter: number;
      parserVersionNow: string; parserVersionAfter: string;
      matched: { byFingerprint: number; unmatched: number };
      dropped: number;
      attached: { operations: number; analyses: number; tags: number; looks: number };
      analysesLosingTheirScene: number;
      writes: string;
    };

    expect(body.sceneCountAfter).toBeGreaterThan(0);
    expect(body.parserVersionAfter).toBeTruthy();
    // Re-parsing the SAME bytes with the SAME parser must match everything by
    // fingerprint and drop nothing — if this ever says otherwise, the preview
    // and the matcher have come apart.
    expect(body.matched.byFingerprint).toBe(body.sceneCountAfter);
    expect(body.dropped).toBe(0);
    expect(body.analysesLosingTheirScene).toBe(0);

    // WHAT ELSE IS ATTACHED, which is the thing the real re-parse reported
    // nothing about while deleting 500 analyses.
    expect(body.attached.operations).toBeGreaterThanOrEqual(0);
    expect(body.writes).toBe('nothing');

    // AND IT WROTE NOTHING. The history is the sensitive record — a preview
    // that appended a parse event would be a preview that happened.
    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/history`, headers: auth(),
    });
    expect((after.json() as { entries: unknown[] }).entries).toHaveLength(entriesBefore);
  });
});

describe('a breakdown records what was done to it', () => {
  it('the first parse is an entry, with nothing before it', async () => {
    const { entries, model, parseHistoryComplete } = await history();
    // The response states the model so a renderer cannot present replayed
    // state as stored snapshots.
    expect(model).toBe('replayed');
    expect(parseHistoryComplete).toBe(true);

    const parses = entries.filter((e) => e.source === 'parse');
    expect(parses).toHaveLength(1);
    expect(parses[0]!.kind).toBe('parse');
    // NULL, not a repeat of the current version: nothing came before it, and
    // naming a version here would invent one.
    expect(parses[0]!.parserVersionBefore).toBeNull();
    expect(parses[0]!.sceneCountBefore).toBeNull();
    expect(parses[0]!.parserVersionAfter).toBeTruthy();
    expect(parses[0]!.sceneCountAfter).toBeGreaterThan(0);
    // And it carries who did it. An unattributed history is a log, not a
    // history.
    expect(parses[0]!.author.email).toBe(EMAIL);
  });

  it('a re-parse is in the SAME list, with the version either side', async () => {
    const before = await history();
    const parsedAt = before.entries.find((e) => e.source === 'parse')!;

    const reparsed = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`, headers: auth(), payload: {},
    });
    expect(reparsed.statusCode, reparsed.body).toBe(200);

    const after = await history();
    const parses = after.entries.filter((e) => e.source === 'parse');
    expect(parses).toHaveLength(2);

    const event = parses.find((e) => e.kind === 'reparse');
    expect(event, 'the re-parse left no entry').toBeDefined();
    // THE WHOLE POINT. scripts.parser_version is overwritten in place, so
    // without this row the version a breakdown came from is gone.
    expect(event!.parserVersionBefore).toBe(parsedAt.parserVersionAfter);
    expect(event!.parserVersionAfter).toBeTruthy();
    expect(event!.sceneCountBefore).toBe(parsedAt.sceneCountAfter);
    expect(event!.author.email).toBe(EMAIL);
  });

  it('an edit and its undo are BOTH entries — nothing is removed', async () => {
    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500`, headers: auth(),
    });
    const list = (scenes.json().scenes as { id: string }[]);
    expect(list.length, 'need two adjacent scenes to merge').toBeGreaterThan(1);

    const merge = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations`, headers: auth(),
      payload: { kind: 'merge', sceneIds: [list[0]!.id, list[1]!.id] },
    });
    expect(merge.statusCode, merge.body).toBe(201);
    const mergeSeq = (merge.json().operation as { seq: number }).seq;

    const undo = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations`, headers: auth(),
      payload: { kind: 'undo', undoes: mergeSeq },
    });
    expect(undo.statusCode, undo.body).toBe(201);
    const undoSeq = (undo.json().operation as { seq: number }).seq;

    const { entries } = await history();
    const merged = entries.find((e) => e.seq === mergeSeq);
    const undone = entries.find((e) => e.seq === undoSeq);

    // The merge is STILL THERE. An undo that deleted its target would make
    // "who undid this and when" unanswerable, and would leave gaps in a seq
    // sequence the page displays.
    expect(merged, 'the undone operation was removed from the history').toBeDefined();
    expect(merged!.kind).toBe('merge');
    expect(merged!.undoneBy).toBe(undoSeq);

    expect(undone!.kind).toBe('undo');
    expect(undone!.undoes).toBe(mergeSeq);
    expect(undone!.undoneBy).toBeNull();
  });

  it('is ordered newest first, and mixes both sources', async () => {
    const { entries } = await history();
    const times = entries.map((e) => e.at);
    const sorted = [...times].sort((a, b) => b.localeCompare(a));
    expect(times).toEqual(sorted);
    expect(new Set(entries.map((e) => e.source))).toEqual(new Set(['operation', 'parse']));
  });

  it('404s for a script in another org rather than revealing it exists', async () => {
    const otherOrg = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await owner`insert into orgs (id, org_id, name) values (${otherOrg}, ${otherOrg}, 'Other')`;
      const [u] = await owner<{ id: string }[]>`
        insert into users (email) values ('outsider@test') returning id`;
      await owner`insert into memberships (org_id, user_id, role)
                  values (${otherOrg}, ${u?.id ?? ''}::uuid, 'designer')`;
      const response = await app.inject({
        method: 'GET',
        url: `/v1/scripts/${scriptId}/history`,
        headers: {
          authorization: `Bearer ${app.jwt.sign({ sub: u?.id ?? '' })}`,
          'x-org-id': otherOrg,
        },
      });
      // 404, not 403: saying "forbidden" would confirm the id names a real
      // script in somebody else's org.
      expect(response.statusCode).toBe(404);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  /**
   * THE GAP THIS FEATURE MUST NOT HIDE. `script_parse_events` was not
   * backfilled, so a script that predates recording has no parse rows — and an
   * empty list must read as NOT RECORDED rather than "never re-parsed".
   */
  it('says the parse history is INCOMPLETE for a script that predates recording', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let legacyId = '';
    try {
      const [row] = await owner<{ id: string }[]>`
        insert into scripts (org_id, project_id, sha256, source_format, parser_version)
        values (${ORG}, ${projectId}, 'sha-legacy-history', 'text', '0.1.0')
        returning id`;
      legacyId = row?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }

    const response = await app.inject({
      method: 'GET', url: `/v1/scripts/${legacyId}/history`, headers: auth(),
    });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as { parseHistoryComplete: boolean; entries: unknown[] };
    expect(body.entries).toHaveLength(0);
    // FALSE, not an empty list presented as a complete one. A script cannot
    // have been parsed zero times.
    expect(body.parseHistoryComplete).toBe(false);
  });
});
