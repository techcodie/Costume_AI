/**
 * THE NATURAL VOICE — sir's point of 20 December: "The voice should sound natural and human-like."
 *
 *   POST /v1/speech {text} → audio/mpeg, the text read aloud in OpenAI's voice, or ElevenLabs' under
 *        SPEECH_PROVIDER=elevenlabs (speech/provider.ts)
 *
 * The web app asks for it, a piece of an answer at a time, wherever an answer is read aloud: the chat corner's Talk,
 * the floating helper and the Ask page (apps/web/lib/speaker.ts). On any refusal the browser's own voice reads instead,
 * and the page says so in one line.
 *
 * Who may: a signed-in member of the studio — `orgRoute` refuses anybody else, and a guest is not on the guest
 * allowlist. When: while the platform team has `feature.aiVoice` on (0240; off to start), which app.ts's requireFeature
 * answers 503 for, before this runs. How often: SPEECH_PER_MINUTE requests a minute per studio (speech/rate.ts), and
 * within the month's AI budget (ai-budget.ts), whose spend this adds to as `speech`.
 *
 * Every answer the service gives is recorded in the spend ledger the moment it arrives, on its own connection, like
 * every other paid call — including one whose audio is then refused because it did not read the text as written
 * (speech/provider.ts `faithful`): the money left either way. ElevenLabs is a speech engine that reads the text as
 * written and gives no transcript, so its audio is not checked (`readsAsWritten`). Nothing is kept: not the text, not
 * the audio.
 *
 * NEVER A SILENT FAILURE (22 December): whatever OpenAI answered is noted for the admin (speech/status.ts): a studio
 * is told the fixed sentences below, the admin the plain reason. No credit left on the account is a setting of the
 * platform's, like a missing key: 503 "not set up". A rate limit at the service is answered 429, so the page says the
 * natural voice "has reached its limit for now". Either way the browser's own voice reads, and the page says so.
 *
 *   GET  /v1/speech/voice → { on, provider, service, pieceChars }
 *        Which voice a signed-in member's pages say reads aloud ("Voice by OpenAI…", "Voice by ElevenLabs…"), and how
 *        long a piece to send.
 *        Not behind the switch: it reports the switch.
 *   POST /v1/speech/hear {audio, type, lang?} → { text }
 *        A short clip of the person speaking, turned into words, for a browser that cannot listen itself (Firefox,
 *        some Safari): the chat corner's voice mode records a few seconds and sends them here. Behind the
 *        transcription switch; signed-in members only; CLIP_MAX_BYTES at most; HEAR_PER_MINUTE a minute per studio.
 *        Nothing is kept: not the sound, not the words.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { aiBudgetUsed, budgetFor } from '../ai-budget.js';
import { faithful, readSpeechConfig, SpeechUnavailable, SPEECH_MAX_CHARS, speechProviderFor } from '../speech/provider.js';
import { OrgRate } from '../speech/rate.js';
import { noteSpeech } from '../speech/status.js';
import { CLIP_MAX_BYTES, CLIP_TYPES, transcribeClip } from '../transcription/clip.js';
import { readTranscribeConfig } from '../transcription/config.js';

/** Requests a minute, per studio: one long answer is about five; a studio of several people reading at once, a few. */
export const SPEECH_PER_MINUTE = 30;

export const SPEECH_TOO_LONG = `Send 1 to ${SPEECH_MAX_CHARS.toLocaleString('en-GB')} characters to be read aloud.`;
export const SPEECH_NOT_SET_UP = 'The natural voice is not set up on this server yet.';
export const SPEECH_FAILED = 'The natural voice could not read this just now.';
export const SPEECH_UNFAITHFUL = 'The natural voice did not read this word for word, so it was not used.';
export const SPEECH_LIMITED = 'The natural voice has reached its limit for now.';

/** Clips a minute, per studio: a person speaks one every few seconds at most. */
export const HEAR_PER_MINUTE = 30;
export const HEAR_BAD_CLIP = `Send a short recording: ${(CLIP_MAX_BYTES / 1_000_000).toLocaleString('en-GB')} MB at most, as WebM, Ogg, MP4, MPEG or WAV audio.`;
export const HEAR_NOT_SET_UP = 'Listening through the server is not set up yet.';
export const HEAR_FAILED = 'What you said could not be turned into words just now.';
export function hearTooOften(seconds: number): string {
  return `You have spoken a lot this minute. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`;
}

export function speechTooOften(seconds: number): string {
  return `The natural voice has been asked for a lot this minute. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`;
}

type Log = { warn: (details: Record<string, unknown>, message: string) => void };
/** The platform's reason (its variables, the service's words about its account): logged, never shown to a studio. */
const logNoSpeech = (log: Log, status: number | null, reason: string): void => {
  log.warn({ speechStatus: status, speechReason: reason }, 'the speech service returned no audio');
};

export function registerSpeech(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  const rate = new OrgRate(SPEECH_PER_MINUTE);
  const hearRate = new OrgRate(HEAR_PER_MINUTE);

  app.get('/v1/speech/voice', orgRoute(async ({ tx }) => {
    const [row] = await tx<{ on: boolean }[]>`select app.feature_on('aiVoice') as on`;
    const config = readSpeechConfig();
    return {
      on: row?.on === true,
      provider: config.provider,
      service: config.service,
      // The browser sends a first piece no longer than this, so the voice starts after one request to the service.
      pieceChars: config.maxInputChars,
    };
  }));

  app.post('/v1/speech/hear', { bodyLimit: Math.ceil(CLIP_MAX_BYTES * 1.4) + 4096 }, orgRoute(async ({ membership, request, reply, recordUsage }) => {
    const body = (typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'audio' && k !== 'type' && k !== 'lang');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const type = typeof body['type'] === 'string' ? body['type'].split(';')[0]?.trim().toLowerCase() ?? '' : '';
    const lang = body['lang'] === 'hi' || body['lang'] === 'en' ? body['lang'] : null;
    const audio = typeof body['audio'] === 'string' && /^[A-Za-z0-9+/]+=*$/.test(body['audio']) ? Buffer.from(body['audio'], 'base64') : null;
    if (audio === null || audio.length < 16 || audio.length > CLIP_MAX_BYTES || !(CLIP_TYPES as readonly string[]).includes(type)) {
      return reply.code(400).send({ error: 'hear_clip', message: HEAR_BAD_CLIP });
    }
    const allowed = hearRate.take(membership.orgId, Date.now());
    if (!allowed.ok) {
      return reply.code(429).header('retry-after', String(allowed.retryAfterSeconds))
        .send({ error: 'hear_rate_limited', message: hearTooOften(allowed.retryAfterSeconds), retryAfterSeconds: allowed.retryAfterSeconds });
    }
    const config = readTranscribeConfig(process.env);
    if (config.unavailable !== null) {
      request.log.warn({ hearReason: config.unavailable }, 'listening through the server is not set up');
      return reply.code(503).send({ error: 'hear_unavailable', message: HEAR_NOT_SET_UP });
    }
    const heard = await transcribeClip(config, new Uint8Array(audio), type, lang);
    if (heard.kind === 'failed') {
      request.log.warn({ hearStatus: heard.status, hearReason: heard.reason }, 'the speech service could not hear the clip');
      return heard.status === 429
        ? reply.code(429).send({ error: 'hear_rate_limited', message: hearTooOften(60), retryAfterSeconds: 60 })
        : reply.code(502).send({ error: 'hear_failed', message: HEAR_FAILED });
    }
    // Listening is voice too: its money is the voice's, with no row of its own to compare against (spend/usage.ts).
    await recordUsage({ kind: 'speech', inputTokens: null, outputTokens: null, costUsd: heard.costUsd });
    return { text: heard.text };
  }));

  app.post('/v1/speech', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const body = (typeof request.body === 'object' && request.body !== null && !Array.isArray(request.body) ? request.body : {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'text');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const text = typeof body['text'] === 'string' ? body['text'].trim() : '';
    if (text === '' || text.length > SPEECH_MAX_CHARS) return reply.code(400).send({ error: 'speech_text', message: SPEECH_TOO_LONG });

    const allowed = rate.take(membership.orgId, Date.now());
    if (!allowed.ok) {
      return reply.code(429).header('retry-after', String(allowed.retryAfterSeconds))
        .send({ error: 'speech_rate_limited', message: speechTooOften(allowed.retryAfterSeconds), retryAfterSeconds: allowed.retryAfterSeconds });
    }
    const budget = await budgetFor(tx);
    if (budget.used) return reply.code(429).send({ error: 'ai_budget_used', message: aiBudgetUsed(budget), renewsOn: budget.renewsOn });

    let provider;
    try {
      provider = speechProviderFor();
    } catch (error) {
      if (!(error instanceof SpeechUnavailable)) throw error;
      logNoSpeech(request.log, null, error.message);
      return reply.code(503).send({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    }

    const outcome = await provider.speak(text);
    noteSpeech(provider.service, outcome);
    if (outcome.kind === 'unavailable') {
      logNoSpeech(request.log, null, outcome.reason);
      return reply.code(503).send({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    }
    if (outcome.kind === 'failed') {
      logNoSpeech(request.log, outcome.status, outcome.reason);
      // The service's limit, not ours: the page says the natural voice has reached its limit, and the browser reads.
      if (outcome.problem === 'limit') {
        const wait = outcome.retryAfterSeconds ?? 60;
        return reply.code(429).header('retry-after', String(wait)).send({ error: 'speech_limited', message: SPEECH_LIMITED, retryAfterSeconds: wait });
      }
      // No credit left: a setting of the platform's account, like a missing key. The admin page says which.
      if (outcome.problem === 'credit') return reply.code(503).send({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
      return reply.code(502).send({ error: 'speech_failed', message: SPEECH_FAILED });
    }
    const { spoken } = outcome;
    // The money left when the audio arrived: recorded now, on its own connection, before anything can refuse it.
    // Tokens where the service reports them; a service billed by characters (ElevenLabs) has none to record.
    await recordUsage({ kind: 'speech', inputTokens: spoken.usage?.inputTokens ?? null, outputTokens: spoken.usage?.outputTokens ?? null, costUsd: spoken.costUsd });

    // A model that speaks may answer instead of reading: checked. A speech engine reads the text as written: not.
    if (!spoken.readsAsWritten) {
      const check = faithful(text, spoken.transcript);
      if (!check.ok) {
        request.log.warn({ speechSaid: check.said, speechAdded: check.added, speechBefore: check.before, speechAfter: check.after }, 'the speech service did not read the text as written');
        return reply.code(502).send({ error: 'speech_unfaithful', message: SPEECH_UNFAITHFUL });
      }
    }
    return reply.code(200)
      .header('content-type', spoken.contentType)
      .header('cache-control', 'no-store')
      .header('x-speech-model', spoken.model)
      .send(Buffer.from(spoken.audio));
  }));
}
