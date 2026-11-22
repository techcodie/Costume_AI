/**
 * THE FAKE FOR `completeJson`. NO NETWORK, NO KEY, DETERMINISTIC.
 *
 * ── WHY IT HAD TO EXIST ──
 *
 * `completeJson` went straight to OpenAI with no dispatch, so every path
 * through it — the look extraction, span splitting, change detection — was
 * unreachable without a key. `runLooks` therefore had NO automated coverage at
 * all, and a database CHECK constraint was the only thing standing between a
 * write-path bug and the table. That is a guard doing a test's job: it catches
 * the row, it does not catch the code, and it says nothing until production.
 *
 * A call path with no fake is a path where a write-path bug lives forever. The
 * batch extraction has had `makeFakeProvider` since the beginning and it is why
 * everything above the adapter is testable; this is the same idea for the one
 * function that was left out.
 *
 * ── IT IS A FAKE, NOT A STUB ──
 *
 * Every response conforms to the caller's own JSON schema, because the point is
 * to exercise the code that reads it. A stub returning `{}` would drive the
 * null branch and nothing else, and the branches that matter here are the ones
 * where a well-formed answer is REFUSED — the validator, the refusal
 * accounting, the per-draw violation record.
 *
 * ── DRAWS DIFFER, DETERMINISTICALLY ──
 *
 * Five draws of one costume must not be five identical answers, or agreement
 * and support are measured against a constant and the numbers mean nothing. The
 * plan is an explicit LIST of draws, consumed in order and cycled — so a test
 * says "draw 2 duplicates a garment" rather than hoping a hash lands there.
 *
 * ── AND IT NEVER CLAIMS A COST ──
 *
 * `costUsd` is 0, because the call really was free. Not null: null is UNKNOWN,
 * which is what a model with no price on file returns, and a fake asserting
 * UNKNOWN would exercise the wrong accounting branch.
 */

/** One canned answer. `null` json drives the provider-failure branch. */
export interface FakeDraw {
  /** Garment names for a `costume_look` answer. */
  items?: string[];
  /** Free text, which the currency guard also reads. */
  notes?: string;
  /** Force the provider-failure path instead of answering. */
  providerError?: string;
  /** For `span_split` / `costume_changes`. */
  oneOutfit?: boolean;
  changes?: { atScene: number; reason: string }[];
  /**
   * For `garment_choices`: one entry per garment, in the order asked.
   *
   * A test states the exact words it expects back, because the point of a fake
   * here is to drive the code that READS the answer — including the branch
   * that drops a word outside the vocabulary. A fake that could only return
   * valid words could not exercise that branch at all.
   */
  chosen?: Record<string, string>[];
  /** What the model says when it chose nothing. Enum — see DECLINE_REASONS. */
  declineReason?: string;
  /** For `research_answer`: say the sources do not answer it. */
  unanswerable?: boolean;
  /** For `research_answer`: cite this label instead — a test of the refusal of an invented one. */
  citeLabel?: string;
  /** For `ask_reply`: the whole answer, in place of the one drawn from the guide. */
  reply?: { answer: string; covered: boolean; goTo: string };
}

export interface FakeJsonPlan {
  /** Consumed in order and cycled. One entry means every draw is the same. */
  draws: FakeDraw[];
  inputTokens?: number;
  outputTokens?: number;
}

let plan: FakeJsonPlan | null = null;
let cursor = 0;

/**
 * Install a plan, or clear it with `null`.
 *
 * Exported for tests, exactly as `makeFakeProvider`'s options object is. The
 * alternative — an environment variable read inside the responder — would put
 * test configuration in production code and make the scenario invisible at the
 * call site.
 */
export function setFakeJsonPlan(next: FakeJsonPlan | null): void {
  plan = next;
  cursor = 0;
}

/** True when a plan is installed. The dispatch in `completeJson` reads this. */
export function fakeJsonPlanInstalled(): boolean {
  return plan !== null;
}

/**
 * The default plan: one accepted answer, repeated.
 *
 * Deliberately BORING. A default that refused, or that varied, would make every
 * test that did not think about it depend on a scenario it never chose.
 */
const DEFAULT: FakeJsonPlan = { draws: [{ items: ['linen shirt', 'work trousers'] }] };

function nextDraw(): FakeDraw {
  const active = plan ?? DEFAULT;
  const draws = active.draws.length === 0 ? DEFAULT.draws : active.draws;
  const draw = draws[cursor % draws.length];
  cursor += 1;
  return draw ?? {};
}

/**
 * A `costume_look` answer, matching `LOOK_JSON_SCHEMA` field for field.
 *
 * Strict mode means EVERY property is required, including the two that are
 * usually empty, so they are present and empty rather than omitted — an
 * omission here would be a shape the real provider cannot return, and a test
 * passing against it would prove nothing.
 */
function lookAnswer(draw: FakeDraw): Record<string, unknown> {
  return {
    items: (draw.items ?? []).map((item) => ({
      item,
      layer: 'unspecified',
      worn: '',
      alternatives: [],
      complexity: 'standard',
      sourcing: 'stock',
    })),
    notes: draw.notes ?? '',
    confidence: 0.5,
  };
}

/**
 * A `garment_choices` answer.
 *
 * `count` comes from the plan entry rather than the request, because the code
 * under test pairs the answer with the garments POSITIONALLY — a short answer
 * must be reachable, or the pairing is never exercised against one.
 */
function chooseAnswer(draw: FakeDraw): Record<string, unknown> {
  return {
    garments: draw.chosen ?? [],
    // Required by the schema on every call, so the fake answers it on every
    // call too — a fake that omitted it would be a shape the real provider
    // cannot return.
    noneChosenBecause: draw.declineReason ?? '',
  };
}

/** A `span_split` / `costume_changes` answer. */
function splitAnswer(draw: FakeDraw): Record<string, unknown> {
  return {
    oneOutfit: draw.oneOutfit ?? true,
    changes: draw.changes ?? [],
    confidence: 0.5,
  };
}

/**
 * A `research_answer` answer, built from the sources the message actually
 * carries: one paragraph citing the first, and one citing the second where
 * there is one. With no sources it says so, as a real answer must.
 *
 * Every sentence says it is the fake. A test reading this text must never be
 * able to mistake it for a model's research.
 */
function researchAnswer(draw: FakeDraw, user: string): Record<string, unknown> {
  const sources = [...user.matchAll(/^\[(S\d+)\] ([^\n]+)$/gm)].map((m) => ({ label: m[1] ?? '', header: (m[2] ?? '').trim() }));
  if (draw.unanswerable === true || sources.length === 0) return { paragraphs: [], unanswerable: true };
  const cite = (i: number): string => draw.citeLabel ?? sources[i]?.label ?? 'S1';
  return {
    paragraphs: sources.slice(0, 2).map((s, i) => ({
      text: `FAKE ANSWER, no model ran: source ${s.label} is ${s.header}.`,
      sources: [cite(i)],
    })),
    unanswerable: false,
  };
}

const ASK_COMMON = new Set(['what', 'which', 'when', 'where', 'with', 'from', 'that', 'this', 'there', 'they', 'them', 'then', 'have', 'does', 'about', 'into', 'would', 'could', 'should', 'will', 'your', 'some', 'just', 'like', 'want', 'need', 'know', 'tell', 'show', 'please', 'here', 'page', 'make', 'using']);

/**
 * An `ask_reply` answer, drawn ONLY from the guide text in the system prompt —
 * which is the rule the real model is given, so the server's handling of both
 * branches (answered, and the email-or-call fallback) can be driven without a
 * model.
 *
 * "This page" questions answer from the CURRENT PAGE section; "what is new"
 * from WHAT IS NEW; anything else from the first line of THE APP'S PAGES that
 * names one of the question's words (whole words, four letters or more). A
 * question none of it names is not covered.
 */
function askReply(draw: FakeDraw, system: string, user: string): Record<string, unknown> {
  if (draw.reply !== undefined) return draw.reply;
  const question = (user.split('Their question now:').pop() ?? user).toLowerCase();
  const section = (name: string): string => {
    const at = system.indexOf(`${name}:`);
    if (at < 0) return '';
    const rest = system.slice(at + name.length + 1);
    const end = rest.search(/\n[A-Z][A-Z' ]+:\n/);
    return (end < 0 ? rest : rest.slice(0, end)).trim();
  };
  if (/\bthis page\b/.test(question)) {
    const page = section('THE PAGE THEY ARE ON');
    const first = page.split('\n').find((l) => l.trim() !== '') ?? '';
    const path = /\((\/[^)\s]*)\)/.exec(first)?.[1] ?? '';
    return { answer: `FAKE REPLY, no model ran. From this page's guide: ${page.replace(/\s+/g, ' ').slice(0, 400)}`, covered: page !== '', goTo: path };
  }
  if (/\bnew\b/.test(question)) {
    const news = section('WHAT IS NEW');
    const line = news.split('\n').find((l) => l.trim().startsWith('-')) ?? '';
    return { answer: `FAKE REPLY, no model ran. From what is new: ${line.replace(/^-\s*/, '').slice(0, 400)}`, covered: line !== '', goTo: '' };
  }
  const words = question.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !ASK_COMMON.has(w));
  const pages = section("THE APP'S PAGES").split('\n').filter((l) => l.trim().startsWith('-'));
  const hit = pages.find((l) => words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(l)));
  if (hit === undefined) {
    return { answer: 'FAKE REPLY, no model ran. The app’s guides do not cover that.', covered: false, goTo: '' };
  }
  const path = /—\s*(\/\S*)\s*—/.exec(hit)?.[1] ?? '';
  return { answer: `FAKE REPLY, no model ran. From the guide: ${hit.replace(/^-\s*/, '').slice(0, 400)}`, covered: true, goTo: path };
}

export interface FakeJsonResult {
  json: unknown;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  providerError?: string;
}

/**
 * Answer one `completeJson` call.
 *
 * An unknown `schemaName` THROWS rather than returning null. A fake that
 * quietly answers "no" to a schema it does not know would make a new call path
 * look like a failing provider, and the test would report the wrong finding —
 * the same shape as a skipped test reporting success.
 */
export function fakeCompleteJson(input: { schemaName: string; system?: string; user?: string }): FakeJsonResult {
  const active = plan ?? DEFAULT;
  const draw = nextDraw();
  const shared = {
    inputTokens: active.inputTokens ?? 100,
    outputTokens: active.outputTokens ?? 20,
    // Zero, not null. The call was free; null would be UNKNOWN.
    costUsd: 0,
  };
  if (draw.providerError !== undefined) {
    return { json: null, ...shared, providerError: draw.providerError };
  }
  switch (input.schemaName) {
    case 'costume_look':
      return { json: lookAnswer(draw), ...shared };
    case 'span_split':
    case 'costume_changes':
      return { json: splitAnswer(draw), ...shared };
    case 'garment_choices':
      return { json: chooseAnswer(draw), ...shared };
    case 'research_answer':
      return { json: researchAnswer(draw, input.user ?? ''), ...shared };
    case 'ask_reply':
      return { json: askReply(draw, input.system ?? '', input.user ?? ''), ...shared };
    default:
      throw new Error(
        `fakeCompleteJson has no answer for schema "${input.schemaName}". `
        + 'Add one rather than letting the fake report a provider failure — a fake '
        + 'that declines is indistinguishable from a provider that did.',
      );
  }
}
