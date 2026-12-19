/**
 * PROMO POSTING, against a scripted fake network. Nothing here reaches a
 * platform or an account: every request goes to a fake that records it and
 * answers from a script, so the tests can check the ORDER of the calls, their
 * headers and bodies, how often processing is polled, which bytes each upload
 * part carries, the ETag order, that nothing is published after a failure, and
 * that no secret survives into what a dry run prints.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  PlatformError, describeRequest, fetchTransport, idOf, scrub, type HttpRequest, type HttpResponse, type Sleep, type Transport,
} from '../../../scripts/promo/platforms/http';
import { INSTAGRAM_HOST, instagramContainerRequest, instagramProblems, instagramPublish, type InstagramReel } from '../../../scripts/promo/platforms/instagram';
import { LINKEDIN_API, linkedinInitRequest, linkedinPublish, littleText, partsOf, type LinkedinVideo } from '../../../scripts/promo/platforms/linkedin';
import {
  YOUTUBE_TOKEN_URL, YOUTUBE_UPLOAD_URL, youtubeAccessToken, youtubeTextProblems, youtubeTokenRequest, youtubeUpload, type YoutubeVideo,
} from '../../../scripts/promo/platforms/youtube';
import {
  SECRET_NAMES, alreadyPosted, closing, fileProblems, missingSecrets, parsePublishArgs, platformProblems, postLine, postText,
  postTextProblems, readPostLog, readinessProblems, recordingFacts, type PostRecord, type RecordingFacts,
} from '../../../scripts/promo/posting';
import { encodersMissing, findFfmpeg, mp4Args, mp4PathFor } from '../../../scripts/promo/transcode';
import {
  GOOGLE_AUTH_URL, YOUTUBE_UPLOAD_SCOPE, callbackResult, codeChallenge, codeExchangeRequest, codeVerifier, consentUrl, envFileText, refreshTokenOf,
} from '../../../scripts/promo/platforms/google-signin';
import { stepsFor } from '../../../scripts/promo/tour';
import { TOURS } from '../../../scripts/promo/tours/index';

/* ── a scripted network ── */

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const json = (status: number, body: unknown, headers: Record<string, string> = {}): HttpResponse => ({ status, headers, body: enc(JSON.stringify(body)) });
const bare = (status: number, headers: Record<string, string> = {}): HttpResponse => ({ status, headers, body: new Uint8Array(0) });

function network(...replies: ((req: HttpRequest) => HttpResponse)[]): { transport: Transport; seen: HttpRequest[] } {
  const seen: HttpRequest[] = [];
  const queue = [...replies];
  const transport: Transport = (req) => {
    seen.push(req);
    const next = queue.shift();
    if (next === undefined) return Promise.reject(new Error(`unexpected request: ${req.method} ${req.url}`));
    return Promise.resolve(next(req));
  };
  return { transport, seen };
}

function sleeper(): { sleep: Sleep; waits: number[] } {
  const waits: number[] = [];
  return { sleep: (ms) => { waits.push(ms); return Promise.resolve(); }, waits };
}

function bodyJson(req: HttpRequest | undefined): Record<string, unknown> {
  if (req === undefined || typeof req.body !== 'string') throw new Error('expected a JSON body');
  return JSON.parse(req.body) as Record<string, unknown>;
}

const bytes = (n: number): Uint8Array => Uint8Array.from({ length: n }, (_, i) => i % 251);

/* ── YouTube ── */

describe('YouTube upload', () => {
  const video: YoutubeVideo = { bytes: bytes(1000), mime: 'video/webm', title: 'Scene Studio | Costume AI', description: 'Every scene.', privacy: 'private' };
  const SESSION = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=abc';

  it('trades the refresh token for an access token with a form post', async () => {
    const { transport, seen } = network(() => json(200, { access_token: 'ya29.short-lived', expires_in: 3599 }));
    const token = await youtubeAccessToken({ clientId: 'cid', clientSecret: 'shh-secret', refreshToken: '1//refresh+token=' }, transport);
    expect(token).toBe('ya29.short-lived');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(YOUTUBE_TOKEN_URL);
    expect(seen[0]?.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(String(seen[0]?.body));
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('refresh_token')).toBe('1//refresh+token=');
    expect(form.get('client_secret')).toBe('shh-secret');
  });

  it('starts a session with the metadata, then sends the bytes to the session address it was given', async () => {
    const { transport, seen } = network(
      () => bare(200, { location: SESSION }),
      () => json(201, { id: 'vid123', status: { privacyStatus: 'private' } }),
    );
    const done = await youtubeUpload(video, 'ya29.token', transport);
    expect(seen.map((r) => r.method)).toEqual(['POST', 'PUT']);
    expect(seen[0]?.url).toBe(YOUTUBE_UPLOAD_URL);
    expect(seen[0]?.headers['X-Upload-Content-Length']).toBe('1000');
    expect(seen[0]?.headers['X-Upload-Content-Type']).toBe('video/webm');
    expect(seen[0]?.headers['Authorization']).toBe('Bearer ya29.token');
    const meta = bodyJson(seen[0]);
    expect(meta).toEqual({
      snippet: { title: 'Scene Studio | Costume AI', description: 'Every scene.', categoryId: '28' },
      status: { privacyStatus: 'private', selfDeclaredMadeForKids: false },
    });
    expect(seen[1]?.url).toBe(SESSION);
    expect(seen[1]?.body).toBe(video.bytes);
    expect(seen[1]?.headers['Content-Type']).toBe('video/webm');
    expect(done).toEqual({ id: 'vid123', url: 'https://www.youtube.com/watch?v=vid123' });
  });

  it('reports an upload YouTube accepted as uploaded even when its reply names no video', async () => {
    const { transport } = network(() => bare(200, { location: SESSION }), () => ({ status: 201, headers: {}, body: enc('<html>') }));
    expect(await youtubeUpload(video, 'ya29.token', transport)).toEqual({ id: null, url: null });
  });

  it('sends no bytes when the session has no https address', async () => {
    const replies: Record<string, string>[] = [{}, { location: 'http://insecure.example/upload' }];
    for (const headers of replies) {
      const { transport, seen } = network(() => bare(200, headers));
      await expect(youtubeUpload(video, 'ya29.token', transport)).rejects.toThrow('session address');
      expect(seen).toHaveLength(1);
    }
  });

  it('reports a refusal in the platform\'s words, with the token cut out of them', async () => {
    const token = 'ya29.leaky-token-9876';
    const { transport } = network(() => json(403, { error: { message: `quotaExceeded for ${token}` } }));
    const err = await youtubeUpload(video, token, transport).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlatformError);
    const message = err instanceof Error ? err.message : '';
    expect(message).toContain('HTTP 403');
    expect(message).toContain('quotaExceeded');
    expect(message).not.toContain(token);
    expect(message).toContain('…9876');
  });

  it('refuses text YouTube would refuse, before any request', async () => {
    expect(youtubeTextProblems({ title: 'a'.repeat(100), description: '' })).toEqual([]);
    expect(youtubeTextProblems({ title: 'a'.repeat(101), description: '' })).toHaveLength(1);
    expect(youtubeTextProblems({ title: 'Look <here>', description: '' })).toHaveLength(1);
    expect(youtubeTextProblems({ title: 'ok', description: 'x'.repeat(5001) })).toHaveLength(1);
    const { transport, seen } = network();
    await expect(youtubeUpload({ ...video, title: '' }, 't', transport)).rejects.toThrow('empty');
    expect(seen).toHaveLength(0);
  });
});

/* ── Instagram ── */

describe('Instagram Reels', () => {
  const reel: InstagramReel = { userId: '17841400000000000', version: 'v27.0', videoUrl: 'https://cdn.example.com/reel.mp4', caption: 'Every scene.' };
  const api = (p: string): string => `${INSTAGRAM_HOST}/v27.0/${p}`;
  const poll = { everyMs: 60_000, max: 5 };

  it('makes a container, polls until FINISHED, publishes that container, then reads its address', async () => {
    const { transport, seen } = network(
      () => json(200, { id: 'c1' }),
      () => json(200, { status_code: 'IN_PROGRESS' }),
      () => json(200, { status_code: 'IN_PROGRESS' }),
      () => json(200, { status_code: 'FINISHED' }),
      () => json(200, { id: 'm1' }),
      () => json(200, { permalink: 'https://www.instagram.com/reel/abc/' }),
    );
    const { sleep, waits } = sleeper();
    const done = await instagramPublish(reel, 'ig-token', transport, sleep, poll);
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual([
      `POST ${api('17841400000000000/media')}`,
      `GET ${api('c1?fields=status_code,status')}`,
      `GET ${api('c1?fields=status_code,status')}`,
      `GET ${api('c1?fields=status_code,status')}`,
      `POST ${api('17841400000000000/media_publish')}`,
      `GET ${api('m1?fields=permalink')}`,
    ]);
    expect(bodyJson(seen[0])).toEqual({ media_type: 'REELS', video_url: reel.videoUrl, caption: 'Every scene.', share_to_feed: true });
    expect(bodyJson(seen[4])).toEqual({ creation_id: 'c1' });
    expect(seen.every((r) => r.headers['Authorization'] === 'Bearer ig-token')).toBe(true);
    expect(seen.every((r) => !r.url.includes('ig-token'))).toBe(true);
    expect(waits).toEqual([60_000, 60_000, 60_000]);
    expect(done).toEqual({ id: 'm1', url: 'https://www.instagram.com/reel/abc/', polls: 3 });
  });

  it('publishes nothing when processing fails or expires', async () => {
    for (const code of ['ERROR', 'EXPIRED']) {
      const { transport, seen } = network(() => json(200, { id: 'c1' }), () => json(200, { status_code: code, status: 'bad codec' }));
      const { sleep } = sleeper();
      await expect(instagramPublish(reel, 'ig-token', transport, sleep, poll)).rejects.toThrow(`the container is ${code}`);
      expect(seen.some((r) => r.url.endsWith('/media_publish'))).toBe(false);
    }
  });

  it('gives up after five checks a minute apart, and publishes nothing', async () => {
    const { transport, seen } = network(() => json(200, { id: 'c1' }), ...Array.from({ length: 5 }, () => () => json(200, { status_code: 'IN_PROGRESS' })));
    const { sleep, waits } = sleeper();
    await expect(instagramPublish(reel, 'ig-token', transport, sleep, poll)).rejects.toThrow('still not FINISHED after 5 checks');
    expect(waits).toEqual([60_000, 60_000, 60_000, 60_000, 60_000]);
    expect(seen).toHaveLength(6);
    expect(seen.some((r) => r.url.endsWith('/media_publish'))).toBe(false);
  });

  it('stops on a status it does not know rather than publishing', async () => {
    const { transport, seen } = network(() => json(200, { id: 'c1' }), () => json(200, { status_code: 'PUBLISHED' }));
    const { sleep } = sleeper();
    await expect(instagramPublish(reel, 'ig-token', transport, sleep, poll)).rejects.toThrow('unexpected status_code');
    expect(seen.some((r) => r.url.endsWith('/media_publish'))).toBe(false);
  });

  it('reports a published reel as published even when its address cannot be read back', async () => {
    const tail = [
      (): HttpResponse => json(200, { id: 'c1' }),
      (): HttpResponse => json(200, { status_code: 'FINISHED' }),
      (): HttpResponse => json(200, { id: 'm1' }),
    ];
    const failing = network(...tail, () => json(500, { error: 'later' }));
    const done = await instagramPublish(reel, 'ig-token', failing.transport, sleeper().sleep, poll);
    expect(done).toEqual({ id: 'm1', url: null, polls: 1 });
    // The fake rejects a request it has no answer for: the same as the network dropping.
    const dropped = network(...tail);
    expect(await instagramPublish(reel, 'ig-token', dropped.transport, sleeper().sleep, poll)).toEqual({ id: 'm1', url: null, polls: 1 });
  });

  it('reports a 200 from publishing as published even without an id, and asks nothing more', async () => {
    const { transport, seen } = network(
      () => json(200, { id: 'c1' }), () => json(200, { status_code: 'FINISHED' }), () => json(200, { success: true }),
    );
    expect(await instagramPublish(reel, 'ig-token', transport, sleeper().sleep, poll)).toEqual({ id: null, url: null, polls: 1 });
    expect(seen).toHaveLength(3);
  });

  it('refuses a request it can see is wrong before sending anything', async () => {
    expect(instagramProblems(reel)).toEqual([]);
    expect(instagramProblems({ ...reel, userId: 'me' })).toHaveLength(1);
    expect(instagramProblems({ ...reel, version: 'v27' })).toHaveLength(1);
    expect(instagramProblems({ ...reel, videoUrl: 'http://cdn.example.com/reel.mp4' })).toHaveLength(1);
    expect(instagramProblems({ ...reel, caption: 'x'.repeat(2201) })).toHaveLength(1);
    const { transport, seen } = network();
    await expect(instagramPublish({ ...reel, version: '27' }, 't', transport, sleeper().sleep, poll)).rejects.toThrow('IG_GRAPH_VERSION');
    expect(seen).toHaveLength(0);
  });
});

/* ── LinkedIn ── */

describe('LinkedIn video post', () => {
  const file = bytes(10);
  const post: LinkedinVideo = {
    author: 'urn:li:person:AbC123', version: '202611', bytes: file, title: 'Scene Studio', commentary: 'A sample (invented) script.',
  };
  const VIDEO = 'urn:li:video:C5505AQH';
  const instructions = [
    { uploadUrl: 'https://www.linkedin.com/dms-uploads/one', firstByte: 0, lastByte: 3 },
    { uploadUrl: 'https://www.linkedin.com/dms-uploads/two', firstByte: 4, lastByte: 7 },
    { uploadUrl: 'https://www.linkedin.com/dms-uploads/three', firstByte: 8, lastByte: 9 },
  ];
  const poll = { everyMs: 5000, max: 60 };
  const init = (list: unknown = instructions): (() => HttpResponse) => () => json(200, { value: { video: VIDEO, uploadToken: '', uploadInstructions: list } });

  it('escapes every reserved character of little text, and nothing else', () => {
    expect(littleText('A sample (invented) script.')).toBe('A sample \\(invented\\) script.');
    expect(littleText('|{}@[]()<>#\\*_~')).toBe('\\|\\{\\}\\@\\[\\]\\(\\)\\<\\>\\#\\\\\\*\\_\\~');
    expect(littleText('Plain words, a full stop: and a colon.')).toBe('Plain words, a full stop: and a colon.');
  });

  it('accepts upload parts only when they cover the file once, in order', () => {
    expect(partsOf(instructions, 10)).toHaveLength(3);
    expect(() => partsOf([], 10)).toThrow('no upload instructions');
    expect(() => partsOf([instructions[1], instructions[0], instructions[2]], 10)).toThrow('expected it to start at 0');
    expect(() => partsOf([instructions[0], instructions[2]], 10)).toThrow('expected it to start at 4');
    expect(() => partsOf(instructions.slice(0, 2), 10)).toThrow('cover 8 bytes of 10');
    expect(() => partsOf([{ ...instructions[0], uploadUrl: 'http://x' }], 4)).toThrow('https');
  });

  it('uploads each part\'s own bytes, finalises with the ETags in part order, waits until it plays, then posts', async () => {
    const { transport, seen } = network(
      init(),
      () => bare(200, { etag: '"zz-first"' }),
      () => bare(200, { etag: 'aa-second' }),
      () => bare(201, { etag: '"mm-third"' }),
      () => json(200, {}),
      () => json(200, { id: VIDEO, status: 'PROCESSING' }),
      () => json(200, { id: VIDEO, status: 'AVAILABLE' }),
      () => bare(201, { 'x-restli-id': 'urn:li:share:6844785523593134080' }),
    );
    const { sleep, waits } = sleeper();
    const done = await linkedinPublish(post, 'li-token', transport, sleep, poll);

    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual([
      `POST ${LINKEDIN_API}/videos?action=initializeUpload`,
      'PUT https://www.linkedin.com/dms-uploads/one',
      'PUT https://www.linkedin.com/dms-uploads/two',
      'PUT https://www.linkedin.com/dms-uploads/three',
      `POST ${LINKEDIN_API}/videos?action=finalizeUpload`,
      `GET ${LINKEDIN_API}/videos/${encodeURIComponent(VIDEO)}`,
      `GET ${LINKEDIN_API}/videos/${encodeURIComponent(VIDEO)}`,
      `POST ${LINKEDIN_API}/posts`,
    ]);
    expect(bodyJson(seen[0])).toEqual({ initializeUploadRequest: { owner: 'urn:li:person:AbC123', fileSizeBytes: 10, uploadCaptions: false, uploadThumbnail: false } });

    // Each part carries exactly its own byte range, and no token: the addresses are pre-signed.
    const sent = seen.slice(1, 4).map((r) => (r.body instanceof Uint8Array ? [...r.body] : []));
    expect(sent).toEqual([[...file.subarray(0, 4)], [...file.subarray(4, 8)], [...file.subarray(8, 10)]]);
    expect(seen.slice(1, 4).every((r) => r.headers['Authorization'] === undefined)).toBe(true);

    // The ETags in the order of the parts — not sorted, and without HTTP's quotes.
    expect(bodyJson(seen[4])).toEqual({ finalizeUploadRequest: { video: VIDEO, uploadToken: '', uploadedPartIds: ['zz-first', 'aa-second', 'mm-third'] } });

    const api = [seen[0], seen[4], seen[5], seen[6], seen[7]];
    expect(api.every((r) => r?.headers['Linkedin-Version'] === '202611' && r.headers['X-Restli-Protocol-Version'] === '2.0.0')).toBe(true);
    expect(api.every((r) => r?.headers['Authorization'] === 'Bearer li-token')).toBe(true);
    expect(waits).toEqual([5000, 5000]);

    expect(bodyJson(seen[7])).toEqual({
      author: 'urn:li:person:AbC123',
      commentary: 'A sample \\(invented\\) script.',
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: 'Scene Studio', id: VIDEO } },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    });
    expect(done).toEqual({
      video: VIDEO, post: 'urn:li:share:6844785523593134080',
      url: 'https://www.linkedin.com/feed/update/urn:li:share:6844785523593134080/', parts: 3, polls: 2,
    });
  });

  it('sends no byte when the parts are out of order', async () => {
    const { transport, seen } = network(init([instructions[2], instructions[0], instructions[1]]));
    await expect(linkedinPublish(post, 'li-token', transport, sleeper().sleep, poll)).rejects.toThrow('expected it to start at 0');
    expect(seen).toHaveLength(1);
  });

  it('stops when a part comes back without an ETag', async () => {
    const { transport, seen } = network(init(), () => bare(200, { etag: '"a"' }), () => bare(200));
    await expect(linkedinPublish(post, 'li-token', transport, sleeper().sleep, poll)).rejects.toThrow('sending part 2 of 3');
    expect(seen.some((r) => r.url.includes('finalizeUpload'))).toBe(false);
  });

  it('posts nothing when processing fails', async () => {
    const { transport, seen } = network(
      init(), () => bare(200, { etag: 'a' }), () => bare(200, { etag: 'b' }), () => bare(200, { etag: 'c' }), () => json(200, {}),
      () => json(200, { status: 'PROCESSING_FAILED', processingFailureReason: 'unsupported file' }),
    );
    await expect(linkedinPublish(post, 'li-token', transport, sleeper().sleep, poll)).rejects.toThrow('unsupported file');
    expect(seen.some((r) => r.url.endsWith('/posts'))).toBe(false);
  });

  it('records a 201 without a post id as posted, so a re-run cannot post it twice', async () => {
    const { transport } = network(
      init(), () => bare(200, { etag: 'a' }), () => bare(200, { etag: 'b' }), () => bare(200, { etag: 'c' }), () => json(200, {}),
      () => json(200, { status: 'AVAILABLE' }), () => bare(201),
    );
    const done = await linkedinPublish(post, 'li-token', transport, sleeper().sleep, poll);
    expect(done.post).toBeNull();
    expect(done.url).toBeNull();
    expect(done.video).toBe(VIDEO);
  });

  it('refuses an author that is not a person or a company page, before sending anything', async () => {
    const { transport, seen } = network();
    await expect(linkedinPublish({ ...post, author: 'me' }, 't', transport, sleeper().sleep, poll)).rejects.toThrow('LINKEDIN_AUTHOR_URN');
    await expect(linkedinPublish({ ...post, version: '2026-11' }, 't', transport, sleeper().sleep, poll)).rejects.toThrow('LINKEDIN_VERSION');
    expect(seen).toHaveLength(0);
  });
});

/* ── what a dry run prints ── */

describe('a dry run prints no secret', () => {
  // Real tokens hold characters a form body or a URL re-spells: "/" becomes %2F, "+" becomes %2B.
  const refresh = '1//0gREFRESH+tok/en=ABCD';
  const clientSecret = 'GOCSPX-client+secret/WXYZ';
  const igToken = 'IGAAtoken/with+chars=1234';
  const liToken = 'AQVlinkedin_token-5678';
  const all = [refresh, clientSecret, igToken, liToken];
  const spellings = (s: string): string[] => [s, encodeURIComponent(s), new URLSearchParams({ s }).toString().slice(2)];

  it('cuts every spelling of every secret from each platform\'s first request', () => {
    const printed = [
      describeRequest(youtubeTokenRequest({ clientId: 'client-id', clientSecret, refreshToken: refresh }), all),
      describeRequest(instagramContainerRequest({ userId: '1784', version: 'v27.0', videoUrl: 'https://x.example/v.mp4', caption: 'c' }, igToken), all),
      describeRequest(linkedinInitRequest({ author: 'urn:li:person:x', version: '202611', bytes: bytes(5), title: 't', commentary: 'c' }, liToken), all),
    ].join('\n');
    for (const s of all) {
      for (const spelled of spellings(s)) expect(printed).not.toContain(spelled);
      expect(printed).toContain(`…${s.slice(-4)}`);
    }
    // The request is still recognisable: the endpoint and the field names are there.
    expect(printed).toContain(YOUTUBE_TOKEN_URL);
    expect(printed).toContain('refresh_token=');
    expect(printed).toContain('initializeUploadRequest');
  });

  it('describes a video body by its size, never its bytes', () => {
    const out = describeRequest({ method: 'PUT', url: 'https://u.example/p', headers: {}, body: bytes(42) }, []);
    expect(out).toContain('<42 bytes of video>');
  });

  it('cuts a secret wherever it appears in text', () => {
    expect(scrub(`token ${liToken} and again ${encodeURIComponent(igToken)}`, all)).toBe('token …5678 and again …1234');
  });
});

/* ── turning WebM into MP4 ── */

describe('the MP4 for Instagram and LinkedIn', () => {
  const FULL = [
    'Encoders:',
    ' V..... = Video',
    ' A..... = Audio',
    ' ------',
    ' V....D libx264              libx264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)',
    ' V....D libvpx               libvpx VP8 (codec vp8)',
    ' A....D aac                  AAC (Advanced Audio Coding)',
  ].join('\n');
  // The shape of Playwright's own build: VP8 and PNG, nothing an MP4 needs.
  const PLAYWRIGHTS = ['Encoders:', ' ------', ' V....D libvpx  libvpx VP8 (codec vp8)', ' V....D png  PNG (Portable Network Graphics) image'].join('\n');

  it('asks the ffmpeg build which encoders it has', () => {
    expect(encodersMissing(FULL)).toEqual([]);
    expect(encodersMissing(PLAYWRIGHTS)).toEqual(['libx264', 'aac']);
    // The legend above the dashes is not a list of encoders.
    expect(encodersMissing('Encoders:\n V..... = libx264\n A..... = aac\n ------\n')).toEqual(['libx264', 'aac']);
  });

  it('makes H.264 in 4:2:0 with silent AAC at 48 kHz, the index at the front and no edit list', () => {
    const args = mp4Args('/v/in.webm', '/v/out.mp4');
    const after = (flag: string): string | undefined => args[args.indexOf(flag) + 1];
    expect(after('-i')).toBe('/v/in.webm');
    expect(after('-c:v')).toBe('libx264');
    expect(after('-pix_fmt')).toBe('yuv420p');
    expect(after('-c:a')).toBe('aac');
    expect(after('-ar')).toBe('48000');
    expect(after('-ac')).toBe('2');
    expect(after('-movflags')).toBe('+faststart');
    // Instagram: "no edit lists, moov atom at the front of the file".
    expect(after('-use_editlist')).toBe('0');
    expect(after('-map_metadata')).toBe('-1');
    expect(args).toContain('-shortest');
    expect(args.at(-1)).toBe('/v/out.mp4');
  });

  it('names the MP4 after the recording and refuses a failed take', () => {
    expect(mp4PathFor('/v/scene-studio-reel-20261219T031502Z.webm')).toBe('/v/scene-studio-reel-20261219T031502Z.mp4');
    expect(() => mp4PathFor('/v/x.failed.webm')).toThrow('not a finished recording');
    expect(() => mp4PathFor('/v/x.mp4')).toThrow('not a finished recording');
  });

  it('uses FFMPEG_PATH alone when it is set, and PATH otherwise', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'promo-ffmpeg-'));
    const exe = path.join(dir, 'ffmpeg');
    writeFileSync(exe, '#!/bin/sh\n');
    chmodSync(exe, 0o755);
    expect(findFfmpeg({ PATH: `/nowhere${path.delimiter}${dir}` })).toBe(exe);
    expect(findFfmpeg({ FFMPEG_PATH: exe, PATH: '' })).toBe(exe);
    // An explicit path that is wrong is an answer, not a hint: no quiet fallback to PATH.
    expect(findFfmpeg({ FFMPEG_PATH: path.join(dir, 'missing'), PATH: dir })).toBeNull();
    expect(findFfmpeg({ PATH: '/nowhere' })).toBeNull();
  });
});

/* ── the recording, its words, and the post log ── */

const SHA = 'a'.repeat(64);

function manifest(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    tour: 'scene-studio',
    title: 'Scene Studio',
    format: 'reel',
    video: { file: 'x.webm', width: 1080, height: 1920, fps: 25, codec: 'vp8', bytes: 123_456, sha256: SHA },
    durationMs: 41_200,
    shortEligible: true,
    cues: [
      { kind: 'card', text: 'Scene Studio', startMs: 0, endMs: 2000 },
      { kind: 'caption', text: 'Drop in a screenplay: PDF, Final Draft or Fountain', startMs: 2000, endMs: 5000 },
      { kind: 'caption', text: 'Every scene, with its pages', startMs: 5000, endMs: 8000 },
      { kind: 'caption', text: 'Every scene, with its pages', startMs: 9000, endMs: 10_000 },
      { kind: 'end', text: 'Costume AI', startMs: 38_000, endMs: 41_000 },
    ],
    error: null,
    ...over,
  });
}

function facts(over: Record<string, unknown> = {}): RecordingFacts {
  const f = recordingFacts(manifest(over));
  if (typeof f === 'string') throw new Error(f);
  return f;
}

describe('the recording a post is made from', () => {
  it('reads what posting needs from the manifest, each caption once and in order', () => {
    const f = facts();
    expect(f.sha256).toBe(SHA);
    expect(f.captions).toEqual(['Drop in a screenplay: PDF, Final Draft or Fountain', 'Every scene, with its pages']);
    expect(f.shortEligible).toBe(true);
  });

  it('refuses a failed take and a manifest that does not name its video', () => {
    expect(recordingFacts(manifest({ error: 'no frame' }))).toContain('failed take');
    expect(recordingFacts(manifest({ video: { bytes: 1, sha256: 'nope' } }))).toContain('hash');
    expect(recordingFacts(manifest({ error: undefined }))).toContain('failed take');
    expect(recordingFacts('{')).toContain('not JSON');
  });

  it('says in the post only what the video said, then the end card\'s line', () => {
    const t = postText(facts(), null);
    expect(t.title).toBe('Scene Studio | Costume AI');
    expect(t.description.split('\n')).toEqual([
      'Drop in a screenplay: PDF, Final Draft or Fountain.',
      'Every scene, with its pages.',
      '',
      'Script breakdown and costume design for film and TV.',
    ]);
    expect(postText(facts(), ' https://costume.example ').description.split('\n').at(-1)).toBe('https://costume.example');
  });

  it('refuses post text that credits a model with the breakdown, and keeps an honest denial', () => {
    const claim = postText(facts({ cues: [{ kind: 'caption', text: 'AI builds the scene-by-scene breakdown', startMs: 0, endMs: 900 }] }), null);
    expect(postTextProblems(claim)).toHaveLength(1);
    const denial = postText(facts({ cues: [{ kind: 'caption', text: 'Nothing here is written by a model', startMs: 0, endMs: 900 }] }), null);
    expect(postTextProblems(denial)).toEqual([]);
  });

  it('passes for every tour as written', () => {
    expect(TOURS.length).toBeGreaterThan(0);
    for (const tour of TOURS) {
      const captions = stepsFor(tour.steps, 'reel').flatMap((s) => (s.kind === 'caption' ? [{ kind: 'caption', text: s.text, startMs: 0, endMs: 900 }] : []));
      expect(captions.length, tour.id).toBeGreaterThan(0);
      expect(postTextProblems(postText(facts({ tour: tour.id, title: tour.title, cues: captions }), null)), tour.id).toEqual([]);
    }
  });

  it('sends each platform only what it takes', () => {
    expect(platformProblems('youtube', facts())).toEqual([]);
    expect(platformProblems('instagram', facts())).toEqual([]);
    expect(platformProblems('instagram', facts({ format: 'landscape' }))).toHaveLength(1);
    expect(platformProblems('linkedin', facts({ durationMs: 2500 }))).toHaveLength(1);
    expect(platformProblems('instagram', facts({ durationMs: 2500 }))).toHaveLength(1);
    expect(fileProblems('linkedin', 70_000)).toHaveLength(1);
    expect(fileProblems('linkedin', 5_000_000)).toEqual([]);
    expect(fileProblems('instagram', 301 * 1024 ** 2)).toHaveLength(1);
  });

  describe('the dry run refuses what --post would refuse', () => {
    const youtubeEnv = { YOUTUBE_CLIENT_ID: 'cid', YOUTUBE_CLIENT_SECRET: 'GOCSPX-s', YOUTUBE_REFRESH_TOKEN: '1//r' };
    const instagramEnv = { INSTAGRAM_USER_ID: '17841400000000000', INSTAGRAM_ACCESS_TOKEN: 'IGAA-t', IG_GRAPH_VERSION: 'v27.0' };
    const linkedinEnv = { LINKEDIN_ACCESS_TOKEN: 'AQ-t', LINKEDIN_AUTHOR_URN: 'urn:li:person:abc123' };
    const ready = (p: 'youtube' | 'instagram' | 'linkedin', env: Record<string, string>, f = facts()): string[] =>
      readinessProblems(p, f, postText(f, null), env, [], false);

    it('is ready when every value is one the platform takes', () => {
      expect(ready('youtube', youtubeEnv)).toEqual([]);
      expect(ready('instagram', instagramEnv)).toEqual([]);
      expect(ready('linkedin', linkedinEnv)).toEqual([]);
    });

    it('LinkedIn: an author that is not a person or a company, and a version that is not YYYYMM', () => {
      const problems = ready('linkedin', { ...linkedinEnv, LINKEDIN_AUTHOR_URN: 'urn:li:member:12345', LINKEDIN_VERSION: '2026-11' });
      expect(problems).toHaveLength(2);
      expect(problems.join('\n')).toContain('LINKEDIN_AUTHOR_URN must be urn:li:person');
      expect(problems.join('\n')).toContain('LINKEDIN_VERSION must be YYYYMM');
    });

    it('Instagram: a version without its v, and an account id that is not a number', () => {
      const problems = ready('instagram', { ...instagramEnv, IG_GRAPH_VERSION: '27.0', INSTAGRAM_USER_ID: 'costume.ai' });
      expect(problems).toHaveLength(2);
      expect(problems.join('\n')).toContain('IG_GRAPH_VERSION must look like v27.0');
      expect(problems.join('\n')).toContain('INSTAGRAM_USER_ID must be the numeric');
    });

    it('YouTube: angle brackets in the text, which YouTube refuses after the token is spent', () => {
      const f = facts({ cues: [{ kind: 'caption', text: 'Script > breakdown, by fixed rules', startMs: 0, endMs: 900 }] });
      expect(ready('youtube', youtubeEnv, f)).toEqual(['YouTube refuses < and > in a title or description']);
    });
  });

  it('names missing secrets and never repeats a value', () => {
    expect(missingSecrets('youtube', { YOUTUBE_CLIENT_ID: 'id', YOUTUBE_CLIENT_SECRET: ' ', YOUTUBE_REFRESH_TOKEN: 'secret-value' })).toEqual(['YOUTUBE_CLIENT_SECRET']);
    expect(missingSecrets('linkedin', {})).toEqual([...SECRET_NAMES.linkedin]);
    const out = missingSecrets('instagram', { INSTAGRAM_ACCESS_TOKEN: 'IGAA-secret' }).join(' ');
    expect(out).not.toContain('IGAA-secret');
  });
});

describe('one post per recording per platform', () => {
  const posted: PostRecord = {
    platform: 'youtube', recording: SHA, file: 'x.webm', postedAt: '2026-12-19T01:00:00.000Z', id: 'vid123', url: 'https://www.youtube.com/watch?v=vid123',
  };

  it('finds a post by recording AND platform', () => {
    const log = readPostLog(postLine(posted) + postLine({ ...posted, platform: 'linkedin', id: null, url: null }));
    expect(log).toHaveLength(2);
    expect(alreadyPosted(log, SHA, 'youtube')?.id).toBe('vid123');
    expect(alreadyPosted(log, SHA, 'linkedin')?.url).toBeNull();
    expect(alreadyPosted(log, SHA, 'instagram')).toBeNull();
    expect(alreadyPosted(log, 'b'.repeat(64), 'youtube')).toBeNull();
  });

  it('refuses to read a log it cannot read, rather than guessing nothing was posted', () => {
    expect(readPostLog('')).toEqual([]);
    expect(() => readPostLog(`${postLine(posted)}{oops\n`)).toThrow('line 2 is not JSON');
    expect(() => readPostLog(`${JSON.stringify({ ...posted, platform: 'tiktok' })}\n`)).toThrow('line 1 is not a post record');
  });

  it('counts a post that went up but could not be logged as POSTED, and still exits non-zero', () => {
    // Reported as "0 of 1 posted", a reader re-runs, and with the log line missing the video goes up twice.
    const end = closing(['posted, not logged'], true);
    expect(end.line).toBe('1 of 1 platform(s) posted. 1 not logged: add the line(s) above to posted.jsonl by hand before posting again.');
    expect(end.exitCode).toBe(1);
    expect(closing(['posted', 'posted, not logged', 'failed'], true).line)
      .toBe('2 of 3 platform(s) posted. 1 not logged: add the line(s) above to posted.jsonl by hand before posting again.');
  });

  it('closes a clean run with exit 0, and anything short of it with exit 1', () => {
    expect(closing(['posted', 'posted'], true)).toEqual({ line: '2 of 2 platform(s) posted.', exitCode: 0 });
    expect(closing(['ready', 'not ready'], false)).toEqual({ line: '1 of 2 platform(s) ready.', exitCode: 1 });
    expect(closing(['posted', 'failed'], true)).toEqual({ line: '1 of 2 platform(s) posted.', exitCode: 1 });
  });
});

describe('the publish command line', () => {
  it('is a dry run, private, and asks for a video and platforms', () => {
    const o = parsePublishArgs(['--video', '/v/x.webm', '--to', 'linkedin,youtube']);
    if (typeof o === 'string') throw new Error(o);
    expect(o.post).toBe(false);
    expect(o.privacy).toBe('private');
    expect(o.to).toEqual(['youtube', 'linkedin']);
    expect(parsePublishArgs(['--to', 'youtube'])).toBe('--video is required');
    expect(parsePublishArgs(['--video', 'x.webm'])).toBe('--to is required');
    expect(parsePublishArgs(['--video', 'x.webm', '--to', 'tiktok'])).toBe('unknown platform: tiktok');
    expect(parsePublishArgs(['--video', 'x.webm', '--to', 'youtube', '--privacy', 'secret'])).toContain('--privacy takes');
    expect(parsePublishArgs(['--video', 'x.webm', '--to', 'youtube', '--postt'])).toBe('unknown option: --postt');
  });
});

describe('the real network door', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function capture(): RequestInit[] {
    const seen: RequestInit[] = [];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      seen.push(init);
      return Promise.resolve(new Response('{"id":"x"}', { status: 200, headers: { ETag: '"e1"' } }));
    });
    return seen;
  }

  it('never follows a redirect unless the request asks to', async () => {
    const seen = capture();
    await fetchTransport({ method: 'POST', url: 'https://api.example/x', headers: { Authorization: 'Bearer t' }, body: '{}' });
    await fetchTransport({ method: 'PUT', url: 'https://up.example/p', headers: { authorization: 'Bearer t' }, body: bytes(3) });
    // Google's token calls carry the client secret and the refresh token (or the code and verifier) in the BODY,
    // with no Authorization header: a redirect would re-send them wherever it points.
    await fetchTransport(youtubeTokenRequest({ clientId: 'cid', clientSecret: 'GOCSPX-s', refreshToken: '1//r' }));
    await fetchTransport(codeExchangeRequest({ code: '4/0Ab', clientId: 'cid', clientSecret: 'GOCSPX-s', redirectUri: 'http://127.0.0.1:53682', verifier: 'v'.repeat(43) }));
    // A pre-signed upload address carries its signature in the URL.
    await fetchTransport({ method: 'PUT', url: 'https://up.example/p?sig=s', headers: {}, body: bytes(3) });
    await fetchTransport({ method: 'GET', url: 'https://cdn.example/v.mp4', headers: {}, followRedirects: true });
    expect(seen.map((i) => i.redirect)).toEqual(['manual', 'manual', 'manual', 'manual', 'manual', 'follow']);
  });

  it('hands back header names in lower case and the body as bytes', async () => {
    capture();
    const res = await fetchTransport({ method: 'GET', url: 'https://cdn.example/v.mp4', headers: {} });
    expect(res.headers['etag']).toBe('"e1"');
    expect(idOf(res)).toBe('x');
  });

  it('reads an id only when there is one', () => {
    const reply = (text: string): HttpResponse => ({ status: 200, headers: {}, body: enc(text) });
    expect(idOf(reply('{"id":"17890"}'))).toBe('17890');
    expect(idOf(reply('{"id":""}'))).toBeNull();
    expect(idOf(reply('{"id":17890}'))).toBeNull();
    expect(idOf(reply('not json'))).toBeNull();
    expect(idOf(reply('null'))).toBeNull();
  });
});

/* ── the one-time YouTube sign-in ── */

describe('YouTube sign-in', () => {
  // RFC 7636, appendix B: these 32 octets, their verifier, and its S256 challenge.
  const OCTETS = [116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121];
  const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

  it('makes the PKCE pair the RFC\'s own example makes', () => {
    expect(codeVerifier(() => Uint8Array.from(OCTETS))).toBe(VERIFIER);
    expect(codeChallenge(VERIFIER)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    expect(() => codeChallenge(VERIFIER.slice(0, 42))).toThrow('43 to 128');
    expect(() => codeChallenge(`${VERIFIER}+`)).toThrow('unreserved');
  });

  it('asks for upload permission only, with the challenge and a state, and comes back to this machine', () => {
    const url = new URL(consentUrl({ clientId: 'cid.apps.googleusercontent.com', redirectUri: 'http://127.0.0.1:53682', challenge: 'chal', state: 'st-1' }));
    expect(`${url.origin}${url.pathname}`).toBe(GOOGLE_AUTH_URL);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'cid.apps.googleusercontent.com',
      redirect_uri: 'http://127.0.0.1:53682',
      response_type: 'code',
      scope: YOUTUBE_UPLOAD_SCOPE,
      code_challenge: 'chal',
      code_challenge_method: 'S256',
      state: 'st-1',
    });
  });

  it('takes the code only from a reply carrying this sign-in\'s state', () => {
    expect(callbackResult('/?state=st-1&code=4%2F0Ab-code', 'st-1')).toEqual({ code: '4/0Ab-code' });
    expect(callbackResult('/?state=st-1&error=access_denied', 'st-1')).toEqual({ error: 'Google said: access_denied' });
    expect(callbackResult('/?state=st-1', 'st-1')).toEqual({ error: 'the reply carried no code' });
    expect(callbackResult('/?state=someone-else&code=x', 'st-1')).toBeNull();
    expect(callbackResult('/favicon.ico', 'st-1')).toBeNull();
  });

  it('trades the code with the verifier, and reads the refresh token out of the reply', () => {
    const req = codeExchangeRequest({ code: '4/0Ab', clientId: 'cid', clientSecret: 'GOCSPX-s', redirectUri: 'http://127.0.0.1:53682', verifier: VERIFIER });
    expect(req.url).toBe(YOUTUBE_TOKEN_URL);
    expect(Object.fromEntries(new URLSearchParams(String(req.body)))).toEqual({
      code: '4/0Ab', client_id: 'cid', client_secret: 'GOCSPX-s', redirect_uri: 'http://127.0.0.1:53682',
      grant_type: 'authorization_code', code_verifier: VERIFIER,
    });
    expect(refreshTokenOf(json(200, { access_token: 'a', refresh_token: '1//0g-refresh' }), [])).toBe('1//0g-refresh');
    expect(() => refreshTokenOf(json(200, { access_token: 'a' }), [])).toThrow('refresh_token');
    const err = (() => { try { refreshTokenOf(json(400, { error: 'invalid_grant', echo: 'GOCSPX-leaky-WXYZ' }), ['GOCSPX-leaky-WXYZ']); return ''; } catch (e) { return e instanceof Error ? e.message : ''; } })();
    expect(err).toContain('invalid_grant');
    expect(err).not.toContain('GOCSPX-leaky');
  });

  it('writes a file a shell reads back exactly, whatever the token holds', () => {
    const tricky = `1//0g$HOME'"\`;x\\y`;
    const dir = mkdtempSync(path.join(tmpdir(), 'promo-env-'));
    const file = path.join(dir, 'youtube.env');
    writeFileSync(file, envFileText({ YOUTUBE_CLIENT_ID: 'cid', YOUTUBE_REFRESH_TOKEN: tricky }));
    const read = spawnSync('sh', ['-c', `. "${file}"; printf %s "$YOUTUBE_REFRESH_TOKEN"`], { encoding: 'utf8' });
    expect(read.status).toBe(0);
    expect(read.stdout).toBe(tricky);
    expect(() => envFileText({ YOUTUBE_REFRESH_TOKEN: 'a\nb' })).toThrow('line break');
    expect(() => envFileText({ 'bad-name': 'x' })).toThrow('variable name');
  });
});
