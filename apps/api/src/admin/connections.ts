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
 * AI text is Anthropic through `@costume/llm` (D13); the development `fake`
 * provider is a test bench, not a service, so without ANTHROPIC_API_KEY the
 * answer is "not set up" whatever LLM_PROVIDER says.
 */
import type { FeatureKey } from './features.js';

export type ServiceKey = 'email' | 'payments' | 'aiText' | 'aiImages' | 'transcription' | 'stockPictures';

export interface Presence {
  email: boolean;
  payments: boolean;
  anthropic: boolean;
  openai: boolean;
  aiImages: boolean;
  transcription: boolean;
  stockPictures: boolean;
  redis: boolean;
}

const set = (env: Record<string, string | undefined>, name: string): boolean => (env[name] ?? '').trim() !== '';

export function presenceFrom(env: Record<string, string | undefined>, configured: { mail: boolean; razorpay: boolean; stock: boolean; freepik: boolean; redis: boolean }): Presence {
  return {
    email: configured.mail,
    payments: configured.razorpay,
    anthropic: set(env, 'ANTHROPIC_API_KEY'),
    openai: set(env, 'OPENAI_API_KEY'),
    aiImages: set(env, 'IMAGE_API_KEY') || set(env, 'OPENAI_API_KEY'),
    transcription: set(env, 'TRANSCRIBE_API_KEY') || set(env, 'OPENAI_API_KEY'),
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
    case 'aiText': return p.anthropic;
    case 'aiImages': return p.aiImages;
    case 'transcription': return p.transcription;
    case 'stockPictures': return p.stockPictures;
  }
}
