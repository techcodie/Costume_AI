/**
 * VOICE NOTES IN THE CHAT, AND HER VOICE PER WEBSITE (0246; routes/assistant-chats.ts, assistant/voice-notes.ts,
 * assistant/chat-reader.ts, routes/human-assistant.ts).
 *
 * Pinned, each by what a person would see:
 *   - the rules: which names are voice notes, a length as a person reads it, the citation, a WAV header's length;
 *   - a member attaches a short WAV in this app's corner: it is heard by the fake transcriber, its length is the WAV
 *     header's, its words come back without page headings, and a question about them cites "Voice note, 0:01 · …"
 *     with no page;
 *   - an anonymous visitor is refused while the website says no, and taken once it says yes;
 *   - too big and too long are refused before the upload, and a note whose header is longer than the limit fails
 *     after it, in one plain line;
 *   - the monthly cap refuses a note before the service is asked, and a heard note is a call on the website's month;
 *   - a transcriber that is not set up, or that fails, leaves one plain line, never "reading" for ever;
 *   - on another website, a voice note is one of its questions for the day;
 *   - the admin's card reads his defaults and refuses a value out of range in a sentence; her voice per website is
 *     the browser's or the natural one, and a save without it keeps it.
 *
 * No real speech service is called: TRANSCRIBE_PROVIDER=fake hears the words a WAV carries in a chunk of its own
 * (transcription/clip.ts), and the failing service is a local server. Every text here is invented for the test.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { chatFileKind, fileItems } from '../src/assistant/chats.js';
import type {
  AssistantChatFile, AssistantChatFileStarted, AssistantChatsState, AssistantChatsVoiceState, AssistantVoicePrefs,
} from '../src/assistant/chats-contract.js';
import type { AssistantReply, AssistantWebsiteKeyed } from '../src/assistant/contract.js';
import {
  tooLong, VOICE_CAP, VOICE_DAY, VOICE_FAILED, VOICE_NO_WORDS, VOICE_OFF, voiceLength, voiceTitle, voiceTooBig, voiceTooLong, voiceTypeOf,
  wavSeconds,
} from '../src/assistant/voice-notes.js';
import { FAKE_SPEECH_MARK } from '../src/transcription/clip.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME_ORG = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const VISITOR = 'visitor-vvvvvvvvvvvvvvvv';
const SHOP = 'https://voice-shop.example.com';
const BASE = '/v1/admin/cms/assistant';

/**
 * A WAV file of silence: 8-bit mono at `rate` samples a second, `seconds` long, and, when `words` is given, a chunk of
 * its own (`note`) that carries them for the fake transcriber, which a player skips.
 */
function wav(seconds: number, opts: { words?: string; rate?: number } = {}): Buffer {
  const rate = opts.rate ?? 8000;
  const data = Buffer.alloc(Math.round(seconds * rate), 0x80);
  const chunks: Buffer[] = [];
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0, 'latin1');
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8); // PCM
  fmt.writeUInt16LE(1, 10); // mono
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE(rate, 16); // bytes a second: one byte a sample
  fmt.writeUInt16LE(1, 20);
  fmt.writeUInt16LE(8, 22);
  chunks.push(fmt);
  if (opts.words !== undefined) {
    let said = Buffer.from(`${FAKE_SPEECH_MARK}${opts.words}\u0000`, 'utf8');
    if (said.length % 2 === 1) said = Buffer.concat([said, Buffer.alloc(1)]);
    const head = Buffer.alloc(8);
    head.write('note', 0, 'latin1');
    head.writeUInt32LE(said.length, 4);
    chunks.push(head, said);
  }
  const dataHead = Buffer.alloc(8);
  dataHead.write('data', 0, 'latin1');
  dataHead.writeUInt32LE(data.length, 4);
  chunks.push(dataHead, data);
  const body = Buffer.concat(chunks);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'latin1');
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write('WAVE', 8, 'latin1');
  return Buffer.concat([riff, body]);
}

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
let home = '';
let failing: http.Server;
let failingUrl = '';

type Who = { visitor?: string; member?: string; origin?: string };
const headersOf = (who: Who): Record<string, string> => ({
  ...(who.visitor === undefined ? {} : { 'x-assistant-visitor': who.visitor }),
  ...(who.member === undefined ? {} : { authorization: `Bearer ${app.jwt.sign({ sub: who.member })}` }),
  ...(who.origin === undefined ? {} : { origin: who.origin }),
});
const chats = (site: string, method: 'GET' | 'POST', url: string, who: Who, payload?: Record<string, unknown>) =>
  app.inject({ method, url: `/v1/chats/${site}${url}`, headers: headersOf(who), ...(payload === undefined ? {} : { payload }) });
const admin = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: boss })}`, 'x-org-id': HOME_ORG }, ...(payload === undefined ? {} : { payload }),
});
const voicePrefs = async (prefs: AssistantVoicePrefs, website?: string): Promise<void> => {
  const r = await admin('PUT', `${BASE}/voice-notes${website === undefined ? '' : `?website=${website}`}`, prefs as unknown as Record<string, unknown>);
  expect(r.statusCode, r.body).toBe(200);
};
const DEFAULTS: AssistantVoicePrefs = { maxMB: 5, maxMinutes: 10, forVisitors: false, forMembers: true };

async function cap(usd: number): Promise<void> {
  const r = await admin('PUT', `${BASE}/outputs`, {
    aiAnswers: false, longAs: 'ask', longPages: 20, capUsd: usd,
    letterhead: { company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true, footer: '', signOff: '', confidential: '' },
  });
  expect(r.statusCode, r.body).toBe(200);
}

/** A voice note started, uploaded and heard (or failed); `seconds` is the length the browser declares. */
async function sendNote(site: string, who: Who, name: string, bytes: Buffer, seconds?: number): Promise<{ chat: string; file: AssistantChatFile }> {
  const r = await chats(site, 'POST', '/files', who, { chatId: null, path: '/voice', name, type: 'audio/wav', size: bytes.length, ...(seconds === undefined ? {} : { seconds }) });
  expect(r.statusCode, r.body).toBe(201);
  const started = r.json() as AssistantChatFileStarted;
  expect(started.file.kind).toBe('voice');
  const put = await fetch(started.upload.url, { method: 'PUT', body: bytes });
  expect(put.status).toBe(200);
  const done = await chats(site, 'POST', `/files/${started.file.id}/uploaded`, who);
  expect(done.statusCode, done.body).toBe(200);
  let f = done.json() as AssistantChatFile;
  for (let i = 0; i < 100 && (f.status === 'reading' || f.status === 'waiting'); i += 1) {
    await new Promise((r2) => setTimeout(r2, 100));
    f = (await chats(site, 'GET', `/files/${started.file.id}`, who)).json() as AssistantChatFile;
  }
  return { chat: started.chat.id, file: f };
}

let member = '';

beforeAll(async () => {
  process.env['TRANSCRIBE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME_ORG}, ${HOME_ORG}, 'Platform Home')`;
  boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('boss@voice.test', 'Person boss', true, now(), 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME_ORG}, ${boss}::uuid, 'designer')`;
  member = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at, persona)
    values ('member@voice.test', 'Person member', now(), 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME_ORG}, ${member}::uuid, 'designer')`;
  home = (await owner<{ id: string }[]>`select id from assistant_websites where home`)[0]?.id ?? '';
  failing = http.createServer((_req, res) => { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"down"}'); });
  await new Promise<void>((resolve) => failing.listen(0, '127.0.0.1', resolve));
  failingUrl = `http://127.0.0.1:${(failing.address() as AddressInfo).port}/v1`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  const s = await admin('GET', BASE);
  const project = (s.json() as { projects: { id: string }[] }).projects[0]?.id ?? '';
  const note = await admin('POST', `${BASE}/items`, { projectId: project, title: 'Velvetine care', text: 'Velvetine drapes best when cut on the bias for a gown.', places: ['all'] });
  expect(note.statusCode, note.body).toBe(201);
  await cap(10);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await new Promise<void>((resolve) => { if (failing === undefined) resolve(); else failing.close(() => resolve()); });
});

describe('the rules', () => {
  it('a voice note by its name, its length as a person reads it, and its citation', () => {
    for (const n of ['a.mp3', 'B.WAV', 'c.m4a', 'd.ogg', 'e.webm']) expect(chatFileKind(n), n).toBe('voice');
    expect(chatFileKind('f.pdf')).toBe('pdf');
    expect(chatFileKind('g.mp4')).toBeNull();
    expect(voiceTypeOf('note.m4a')).toBe('audio/mp4');
    expect(voiceTypeOf('note.txt')).toBeNull();
    expect([voiceLength(0), voiceLength(42), voiceLength(65.4), voiceLength(3723)]).toEqual(['0:00', '0:42', '1:05', '1:02:03']);
    expect(voiceTitle('notes.m4a', 42)).toBe('Voice note, 0:42 · notes.m4a');
    expect(voiceTitle('notes.m4a', null)).toBe('Voice note · notes.m4a');
    expect([tooLong(null, 1), tooLong(60, 1), tooLong(61, 1)]).toEqual([false, false, true]);
  });

  it("a WAV header's length, and null for anything that is not a WAV it can read", () => {
    expect(wavSeconds(wav(1.5))).toBeCloseTo(1.5, 5);
    expect(wavSeconds(wav(2, { words: 'odd length words', rate: 100 }))).toBeCloseTo(2, 5);
    expect(wavSeconds(Buffer.from('ID3 not a wave at all'))).toBeNull();
    expect(wavSeconds(Buffer.from('RIFF'))).toBeNull();
  });

  it('a voice note is cited by its length and name, with no page; a PDF keeps its pages', () => {
    const items = fileItems([
      { fileId: 'a', name: 'notes.wav', page: 1, position: 0, text: 'Ochre silk for the second scene.', kind: 'voice', seconds: 42 },
      { fileId: 'b', name: 'book.pdf', page: 3, position: 0, text: 'Ochre silk is dyed twice.', kind: 'pdf', seconds: null },
    ]);
    expect(items.map((i) => [i.title, i.pages])).toEqual([['Voice note, 0:42 · notes.wav', null], ['book.pdf', [3]]]);
  });
});

describe('voice notes in this app\'s corner', () => {
  it('a member sends a short WAV: heard, timed by its header, its words given back, and cited as a voice note', async () => {
    const words = 'marigold brocade needs four metres for the wedding scene';
    const { chat, file } = await sendNote('home', { member }, 'fitting-note.wav', wav(1, { words }), 1);
    expect(file.status, file.reason ?? '').toBe('ready');
    expect(file.seconds).toBe(1);
    const text = await chats('home', 'GET', `/files/${file.id}/text`, { member });
    expect(text.statusCode).toBe(200);
    expect(text.body.trim()).toBe(words);
    expect(text.body).not.toContain('[Page');
    const asked = await app.inject({
      method: 'POST', url: '/v1/assistant/chat', headers: headersOf({ member }), payload: { question: 'How much marigold brocade for the wedding?', chatId: chat, path: '/voice' },
    });
    expect(asked.statusCode, asked.body).toBe(200);
    const reply = asked.json() as AssistantReply;
    expect(reply.kind).toBe('answer');
    const source = reply.sources.find((s) => s.title === 'Voice note, 0:01 · fitting-note.wav');
    expect(source, JSON.stringify(reply.sources)).toBeDefined();
    expect(source?.page).toBeUndefined();
    // Heard once: one call on the home website's month, at the fake's price of nothing.
    const [month] = await owner<{ calls: number }[]>`select ai_calls as calls from assistant_outputs where website_id = ${home}::uuid`;
    expect(month?.calls).toBe(1);
  });

  it('the chat says whether this person may send one, and an anonymous visitor is refused until the website allows it', async () => {
    const visitorState = (await chats('home', 'GET', '?path=%2Fvoice', { visitor: VISITOR })).json() as AssistantChatsState & AssistantChatsVoiceState;
    expect(visitorState.voiceNotes).toEqual({ on: false, maxMB: 5, maxMinutes: 10 });
    const memberState = (await chats('home', 'GET', '?path=%2Fvoice', { member })).json() as AssistantChatsState & AssistantChatsVoiceState;
    expect(memberState.voiceNotes.on).toBe(true);
    const bytes = wav(1, { words: 'saffron dupatta' });
    const refused = await chats('home', 'POST', '/files', { visitor: VISITOR }, { chatId: null, path: '/voice', name: 'v.wav', type: 'audio/wav', size: bytes.length });
    expect(refused.statusCode).toBe(403);
    expect((refused.json() as { error: string }).error).toBe(VOICE_OFF);
    await voicePrefs({ ...DEFAULTS, forVisitors: true });
    const { file } = await sendNote('home', { visitor: VISITOR }, 'v.wav', bytes);
    expect(file.status, file.reason ?? '').toBe('ready');
    await voicePrefs(DEFAULTS);
  });

  it('too big and too long are refused before the upload; a header longer than the limit fails after it, in one line', async () => {
    await voicePrefs({ ...DEFAULTS, maxMB: 1, maxMinutes: 1 });
    const big = await chats('home', 'POST', '/files', { member }, { chatId: null, path: '/voice', name: 'big.mp3', type: 'audio/mpeg', size: 1024 * 1024 + 1 });
    expect(big.statusCode).toBe(413);
    expect((big.json() as { error: string }).error).toBe(voiceTooBig(1));
    const long = await chats('home', 'POST', '/files', { member }, { chatId: null, path: '/voice', name: 'long.mp3', type: 'audio/mpeg', size: 1000, seconds: 61 });
    expect(long.statusCode).toBe(413);
    expect((long.json() as { error: string }).error).toBe(voiceTooLong(1));
    // The browser said nothing of its length; its own header says 61 seconds at 100 bytes a second.
    const { file } = await sendNote('home', { member }, 'header.wav', wav(61, { words: 'longer than allowed', rate: 100 }));
    expect(file.status).toBe('failed');
    expect(file.reason).toBe(voiceTooLong(1));
    await voicePrefs(DEFAULTS);
  });

  it('a note with no words in it says so', async () => {
    const { file } = await sendNote('home', { member }, 'silence.wav', wav(0.5));
    expect(file.status).toBe('failed');
    expect(file.reason).toBe(VOICE_NO_WORDS);
  });

  it("the month's cap refuses a note before anything is spent", async () => {
    await cap(0);
    const bytes = wav(1, { words: 'over the cap' });
    const r = await chats('home', 'POST', '/files', { member }, { chatId: null, path: '/voice', name: 'cap.wav', type: 'audio/wav', size: bytes.length });
    expect(r.statusCode).toBe(429);
    expect((r.json() as { error: string }).error).toBe(VOICE_CAP);
    await cap(10);
  });

  it('a transcriber that is not set up, or that fails, leaves one plain line', async () => {
    const saved = { ...process.env };
    try {
      process.env['TRANSCRIBE_PROVIDER'] = '';
      process.env['TRANSCRIBE_BASE_URL'] = 'not an address';
      const unset = await sendNote('home', { member }, 'unset.wav', wav(1, { words: 'never heard' }));
      expect(unset.file.status).toBe('failed');
      expect(unset.file.reason).toBe(VOICE_FAILED);
      process.env['TRANSCRIBE_BASE_URL'] = failingUrl;
      process.env['TRANSCRIBE_MODEL'] = 'whisper-test';
      process.env['TRANSCRIBE_API_KEY'] = 'local-test-value';
      const down = await sendNote('home', { member }, 'down.wav', wav(1, { words: 'never heard either' }));
      expect(down.file.status).toBe('failed');
      expect(down.file.reason).toBe(VOICE_FAILED);
    } finally {
      for (const k of ['TRANSCRIBE_PROVIDER', 'TRANSCRIBE_BASE_URL', 'TRANSCRIBE_MODEL', 'TRANSCRIBE_API_KEY']) {
        if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
      }
      process.env['TRANSCRIBE_PROVIDER'] = 'fake';
    }
  });
});

describe('voice notes on another website', () => {
  it("a visitor's note is one of the website's questions for the day", async () => {
    const made = await admin('POST', `${BASE}/websites`, { name: 'Voice shop', address: SHOP, origins: [SHOP] });
    expect(made.statusCode, made.body).toBe(201);
    const site = (made.json() as AssistantWebsiteKeyed).website;
    expect((await admin('POST', `${BASE}/websites/${site.id}/publish`)).statusCode).toBe(201);
    const who: Who = { visitor: VISITOR, origin: SHOP };
    // Off for visitors on a new website, as on every website.
    const off = (await chats(site.publicId, 'GET', '?path=%2F', who)).json() as AssistantChatsState & AssistantChatsVoiceState;
    expect(off.voiceNotes.on).toBe(false);
    await voicePrefs({ ...DEFAULTS, forVisitors: true }, site.id);
    const edit = await admin('PUT', `${BASE}/websites/${site.id}`, { name: 'Voice shop', address: SHOP, origins: [SHOP], status: 'active', dailyLimit: 1 });
    expect(edit.statusCode, edit.body).toBe(200);
    const first = await sendNote(site.publicId, who, 'first.wav', wav(1, { words: 'linen sizes for the shop' }));
    expect(first.file.status, first.file.reason ?? '').toBe('ready');
    const second = await sendNote(site.publicId, who, 'second.wav', wav(1, { words: 'another question today' }));
    expect(second.file.status).toBe('failed');
    expect(second.file.reason).toBe(VOICE_DAY);
    const [used] = await owner<{ n: number }[]>`select usage_count as n from assistant_websites where id = ${site.id}::uuid`;
    expect(used?.n).toBe(1);
  });
});

describe('the admin', () => {
  it("the voice-note card reads his defaults, and refuses a value out of range in a sentence", async () => {
    const r = await admin('GET', `${BASE}/voice-notes`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual(DEFAULTS);
    const big = await admin('PUT', `${BASE}/voice-notes`, { ...DEFAULTS, maxMB: 26 });
    expect(big.statusCode).toBe(400);
    expect((big.json() as { error: string }).error).toBe('The largest voice note is a whole number of MB from 1 to 25.');
    const odd = await admin('PUT', `${BASE}/voice-notes`, { ...DEFAULTS, colour: 'red' });
    expect(odd.statusCode).toBe(400);
    const audit = await owner<{ action: string }[]>`select action from admin_audit where action = 'assistant.voice_notes_save'`;
    expect(audit.length).toBeGreaterThan(0);
  });

  it("her voice per website: this app's own starts natural, a choice is kept, nonsense is refused, and leaving it out keeps it", async () => {
    const got = await admin('GET', `${BASE}/human`);
    expect(got.statusCode, got.body).toBe(200);
    const { updatedAt: _at, ...her } = got.json() as Record<string, unknown>;
    expect(her['voiceSource']).toBe('natural');
    const browser = await admin('PUT', `${BASE}/human`, { ...her, voiceSource: 'browser' });
    expect(browser.statusCode, browser.body).toBe(200);
    expect((browser.json() as Record<string, unknown>)['voiceSource']).toBe('browser');
    const bad = await admin('PUT', `${BASE}/human`, { ...her, voiceSource: 'robot' });
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { error: string }).error).toBe('Her voice is the browser\'s own or the natural voice.');
    const { voiceSource: _v, ...without } = her;
    const kept = await admin('PUT', `${BASE}/human`, { ...without, name: 'Meera' });
    expect(kept.statusCode, kept.body).toBe(200);
    expect((kept.json() as Record<string, unknown>)['voiceSource']).toBe('browser');
    const pub = await app.inject({ method: 'GET', url: '/v1/human-assistant' });
    expect((pub.json() as Record<string, unknown>)['voiceSource']).toBe('browser');
  });
});
