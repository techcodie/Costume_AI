/**
 * WHICH VOICE READS ANSWERS ALOUD, AND WHY — for the admin (/admin ▸ Settings ▸ Feature flags, routes/voice-admin.ts).
 *
 * The client's point of 22 December: a natural voice "by default, without fail". When the server's voice (OpenAI's,
 * or ElevenLabs' under SPEECH_PROVIDER=elevenlabs) cannot be used, every page reads with the browser's own voice and says so in one line (apps/web/lib/voice.ts fallbackLine);
 * the admin must see the plain reason, never a silent failure. A studio is told a fixed sentence (routes/speech.ts),
 * because the service's own words are about the PLATFORM's account; the admin is the platform, so is told them.
 *
 * What the voice last did is kept IN THIS PROCESS, as the per-studio limit is (speech/rate.ts): it resets when the
 * server restarts and is not shared between processes. The live site runs one. It is a reading of the last request,
 * not a history, and the admin page says when it was.
 */
import type { SpeakOutcome, SpeechConfig, SpeechProblem } from './provider.js';

export interface SpeechTry {
  at: string;
  status: number | null;
  code: string | null;
  problem: SpeechProblem | 'key' | 'voice';
  /** For the admin, in plain words: what happened and what to do. */
  message: string;
}

interface Health { lastSpokenAt: string | null; lastProblem: SpeechTry | null }

let health: Health = { lastSpokenAt: null, lastProblem: null };

/** Forgets what the voice last did. Tests only. */
export function resetSpeechHealth(): void {
  health = { lastSpokenAt: null, lastProblem: null };
}

export function speechHealth(): Health {
  return { ...health };
}

/** The admin's sentence for a failure, naming the service. The service's own words follow, masked, for anything else. */
export function plainProblem(service: string, outcome: Exclude<SpeakOutcome, { kind: 'spoken' }>): SpeechTry {
  const at = new Date().toISOString();
  if (outcome.kind === 'unavailable') {
    return outcome.refused === 'key'
      ? { at, status: outcome.status, code: null, problem: 'key', message: `${service} refused the key: check ${outcome.setting} on the server. ${outcome.reason}` }
      : { at, status: outcome.status, code: null, problem: 'voice', message: `${service} could not use the voice ${outcome.setting} names: check ${outcome.setting} on the server. ${outcome.reason}` };
  }
  switch (outcome.problem) {
    case 'credit':
      return {
        at, status: outcome.status, code: outcome.code, problem: 'credit',
        message: `${service} has no credit left on the platform's account (HTTP ${outcome.status ?? 429}${outcome.code === null ? '' : `, ${outcome.code}`}): add credit in ${service}'s billing settings. Until then answers are read in the browser's own voice.`,
      };
    case 'limit':
      return {
        at, status: outcome.status, code: outcome.code, problem: 'limit',
        message: `${service} refused for its rate limit (HTTP 429)${outcome.retryAfterSeconds === null ? '' : `; it said to try again in ${outcome.retryAfterSeconds} seconds`}. Answers are read in the browser's own voice until it allows more.`,
      };
    case 'other':
      return { at, status: outcome.status, code: outcome.code, problem: 'other', message: `${service} could not read the answer. ${outcome.reason}` };
  }
}

/** Notes what a request to the voice came to. */
export function noteSpeech(service: string, outcome: SpeakOutcome): void {
  if (outcome.kind === 'spoken') {
    health = { lastSpokenAt: new Date().toISOString(), lastProblem: null };
    return;
  }
  health = { ...health, lastProblem: plainProblem(service, outcome) };
}

export type VoiceInUse = 'server' | 'browser';

export interface VoiceStatus {
  /** The admin's switch, feature.aiVoice. */
  switchOn: boolean;
  provider: SpeechConfig['provider'];
  service: string;
  model: string;
  voice: string;
  /** Whether signed-in members hear the server's voice now, or the browser's. */
  inUse: VoiceInUse;
  /** One line: the voice in use, by name. */
  label: string;
  /** Why, in plain words. */
  why: string;
  lastSpokenAt: string | null;
  lastProblem: SpeechTry | null;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The admin's reading: which voice members hear, and why. */
export function voiceStatus(config: SpeechConfig, switchOn: boolean): VoiceStatus {
  const { lastSpokenAt, lastProblem } = health;
  const named = config.provider === 'openai' ? `OpenAI natural voice (${config.model}, voice ${config.voice})`
    : config.provider === 'elevenlabs' ? `ElevenLabs natural voice (${config.model}, voice ${config.voice})`
      : 'The fake voice (tests only)';
  const base = { switchOn, provider: config.provider, service: config.service, model: config.model, voice: config.voice, lastSpokenAt, lastProblem };
  if (config.unavailable !== null) {
    return { ...base, inUse: 'browser', label: 'Browser voice', why: `The natural voice is not set up on the server: ${config.unavailable}` };
  }
  if (!switchOn) {
    return { ...base, inUse: 'browser', label: 'Browser voice', why: `The natural-voice switch is off, so every page reads with the browser's own voice. ${capital(named)} is set up and is used once the switch is on.` };
  }
  // The last request failed, and nothing has spoken since: members are hearing the browser's voice instead.
  if (lastProblem !== null && (lastSpokenAt === null || lastSpokenAt < lastProblem.at)) {
    return { ...base, inUse: 'browser', label: 'Browser voice, for now', why: lastProblem.message };
  }
  return {
    ...base, inUse: 'server', label: capital(named),
    why: lastSpokenAt === null
      ? 'On and set up. Nothing has been read through it since the server started: press Test voice to hear it.'
      : 'On, and the last answer read aloud used it. Signed-in members hear it; a visitor who is not signed in hears the browser\'s own voice.',
  };
}
