/**
 * WHICH SERVICES THIS INSTALLATION CAN USE — Update 5, Prompt 16a and 16f.
 *
 * Read BY NAME ONLY: whether a key or a host is set, never its value
 * (CLAUDE.md). The control room's Connections tab says, per service, "Ready",
 * "Not set up yet — the platform team sets this", or "Turned off by the
 * platform team" (a feature switch, 16e). The health checks use the same
 * answers, so a service with no credentials is "not set up" there too, and
 * opens no incident.
 *
 * AI text is Anthropic through `@costume/llm` (D13), or, with
 * LLM_PROVIDER=compat, the OpenAI-compatible service at LLM_BASE_URL (Groq,
 * Gemini, OpenRouter, xAI) — set up when LLM_BASE_URL, LLM_MODEL and
 * LLM_API_KEY all are. The development `fake` provider is a test bench, not a
 * service, so it is never "set up". AI images are Cloudflare's when
 * IMAGE_PROVIDER=cloudflare (its account and token), otherwise OpenAI's; and
 * transcription is set up when its configuration can run (transcription/config.ts),
 * ElevenLabs' Scribe among them under TRANSCRIBE_PROVIDER=elevenlabs. ElevenLabs
 * (the natural voice under SPEECH_PROVIDER=elevenlabs, and listening) is set up
 * when ELEVENLABS_API_KEY is; which voice reads, and why when it cannot, is the
 * Feature flags tab's (speech/status.ts).
 */
import { readTranscribeConfig } from '../transcription/config.js';
import type { FeatureKey } from './features.js';

export type ServiceKey = 'email' | 'payments' | 'aiText' | 'aiImages' | 'transcription' | 'stockPictures';

export interface Presence {
  email: boolean;
  payments: boolean;
  anthropic: boolean;
  openai: boolean;
  /** LLM_BASE_URL, LLM_MODEL and LLM_API_KEY all set: the OpenAI-compatible text service can be asked. */
  compat: boolean;
  /** ELEVENLABS_API_KEY set: ElevenLabs can be asked, for the natural voice or for listening. */
  elevenlabs: boolean;
  /** The text service LLM_PROVIDER chooses is set up: compat under LLM_PROVIDER=compat, Anthropic otherwise. */
  aiText: boolean;
  aiImages: boolean;
  transcription: boolean;
  stockPictures: boolean;
  redis: boolean;
}

const set = (env: Record<string, string | undefined>, name: string): boolean => (env[name] ?? '').trim() !== '';

export function presenceFrom(env: Record<string, string | undefined>, configured: { mail: boolean; razorpay: boolean; stock: boolean; freepik: boolean; redis: boolean }): Presence {
  const anthropic = set(env, 'ANTHROPIC_API_KEY');
  const compat = set(env, 'LLM_BASE_URL') && set(env, 'LLM_MODEL') && set(env, 'LLM_API_KEY');
  const llm = (env['LLM_PROVIDER'] ?? '').trim().toLowerCase();
  const images = (env['IMAGE_PROVIDER'] ?? '').trim().toLowerCase();
  // The fake transcriber is a test bench: what the REAL configuration would do is the question here. A real choice
  // (elevenlabs) is kept.
  const chosen = (env['TRANSCRIBE_PROVIDER'] ?? '').trim().toLowerCase();
  const speech = readTranscribeConfig({ ...env, TRANSCRIBE_PROVIDER: chosen === 'elevenlabs' ? 'elevenlabs' : '' });
  return {
    email: configured.mail,
    payments: configured.razorpay,
    anthropic,
    openai: set(env, 'OPENAI_API_KEY'),
    compat,
    elevenlabs: set(env, 'ELEVENLABS_API_KEY'),
    aiText: llm === 'compat' ? compat : anthropic,
    aiImages: images === 'cloudflare'
      ? set(env, 'CLOUDFLARE_ACCOUNT_ID') && set(env, 'CLOUDFLARE_AI_TOKEN')
      : set(env, 'IMAGE_API_KEY') || set(env, 'OPENAI_API_KEY'),
    transcription: speech.unavailable === null,
    stockPictures: configured.stock || configured.freepik,
    redis: configured.redis,
  };
}

export const SERVICE_NAMES: Readonly<Record<ServiceKey, string>> = {
  email: 'Email',
  payments: 'Payments',
  aiText: 'AI text',
  aiImages: 'AI images',
  transcription: 'Transcription',
  stockPictures: 'Stock pictures',
};

/** The switch that can turn each service off, where there is one. */
export const SERVICE_SWITCH: Readonly<Record<ServiceKey, FeatureKey | null>> = {
  email: 'emailSending', payments: 'payments', aiText: 'aiText', aiImages: 'aiImages', transcription: 'transcription', stockPictures: null,
};

export const STATE_WORDS = {
  ready: 'Ready',
  not_set_up: 'Not set up yet — the platform team sets this',
  off: 'Turned off by the platform team',
} as const;

export function serviceConfigured(p: Presence, key: ServiceKey): boolean {
  switch (key) {
    case 'email': return p.email;
    case 'payments': return p.payments;
    case 'aiText': return p.aiText;
    case 'aiImages': return p.aiImages;
    case 'transcription': return p.transcription;
    case 'stockPictures': return p.stockPictures;
  }
}
