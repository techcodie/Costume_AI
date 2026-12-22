/**
 * Object storage. The API never touches file bytes on the way IN.
 *
 * A browser PUTs straight to storage with a presigned URL and then tells us the
 * key. Streaming a 25MB PDF through a Node process blocks the event loop for
 * the duration, blows request timeouts on the hotel wifi a location scout is
 * actually using, and makes autoscaling meaningless — the pod that is busy is
 * busy on bytes, not on work.
 *
 * ── WHY SIGV4 IS HAND-WRITTEN HERE ──
 *
 * It is a fully specified algorithm, about eighty lines, and it is exercised
 * end to end against a real MinIO in the tests: a URL this code signs is PUT to
 * by the test and read back by the server. A signature bug cannot survive that.
 * The alternative is the AWS SDK, whose presigner drags in a large dependency
 * tree to produce the same string.
 *
 * MinIO speaks the S3 API, so the same code path runs locally and against S3 or
 * R2 in production. A local-filesystem stub for development would leave the
 * signing untested until deploy, which is the most expensive moment to discover
 * it.
 */
import { createHash, createHmac } from 'node:crypto';

export interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /**
   * MinIO serves buckets as a path segment; S3 prefers a host prefix. Path
   * style works on both, so it is the default and the one the tests cover.
   */
  forcePathStyle?: boolean;
}

export interface PresignedUpload {
  url: string;
  storageKey: string;
  expiresInSeconds: number;
}

/**
 * FIVE MINUTES (architecture.md §7).
 *
 * Long enough for a slow upload to start, short enough that a URL leaked into a
 * browser history, a proxy log or a support ticket screenshot is worthless by
 * the time anyone reads it. A presigned URL is a bearer token for one object.
 */
export const UPLOAD_URL_TTL_SECONDS = 300;

/** Reads are server-side and immediate; the window can be tighter still. */
export const DOWNLOAD_URL_TTL_SECONDS = 60;

const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';

function sha256Hex(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Uint8Array | string, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

/**
 * RFC 3986 encoding. `encodeURIComponent` leaves `!'()*` alone and AWS does
 * not — a key containing any of them signs correctly and then 403s, which is
 * a maddening bug to chase because it depends on the filename.
 */
function uriEncode(value: string, encodeSlash: boolean): string {
  let out = '';
  for (const ch of value) {
    if (/[A-Za-z0-9\-._~]/.test(ch)) {
      out += ch;
    } else if (ch === '/') {
      out += encodeSlash ? '%2F' : '/';
    } else {
      for (const byte of Buffer.from(ch, 'utf8')) {
        out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
      }
    }
  }
  return out;
}

function amzDate(now: Date): { stamp: string; date: string } {
  const stamp = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { stamp, date: stamp.slice(0, 8) };
}

function signingKey(config: StorageConfig, date: string): Buffer {
  const kDate = hmac(`AWS4${config.secretAccessKey}`, date);
  const kRegion = hmac(kDate, config.region);
  const kService = hmac(kRegion, 's3');
  return hmac(kService, 'aws4_request');
}

/**
 * A presigned URL for one method on one key.
 *
 * The payload is UNSIGNED-PAYLOAD: the signer does not have the bytes, and
 * requiring their hash up front would mean the browser reading the whole file
 * before it could ask for a URL. Integrity is not the URL's job — the client
 * states a sha256, and the server verifies it against what was actually stored
 * before parsing. That check is the one that matters, and it happens where the
 * bytes are.
 */
export function presign(
  config: StorageConfig,
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE',
  storageKey: string,
  expiresInSeconds: number,
  now: Date = new Date(),
): string {
  const path = config.forcePathStyle === false
    ? `/${uriEncode(storageKey, false)}`
    : `/${config.bucket}/${uriEncode(storageKey, false)}`;
  return signPath(config, method, path, expiresInSeconds, now);
}

/** The signing itself, on an already-built path. Shared by objects and buckets. */
function signPath(
  config: StorageConfig,
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE',
  path: string,
  expiresInSeconds: number,
  now: Date,
  extra: readonly (readonly [string, string])[] = [],
): string {
  const { stamp, date } = amzDate(now);
  const endpoint = new URL(config.endpoint);
  const host = endpoint.host;

  const credential = `${config.accessKeyId}/${date}/${config.region}/s3/aws4_request`;
  const query = new Map<string, string>([
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', stamp],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
    ...extra,
  ]);
  // Canonical query strings are sorted by encoded key. Not "usually" sorted —
  // the server recomputes the signature from its own sorted form, so any other
  // order simply fails to verify.
  const canonicalQuery = [...query.entries()]
    .map(([k, v]) => [uriEncode(k, true), uriEncode(v, true)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonicalRequest = [
    method,
    path,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    UNSIGNED_PAYLOAD,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    stamp,
    `${date}/${config.region}/s3/aws4_request`,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signature = hmac(signingKey(config, date), stringToSign).toString('hex');
  return `${endpoint.origin}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Create the bucket if it is absent. Local development and tests only.
 *
 * In production the bucket is created by whatever provisions the account, with
 * a policy, versioning and encryption attached — none of which belongs in
 * application code. This exists so `docker compose up` followed by a test run
 * works with no manual step, which is the difference between a suite that runs
 * on a new machine and one that needs a wiki page.
 */
export async function ensureBucket(config: StorageConfig): Promise<void> {
  const path = `/${config.bucket}`;
  const head = await fetch(signPath(config, 'GET', path, 60, new Date()), { method: 'HEAD' });
  if (head.ok) return;
  const created = await fetch(signPath(config, 'PUT', path, 60, new Date()), { method: 'PUT' });
  // 409 BucketAlreadyOwnedByYou is success under a different name — two test
  // suites starting at once would otherwise fail each other.
  if (!created.ok && created.status !== 409) {
    throw new Error(`could not create bucket ${config.bucket}: http ${created.status}`);
  }
}

/**
 * The storage surface the rest of the API sees.
 *
 * An interface rather than direct calls so S3 or R2 drop in without touching a
 * route, and so tests can substitute a failing implementation without a
 * network.
 */
export interface Storage {
  /** A URL the BROWSER uses. The API never sees the bytes on this path. */
  presignUpload(orgId: string, projectId: string, sha256: string): PresignedUpload;
  /**
   * A URL the BROWSER PUTs one file to, at a key the caller names (0244: a visitor's file in a saved chat, under
   * `assistant-chats/`, which belongs to no organisation). Optional and additive: a Storage without it cannot take
   * a visitor's file, and the route says so.
   */
  presignUploadAt?(storageKey: string): PresignedUpload;
  /**
   * A URL the BROWSER reads from directly — an `<img src>`, not a fetch this
   * process makes. Short-lived like every read here; that is fine for an
   * image tag, which resolves the URL once on mount rather than holding it
   * open, and a page reload gets a fresh one regardless.
   */
  presignDownload(storageKey: string, expiresInSeconds?: number): { url: string; expiresInSeconds: number };
  /** Fetch an object server-side, for parsing. */
  get(storageKey: string): Promise<Uint8Array>;
  /** Does the object exist, and how big is it? Used before committing to a parse. */
  head(storageKey: string): Promise<{ size: number } | null>;
  /**
   * The first `bytes` bytes of an object (an HTTP Range read), for checking a
   * file's magic bytes without downloading a 500 MB video. Optional and
   * additive (Update 5, Prompt 2a): a Storage without it is read whole by
   * `readPrefix` in routes/files.ts.
   */
  getPrefix?(storageKey: string, bytes: number): Promise<Uint8Array>;
  /**
   * Write bytes server-side.
   *
   * The upload path deliberately never does this — a screenplay goes
   * browser-to-storage and no file byte reaches this process. GENERATED images
   * are the opposite case: the bytes arrive here from the provider, and
   * hotlinking a provider URL is not an option (one of them serves outputs from
   * time-limited URLs, and an image somebody paid $0.05 for must not expire).
   */
  put(storageKey: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /**
   * Remove one object. PROPOSAL, with the script delete route (0078).
   *
   * Idempotent: an object that is already gone is the state this call wants,
   * so a 404 is success and not an error. Anything else is thrown, because
   * the caller runs this BEFORE deleting the rows that reference the key — a
   * storage failure must leave the records in place, not strand bytes whose
   * only pointer was just deleted.
   */
  delete(storageKey: string): Promise<void>;
  /**
   * One page of the keys under a prefix (S3 ListObjectsV2), for sir's CMS
   * orphan scan (0173). Optional and additive: a Storage without it simply
   * cannot be scanned, and the scan says so.
   */
  list?(prefix: string, continuationToken?: string): Promise<{ keys: { key: string; size: number; modified: string | null }[]; next: string | null }>;
}

/**
 * Keys are `orgs/{orgId}/projects/{projectId}/{sha256}`.
 *
 * The org prefix is first so a bucket policy can restrict an org's credentials
 * to its own prefix later, without re-keying every object. The sha256 as the
 * filename makes the same file uploaded twice the same object — storage
 * de-duplication for free, and it means the key itself carries no filename a
 * customer might consider sensitive. An unreleased title in an object key ends
 * up in access logs.
 */
export function storageKeyFor(orgId: string, projectId: string, sha256: string): string {
  return `orgs/${orgId}/projects/${projectId}/${sha256}`;
}

export function createS3Storage(config: StorageConfig): Storage {
  return {
    presignUpload(orgId, projectId, sha256) {
      const storageKey = storageKeyFor(orgId, projectId, sha256);
      return {
        url: presign(config, 'PUT', storageKey, UPLOAD_URL_TTL_SECONDS),
        storageKey,
        expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      };
    },

    presignUploadAt(storageKey) {
      return { url: presign(config, 'PUT', storageKey, UPLOAD_URL_TTL_SECONDS), storageKey, expiresInSeconds: UPLOAD_URL_TTL_SECONDS };
    },

    // The TTL parameter is optional and additive (moodboards build): only a
    // test configuration passes it, to prove a screen survives URLs expiring.
    presignDownload(storageKey, expiresInSeconds = DOWNLOAD_URL_TTL_SECONDS) {
      return {
        url: presign(config, 'GET', storageKey, expiresInSeconds),
        expiresInSeconds,
      };
    },

    async get(storageKey) {
      const url = presign(config, 'GET', storageKey, DOWNLOAD_URL_TTL_SECONDS);
      const response = await fetch(url);
      if (!response.ok) {
        throw new StorageObjectMissingError(storageKey, response.status);
      }
      return new Uint8Array(await response.arrayBuffer());
    },

    async getPrefix(storageKey, bytes) {
      const url = presign(config, 'GET', storageKey, DOWNLOAD_URL_TTL_SECONDS);
      // The Range header is not part of what SigV4 signs here, so the GET URL serves it.
      const response = await fetch(url, { headers: { range: `bytes=0-${Math.max(0, bytes - 1)}` } });
      if (!response.ok) throw new StorageObjectMissingError(storageKey, response.status);
      return new Uint8Array(await response.arrayBuffer()).slice(0, bytes);
    },

    async head(storageKey) {
      /*
       * SIGNED FOR HEAD, NOT GET — SigV4 includes the HTTP method in the
       * canonical request it signs, so a URL signed for GET and then sent as
       * an actual HEAD request fails verification: MinIO answers 403
       * SignatureDoesNotMatch, and this function reads that exactly like a
       * missing object. Found the first time anything in this codebase
       * called `head()` against a real server — no caller had before, and no
       * test exercised it, so a GET/HEAD mismatch that looks identical to
       * "object not found" had nowhere to be noticed.
       */
      const url = presign(config, 'HEAD', storageKey, DOWNLOAD_URL_TTL_SECONDS);
      const response = await fetch(url, { method: 'HEAD' });
      if (!response.ok) return null;
      const length = response.headers.get('content-length');
      return { size: length === null ? 0 : Number(length) };
    },

    async put(storageKey, bytes, contentType) {
      const url = presign(config, 'PUT', storageKey, UPLOAD_URL_TTL_SECONDS);
      const response = await fetch(url, {
        method: 'PUT',
        // Copied into a fresh ArrayBuffer of exactly these bytes: a view over a
        // larger buffer would send the whole buffer. NOT `bytes.slice()`: a Node
        // Buffer's slice is a view, and a small Buffer sits inside Node's shared
        // pool, so `.buffer` sent the pool — other memory of this process — into
        // the object (test/storage-put-copies.test.ts).
        body: new Uint8Array(bytes).buffer,
        headers: { 'content-type': contentType },
      });
      if (!response.ok) {
        // Loud. The money for this image has already been spent, and a silent
        // storage failure would leave a paid-for generation with nowhere to be.
        throw new Error(
          `could not store ${storageKey}: HTTP ${response.status}. The image was `
          + 'generated and paid for; it has not been saved.',
        );
      }
    },

    async delete(storageKey) {
      // Signed for DELETE — the method is part of the canonical request (see head()).
      const url = presign(config, 'DELETE', storageKey, DOWNLOAD_URL_TTL_SECONDS);
      const response = await fetch(url, { method: 'DELETE' });
      // S3 answers 204 for a deleted object AND for one that never existed;
      // MinIO does the same. 404 is kept as success for any implementation
      // that reports it, since "gone" is the state being asked for.
      if (response.ok || response.status === 404) return;
      throw new Error(`could not delete ${storageKey}: HTTP ${response.status}`);
    },

    async list(prefix, continuationToken) {
      const path = config.forcePathStyle === false ? '/' : `/${config.bucket}`;
      const extra: [string, string][] = [['list-type', '2'], ['prefix', prefix], ['max-keys', '1000']];
      if (continuationToken !== undefined) extra.push(['continuation-token', continuationToken]);
      const url = signPath(config, 'GET', path, 60, new Date(), extra);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`listing ${prefix} answered ${res.status}`);
      const xml = await res.text();
      const keys: { key: string; size: number; modified: string | null }[] = [];
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const block = m[1] ?? '';
        const key = /<Key>([\s\S]*?)<\/Key>/.exec(block)?.[1];
        const size = /<Size>(\d+)<\/Size>/.exec(block)?.[1];
        const modified = /<LastModified>([^<]+)<\/LastModified>/.exec(block)?.[1] ?? null;
        if (key !== undefined) keys.push({ key: key.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"), size: Number(size ?? '0'), modified });
      }
      const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
      const next = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? null;
      return { keys, next: truncated ? next : null };
    },
  };
}

export class StorageObjectMissingError extends Error {
  readonly storageKey: string;
  readonly status: number;
  constructor(storageKey: string, status: number) {
    super(`storage object ${storageKey} is not readable (http ${status})`);
    this.name = 'StorageObjectMissingError';
    this.storageKey = storageKey;
    this.status = status;
  }
}
