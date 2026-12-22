/**
 * THE VOICE, AS THE ADMIN SEES IT — /admin ▸ Settings ▸ Feature flags, beside the natural-voice switch (the client's
 * point of 22 December: a human voice "by default, without fail", and never a silent failure).
 *
 *   GET  /v1/admin/cms/voice       → VoiceStatus (speech/status.ts): the voice members hear now — Groq's, OpenAI's or
 *                                    the browser's — and why, in plain words, with what the last request came to
 *   POST /v1/admin/cms/voice/test  {text?} → { ok: true, audio (base64), contentType, label, ms }
 *                                         | { ok: false, message }
 *        One sentence read by the voice the server is set up with, so the admin hears it before turning the switch
 *        on, and sees the plain reason when it cannot (a key, terms not accepted, a rate limit). Asked whatever the
 *        switch says, and noted like any other request (speech/status.ts). Its spend is recorded against the admin's
 *        own studio, kind `speech`, as every request to the voice is.
 *
 * Both need the CMS's Settings permission (app.require_cms), as the switch itself does (routes/cms-system.ts).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { readSpeechConfig, SpeechUnavailable, speechProviderFor } from '../speech/provider.js';
import { noteSpeech, plainProblem, voiceStatus } from '../speech/status.js';
import { cms, isReply } from './cms.js';

/** What "Test voice" says when the admin sends nothing: a line of the kind the assistant reads aloud. */
export const VOICE_TEST_LINE = 'Hello, this is the voice that reads answers aloud in CostumeAI Studio. Silk is hand washed in cold water.';
export const VOICE_TEST_MAX = 300;

export function registerVoiceAdmin(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** The switch, once the CMS's Settings permission is checked; the refusal, when it is not held. */
  const switchOf = (tx: OrgTx, request: FastifyRequest, reply: DeferredReply): Promise<boolean | DeferredReply> =>
    cms(tx, request, reply, async (sp) => {
      await sp`select app.require_cms('Settings')`;
      const [row] = await sp<{ on: boolean }[]>`select app.feature_on('aiVoice') as on`;
      return row?.on === true;
    });

  app.get('/v1/admin/cms/voice', orgRoute(async ({ tx, request, reply }) => {
    const on = await switchOf(tx, request, reply);
    if (isReply(on)) return on;
    return voiceStatus(readSpeechConfig(), on);
  }));

  app.post('/v1/admin/cms/voice/test', orgRoute(async ({ tx, request, reply, recordUsage }) => {
    const body = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>;
    const asked = typeof body['text'] === 'string' ? body['text'].trim() : '';
    if (asked.length > VOICE_TEST_MAX) return reply.code(400).send({ error: `Send at most ${VOICE_TEST_MAX} characters to test the voice.` });
    const on = await switchOf(tx, request, reply);
    if (isReply(on)) return on;
    const text = asked === '' ? VOICE_TEST_LINE : asked;
    let provider;
    try {
      provider = speechProviderFor();
    } catch (error) {
      if (!(error instanceof SpeechUnavailable)) throw error;
      return { ok: false, message: `The natural voice is not set up on the server: ${error.message}` };
    }
    const started = Date.now();
    const outcome = await provider.speak(text);
    noteSpeech(provider.service, provider.model, outcome);
    if (outcome.kind !== 'spoken') return { ok: false, message: plainProblem(provider.service, provider.model, outcome).message };
    const { spoken } = outcome;
    await recordUsage({ kind: 'speech', inputTokens: spoken.usage.inputTokens, outputTokens: spoken.usage.outputTokens, costUsd: spoken.costUsd });
    return {
      ok: true,
      audio: Buffer.from(spoken.audio).toString('base64'),
      contentType: spoken.contentType,
      label: voiceStatus(readSpeechConfig(), true).label,
      ms: Date.now() - started,
    };
  }));
}
