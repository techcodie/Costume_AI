/**
 * THE NATURAL VOICE — sir's point of 20 December: "The voice should sound natural and human-like."
 *
 *   POST /v1/speech {text} → audio/mpeg, the text read aloud in OpenAI's voice (speech/provider.ts)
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
 * (speech/provider.ts `faithful`): the money left either way. Nothing is kept: not the text, not the audio.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { aiBudgetUsed, budgetFor } from '../ai-budget.js';
import { faithful, SpeechUnavailable, SPEECH_MAX_CHARS, speechProviderFor } from '../speech/provider.js';
import { OrgRate } from '../speech/rate.js';

/** Requests a minute, per studio: one long answer is about five; a studio of several people reading at once, a few. */
export const SPEECH_PER_MINUTE = 30;

export const SPEECH_TOO_LONG = `Send 1 to ${SPEECH_MAX_CHARS.toLocaleString('en-GB')} characters to be read aloud.`;
export const SPEECH_NOT_SET_UP = 'The natural voice is not set up on this server yet.';
export const SPEECH_FAILED = 'The natural voice could not read this just now.';
export const SPEECH_UNFAITHFUL = 'The natural voice did not read this word for word, so it was not used.';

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
    if (outcome.kind === 'unavailable') {
      logNoSpeech(request.log, null, outcome.reason);
      return reply.code(503).send({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    }
    if (outcome.kind === 'failed') {
      logNoSpeech(request.log, outcome.status, outcome.reason);
      return reply.code(502).send({ error: 'speech_failed', message: SPEECH_FAILED });
    }
    const { spoken } = outcome;
    // The money left when the audio arrived: recorded now, on its own connection, before anything can refuse it.
    await recordUsage({ kind: 'speech', inputTokens: spoken.usage.inputTokens, outputTokens: spoken.usage.outputTokens, costUsd: spoken.costUsd });

    const check = faithful(text, spoken.transcript);
    if (!check.ok) {
      request.log.warn({ speechSaid: check.said, speechAdded: check.added, speechBefore: check.before, speechAfter: check.after }, 'the speech service did not read the text as written');
      return reply.code(502).send({ error: 'speech_unfaithful', message: SPEECH_UNFAITHFUL });
    }
    return reply.code(200)
      .header('content-type', spoken.contentType)
      .header('cache-control', 'no-store')
      .header('x-speech-model', spoken.model)
      .send(Buffer.from(spoken.audio));
  }));
}
