/**
 * WHICH AI SERVICES AND MODELS THIS SERVER RUNS ON — as `GET /v1/settings`
 * reports them (names only: never a key, an account or a full address).
 *
 * One function turns them into lines, so the two settings screens that show
 * them (SettingsPanel and the Privacy card) say the same thing in the same
 * words. Every model named is the server's own id, as configured; nothing here
 * assumes which model a provider runs.
 */

export interface LlmSettings {
  provider: string;
  fake: boolean;
  shipsAs: string;
  /** LLM_MODEL under compat; `fake` for the fake; null on Anthropic, where each answer names its own model. */
  model?: string | null;
  /** The service the script breakdown goes to, when it is not the one above. */
  breakdown?: { provider: string; model: string | null } | null;
  compat?: { host: string | null; model: string | null; visionModel: string | null; priced: boolean; missing: string[] } | null;
}

export interface AiServiceSettings {
  llm: LlmSettings;
  images?: { provider: string | null; model: string | null; problem: string | null };
  transcription?: { provider: string; model: string; ready: boolean; problem: string | null };
}

export interface AiServiceLine {
  key: 'text-model' | 'breakdown' | 'vision' | 'text-price' | 'images' | 'transcription';
  label: string;
  value: string;
  note: string | null;
}

const IMAGE_SERVICES: Record<string, string> = { openai: 'OpenAI', cloudflare: 'Cloudflare Workers AI', fake: 'the FAKE image provider' };

export function aiServiceLines(s: AiServiceSettings): AiServiceLine[] {
  const out: AiServiceLine[] = [];
  const c = s.llm.compat ?? null;
  if (s.llm.provider === 'compat' && c !== null) {
    out.push({
      key: 'text-model',
      label: 'Text model',
      value: c.model ?? 'not set',
      note: c.missing.length > 0
        ? `Not set up: ${c.missing.join(', ')} ${c.missing.length === 1 ? 'is' : 'are'} not set on the server.`
        : `An OpenAI-compatible service at ${c.host ?? 'an address that is not valid'}.`,
    });
    out.push({
      key: 'vision',
      label: 'Reads pictures',
      value: c.visionModel ?? 'no',
      note: c.visionModel === null
        ? 'No model that reads pictures is set (LLM_VISION_MODEL), so Video Analysis cannot read frames; tag them by hand.'
        : 'Used for Video Analysis frames.',
    });
    out.push({
      key: 'text-price',
      label: 'Text price',
      value: c.priced ? 'declared' : 'not declared',
      note: c.priced ? null : 'With no price set on the server (LLM_PRICE_INPUT_PER_MTOK and LLM_PRICE_OUTPUT_PER_MTOK), every answer’s cost reads “cost unknown”, never 0.',
    });
  } else if (s.llm.provider === 'anthropic') {
    out.push({ key: 'text-model', label: 'Text model', value: 'Anthropic', note: 'Each answer names the model that wrote it.' });
  }
  const b = s.llm.breakdown ?? null;
  if (b !== null) {
    out.push({
      key: 'breakdown',
      label: 'Script breakdown',
      value: `${b.provider === 'openai' ? 'OpenAI' : b.provider} · ${b.model ?? 'model not recognised'}`,
      note: 'Used for heading hints, moods, costume briefs, looks and garment choices, so those parts of a script go to this service.',
    });
  }
  if (s.images !== undefined) {
    out.push({
      key: 'images',
      label: 'Pictures',
      value: s.images.provider === null ? 'not set up' : `${IMAGE_SERVICES[s.images.provider] ?? s.images.provider}${s.images.model === null ? '' : ` · ${s.images.model}`}`,
      note: s.images.problem ?? (s.images.provider === 'cloudflare' ? 'Draws from words only: edits and pictures drawn from a reference are refused, and nothing is spent.' : null),
    });
  }
  if (s.transcription !== undefined) {
    const t = s.transcription;
    const who = t.provider === 'openai' ? 'OpenAI' : t.provider === 'compat' ? 'an OpenAI-compatible service' : 'the FAKE transcriber';
    out.push({ key: 'transcription', label: 'Speech-to-text', value: `${t.model} (${who})`, note: t.ready ? null : t.problem });
  }
  return out;
}
