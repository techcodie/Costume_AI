/**
 * FEATURE SWITCHES — Update 5, Prompt 16e.
 *
 * Seven `platform_settings` keys, all on by default (0133). The pack names
 * them `feature.ai_text` …; 0128's key shape has no underscore, so they are
 * stored as `feature.aiText` …, as `company.legalName` is.
 *
 * THE SERVER ENFORCES THEM, IN ONE PLACE. `requireFeature` is app.ts's hook,
 * and `FEATURE_ROUTES` is the table of the routes each switch covers, by
 * Fastify's route pattern: a switch that is off answers 503 with FEATURE_OFF.
 * test/feature-switches.test.ts checks every pattern here is a registered
 * route, so a renamed route cannot silently lose its switch.
 *
 * Email sending is also the outbox worker's switch: while it is off, mail
 * stays queued (mail/worker.ts) and nothing is lost.
 *
 * A SWITCH MAY SIT UNDER ANOTHER (0234). `aiBoardImages` — pictures drawn
 * from a mood board's notes — is a kind of AI picture, so it sits under
 * `aiImages`: either one off stops it, and the parent is checked first, so
 * the answer names the broader switch when both are off. It starts OFF.
 *
 * `aiVoice` (0240) — answers read aloud in the server's natural voice, OpenAI's
 * or ElevenLabs' (routes/speech.ts; the switch's name does not say which,
 * because SPEECH_PROVIDER chooses, and the voice status beside it names it)
 * — stands on its own: Talk quotes the library and writes nothing, so AI text
 * off is no reason for the voice to stop. It starts OFF: nothing has been
 * spoken through it yet (no key on the machine it was built on), and every
 * page that reads aloud falls back to the browser's own voice while it is.
 */
export const FEATURE_KEYS = ['aiText', 'aiImages', 'transcription', 'publicBoards', 'payments', 'signUps', 'emailSending', 'aiBoardImages', 'aiVoice'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_OFF = 'This is turned off for now by the CostumeAI team — your work is safe.';

/** What each switch is called on a screen. */
export const FEATURE_NAMES: Readonly<Record<FeatureKey, string>> = {
  aiText: 'AI text (research answers, the helper, scene moods)',
  aiImages: 'AI pictures',
  transcription: 'Transcription',
  publicBoards: 'Public boards (leads, community, marketplace, shop)',
  payments: 'Payments',
  signUps: 'Sign-ups',
  emailSending: 'Sending email',
  aiBoardImages: 'AI pictures from mood-board notes',
  aiVoice: 'Natural voice for answers read aloud',
};

/** A switch that sits under another: both must be on. */
export const FEATURE_PARENT: Readonly<Partial<Record<FeatureKey, FeatureKey>>> = {
  aiBoardImages: 'aiImages',
};

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === 'string' && (FEATURE_KEYS as readonly string[]).includes(value);
}

/** Method and Fastify route pattern, per switch. */
export const FEATURE_ROUTES: Readonly<Record<FeatureKey, readonly (readonly [string, string])[]>> = {
  aiText: [
    ['POST', '/v1/research/answer'],
    ['POST', '/v1/ask'],
    ['POST', '/v1/scripts/:id/analyse'],
  ],
  aiImages: [
    ['POST', '/v1/image-briefs/:id/generate'],
    ['POST', '/v1/look-studio/prompts/:id/generate'],
    ['POST', '/v1/design-requests/:id/generate'],
    ['POST', '/v1/moodboards/:id/images/:imageId/edits'],
    ['POST', '/v1/scripts/:id/images'],
    // 0234: two picture routes that no switch covered.
    ['POST', '/v1/reference-boards/:id/generations'],
    ['POST', '/v1/characters/:id/hairstyles/generate'],
  ],
  transcription: [
    ['POST', '/v1/transcripts/:id/transcribe'],
    // 22 December: a few seconds of speech, for the chat corner's voice mode in a browser that cannot listen itself.
    ['POST', '/v1/speech/hear'],
  ],
  publicBoards: [
    ['GET', '/v1/leads/board'],
    ['POST', '/v1/leads/:id/publish'],
    ['POST', '/v1/leads/board/:publicId/apply'],
    ['GET', '/v1/public-profiles'],
    ['POST', '/v1/public-profiles/:publicId/hire'],
    ['POST', '/v1/talent/:id/publish'],
    ['GET', '/v1/market/public'],
    ['GET', '/v1/market/public/:publicId'],
    ['POST', '/v1/market/public/:publicId/enquiries'],
    ['POST', '/v1/market/listings/:id/publish'],
    ['GET', '/v1/shop/public'],
    ['POST', '/v1/shop/public/:publicId/network'],
    ['POST', '/v1/library-items/:id/publish'],
    ['POST', '/v1/reports'],
    // 0177 · sir's 7 December People pages: crew requirements and the Global forum are shared across studios too.
    ['GET', '/v1/gigs'],
    ['POST', '/v1/gigs'],
    ['GET', '/v1/forum'],
    ['POST', '/v1/forum/posts'],
    ['POST', '/v1/forum/posts/:id/replies'],
  ],
  payments: [
    ['POST', '/v1/billing/checkout'],
    ['POST', '/v1/billing/checkout/verify'],
    ['POST', '/v1/billing/change'],
  ],
  signUps: [
    ['POST', '/v1/auth/signup'],
  ],
  emailSending: [
    ['POST', '/v1/auth/verify/resend'],
    ['POST', '/v1/org/invitations/:id/resend'],
  ],
  aiBoardImages: [
    ['POST', '/v1/moodboards/:id/generations'],
  ],
  aiVoice: [
    ['POST', '/v1/speech'],
  ],
};

const BY_ROUTE = new Map<string, FeatureKey>();
for (const key of FEATURE_KEYS) for (const [method, url] of FEATURE_ROUTES[key]) BY_ROUTE.set(`${method} ${url}`, key);

/** The switch a route is covered by, or null. */
export function featureForRoute(method: string, routeUrl: string): FeatureKey | null {
  return BY_ROUTE.get(`${method} ${routeUrl}`) ?? null;
}

/** A switch and every switch above it, the broadest first. */
export function featureChain(key: FeatureKey): FeatureKey[] {
  const chain: FeatureKey[] = [key];
  for (let parent = FEATURE_PARENT[key]; parent !== undefined && !chain.includes(parent); parent = FEATURE_PARENT[parent]) chain.unshift(parent);
  return chain;
}

/** Every switch a route needs on, the broadest first; empty when no switch covers it. */
export function featuresForRoute(method: string, routeUrl: string): FeatureKey[] {
  const key = featureForRoute(method, routeUrl);
  return key === null ? [] : featureChain(key);
}

/** Whether a switch is on, given what is stored: on only when it and every switch above it is on. Unstored is on (app.feature_on). */
export function featureEffective(key: FeatureKey, stored: Partial<Record<FeatureKey, boolean>>): boolean {
  return featureChain(key).every((k) => stored[k] !== false);
}
