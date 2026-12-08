/**
 * SIR'S 7 DECEMBER SEND PROPOSAL — the rules behind his editor, as pure
 * functions (no DOM: the editor reads its pages into `Block`s first).
 *
 * ── WHAT IS HIS, AND WHAT CHANGED ──
 *
 * His twelve templates, his clause list and groups, his catch-point and
 * private-data patterns, his "Before you sign" list and his score words
 * ("Loose threads", "Needs a few stitches", "Well stitched") are his, from
 * `TPL`, `CL`, `VAGUE`, `PRIVRX`, `CK2` and `lvl` in his file.
 *
 * What is NOT his, and why:
 *
 *   - THE FIGURES. His templates carry invented prices (₹1,20,000 for
 *     research and design…) and durations ("6 weeks"). None is drawn. The
 *     Investment table is the production's own budget plan, as the server
 *     totals it; the Timeline is the proposal's own steps and the production's
 *     shoot dates; where the records have none, the document says so in words.
 *   - "AI". His AI chips insert fixed text after a pause and say "Writing…".
 *     Here the Introduction, Investment and Timeline blocks are filled from the
 *     production's records, and the screen says exactly that; the Terms block
 *     is starting text with blanks to fill. No model writes anything here. His
 *     "Improve selected text" and "Make shorter" were word-swap rules
 *     ("make" → "craft"); they are left out rather than called writing help.
 *   - THE CLAUSES. His checklist searched the whole text for a keyword; here
 *     a clause is present when the document has a HEADING for it (h2 or h3),
 *     so a word in passing never ticks a clause. A clause whose section still
 *     has a blank to fill (___) is "Tighten". His starter clauses carried
 *     figures (a 25% kill fee, arbitration in Mumbai); these are written fresh,
 *     plain, with blanks where a figure belongs. They are starting text, and
 *     the panel says it is a checklist of headings, not legal advice.
 *   - THE SCORE is clauses present ÷ clauses, as a percentage. His weighted
 *     "both sides" figure is replaced by two plain ratios: of the clauses that
 *     protect the designer (and of those that protect the producer), how many
 *     are present.
 */

export type TemplateKey = 'film' | 'ott' | 'ad' | 'bridal' | 'period' | 'rental' | 'tailor' | 'mood' | 'budget' | 'merch' | 'fit' | 'intro';

export interface Template {
  key: TemplateKey;
  /** His name, kind tag, card colour and one-line description. */
  name: string;
  kind: string;
  colour: string;
  description: string;
  /** His overview sentence and scope list: starting words, not facts about a production. */
  intro: string;
  scope: string[];
  /** His phase names. His durations are not kept (see the header). */
  phases: string[];
  /** Whether the document lists the production's characters (a production with a cast). */
  cast: boolean;
}

/** His first template, and the one a production with no type starts from. */
const FEATURE_FILM: Template = { key: 'film', name: 'Feature film', kind: 'Film', colour: '#f4e9d5', description: 'Full costume plan for a feature', cast: true,
  intro: 'Costume design, sourcing and tailoring for the full cast, with research-led looks and on-set continuity.',
  scope: ['Script breakdown and character looks', 'Research, mood boards and colour palette', 'Sourcing, rentals and custom tailoring', 'Fittings, alterations and continuity on set'],
  phases: ['Pre-production', 'Fittings', 'Shoot support'] };

/** His `TPL`, in his order. */
export const TEMPLATES: readonly Template[] = [
  FEATURE_FILM,
  { key: 'ott', name: 'Web series / OTT', kind: 'Series', colour: '#fbdcc9', description: 'Episodic costume plan with a looks bible', cast: true,
    intro: 'A scalable wardrobe plan for a multi-episode run with a shared looks bible so every episode stays consistent.',
    scope: ['Series looks bible', 'Episode-wise costume breakdown', 'Bulk sourcing and repeatable tailoring', 'Continuity tracking per episode'],
    phases: ['Looks bible', 'Block 1 fittings', 'Ongoing support'] },
  { key: 'ad', name: 'Ad film', kind: 'Commercial', colour: '#f9d4df', description: 'Quick-turn proposal for a commercial', cast: true,
    intro: 'A fast, polished costume package for a short commercial shoot, with styled options ready for client approval.',
    scope: ['Brand and brief alignment', 'Three styled options per character', 'Rentals plus express tailoring', 'Stylist on set'],
    phases: ['Concept options', 'Fitting', 'Shoot day'] },
  { key: 'bridal', name: 'Bridal collection', kind: 'Fashion', colour: '#e6dcf7', description: 'Collection pitch for a bridal line', cast: false,
    intro: 'A bridal capsule with handcrafted embroidery, detailed tech packs and a made-to-measure experience for each client.',
    scope: ['Collection moodboard and silhouettes', 'Tech packs and fabric sourcing', 'Sampling and made-to-measure fittings', 'Lookbook shoot support'],
    phases: ['Design', 'Sampling', 'Production'] },
  { key: 'period', name: 'Period drama', kind: 'Film', colour: '#d3f0e2', description: 'Research-heavy historical costume plan', cast: true,
    intro: 'Historically grounded costume design with documented research, authentic fabrics and period-correct construction.',
    scope: ['Period research and reference dossier', 'Fabric and trim authentication', 'Hand-finished construction', 'Ageing and distressing'],
    phases: ['Research', 'Construction', 'Fittings'] },
  { key: 'rental', name: 'Rental & hire quote', kind: 'Quote', colour: '#d4e8f7', description: 'Rental quote for existing pieces', cast: false,
    intro: 'A clear rental quote for ready costumes, including fitting, alteration and return terms.',
    scope: ['Selection from the rental catalogue', 'Fitting and light alterations', 'Delivery and pick-up', 'Cleaning after return'],
    phases: ['Selection', 'Fitting', 'Hire period'] },
  { key: 'tailor', name: 'Tailoring & production', kind: 'Quote', colour: '#f4e9d5', description: 'Quote for stitching and production', cast: false,
    intro: 'A production quote for stitching, embroidery and finishing, with agreed samples before bulk work begins.',
    scope: ['Pattern making and grading', 'Sample approval', 'Bulk stitching and embroidery', 'Quality check and packing'],
    phases: ['Sampling', 'Bulk', 'Delivery'] },
  { key: 'mood', name: 'Mood-board pitch', kind: 'Pitch', colour: '#fbdcc9', description: 'Visual-first pitch for a director', cast: true,
    intro: "A visual-first pitch showing how colour, texture and silhouette support the director's vision.",
    scope: ['Look and texture references', 'Colour story per act', 'Hero costume sketches', 'Sourcing feasibility'],
    phases: ['Pitch', 'Revisions', 'Approval'] },
  { key: 'budget', name: 'Budget & timeline', kind: 'Plan', colour: '#f9d4df', description: 'Numbers-first costume budget', cast: false,
    intro: 'A numbers-first plan that shows where every rupee goes and when each milestone lands.',
    scope: ['Line-item budget', 'Milestone schedule', 'Contingency plan', 'Payment schedule'],
    phases: ['Planning', 'Milestones', 'Review'] },
  { key: 'merch', name: 'Merch collaboration', kind: 'Merch', colour: '#e6dcf7', description: 'Collab proposal for film merchandise', cast: false,
    intro: 'A collaboration plan for film merchandise: apparel, accessories and limited drops tied to the story.',
    scope: ['Merch concept and capsule', 'Licensing and approvals', 'Production partners', 'Launch plan'],
    phases: ['Concept', 'Sampling', 'Launch'] },
  { key: 'fit', name: 'Fitting schedule', kind: 'Plan', colour: '#d3f0e2', description: 'Cast fitting plan with slots', cast: true,
    intro: 'A cast-wise fitting plan with time slots, measurements and alteration rounds.',
    scope: ['Measurement sessions', 'Fitting slots per actor', 'Alteration rounds', 'Final approval'],
    phases: ['Measurements', 'Fittings', 'Final look test'] },
  { key: 'intro', name: 'Director intro letter', kind: 'Letter', colour: '#d4e8f7', description: 'Short, warm introduction', cast: false,
    intro: 'A short introduction to our studio and the kind of costume work we do for directors and producers.',
    scope: ['Who we are', 'Recent work', 'How we work with directors', 'Next step: a quick call'],
    phases: ['Intro call', 'Look discussion'] },
];

export const TEMPLATE_KEYS: readonly TemplateKey[] = TEMPLATES.map((t) => t.key);

export function templateOf(key: string | null | undefined): Template | null {
  return TEMPLATES.find((t) => t.key === key) ?? null;
}

/** The template by its key, or the feature film when there is none. */
export function templateOrFilm(key: string | null | undefined): Template {
  return templateOf(key) ?? FEATURE_FILM;
}

/** The template a production starts from, by its content type (lib content_types keys); a feature film otherwise. */
export function templateFor(contentType: string | null): TemplateKey {
  switch (contentType) {
    case 'series': case 'ott': case 'web_series': case 'reality_show': return 'ott';
    case 'ad_film': case 'tv_commercial': case 'social_film': case 'music_video': return 'ad';
    case 'wedding': return 'bridal';
    case 'fashion_shoot': return 'mood';
    default: return 'film';
  }
}

/* ── the production's facts, as the page reads them ─────────────────────── */

/** What a proposal can be filled from: every value read from the production's records, or null when it is not known. */
export interface ProposalFacts {
  title: string;
  typeLabel: string | null;
  director: string | null;
  house: string | null;
  studio: string | null;
  preparedBy: string | null;
  /** The designer's note on the records tab, if any. */
  note: string;
  /** The roster, or null when it could not be read or there is none (`castWhy` says which). */
  cast: { id: string; name: string; actor: string | null; scenes: number }[] | null;
  castWhy: string | null;
  /** The parser's scenes of the current script, or null. */
  scenes: { count: number; script: string } | null;
  /** Looks made in the studio for this production, or null when not read. */
  looks: number | null;
  /** The budget plan as the server totals it, or null (`budgetWhy` says why; null too when it could not be read). */
  budget: { rows: { label: string; amount: string }[]; total: string; costumes: number } | null;
  budgetWhy: string | null;
  /** The designer's fee from Edit project details, worded (with GST where set), or null. */
  fee: string | null;
  /** The proposal's own timeline steps (records tab). */
  timeline: { id: string; when: string; what: string }[];
  /** Shoot and release dates from Edit project details, worded, or null. */
  shoot: { start: string | null; end: string | null; release: string | null };
}

/** HTML text, escaped. Every fact goes through this before it reaches a page. */
export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/* ── the blocks his chips insert, filled from the records ───────────────── */

/** "Introduction": who proposes what, for which production, with the parser's counts where there are some. */
export function introBlock(f: ProposalFacts): string {
  const who = f.studio ?? 'We';
  const verb = f.studio === null ? 'propose' : 'proposes';
  const kind = f.typeLabel === null ? '' : `, ${article(f.typeLabel)} ${esc(f.typeLabel)}`;
  const by = f.director === null || f.director.trim() === '' ? '' : ` directed by ${esc(f.director)}`;
  const counts = f.scenes !== null && f.cast !== null
    ? ` The script has ${plural(f.scenes.count, 'scene')} and ${plural(f.cast.length, 'character')}.`
    : '';
  const looks = f.looks !== null && f.looks > 0 ? ` So far ${plural(f.looks, 'look')} ${f.looks === 1 ? 'has' : 'have'} been designed.` : '';
  const forHouse = f.house === null ? '' : `, for ${esc(f.house)}`;
  return `<h2>Introduction</h2><p>${esc(who)} ${verb} the costume design for ${esc(f.title)}${kind}${by}.${counts}${looks} This proposal covers research, design, sourcing, tailoring and support on set${forHouse}.</p>`;
}

/** "Investment": the budget plan's categories and total, as the server totals them; words when there is no plan. */
export function investmentBlock(f: ProposalFacts): string {
  const fee = f.fee === null ? '' : `<p>Designer&#39;s fee: ${esc(f.fee)}</p>`;
  if (f.budget === null) {
    const why = f.budgetWhy === null ? 'The budget plan could not be read just now, so no amounts are filled in.' : `${esc(f.budgetWhy)} Write the amounts here, or build the budget plan first.`;
    return `<h2>Investment</h2><p>${why}</p>${fee}`;
  }
  const rows = f.budget.rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.amount)}</td></tr>`).join('');
  return `<h2>Investment</h2><table><tbody><tr><th>Item</th><th>Amount</th></tr>${rows}<tr><td><b>Total</b></td><td><b>${esc(f.budget.total)}</b></td></tr></tbody></table>`
    + `<p>From the costume budget plan for ${esc(f.title)}: ${plural(f.budget.costumes, 'costume')}.</p>${fee}`;
}

/** "Timeline": the proposal's own steps; else the template's phases, with the shoot dates where they are set. */
export function timelineBlock(f: ProposalFacts, t: Template): string {
  const steps = f.timeline.filter((s) => s.what.trim() !== '' || s.when.trim() !== '');
  if (steps.length > 0) {
    return `<h2>Timeline</h2><ul>${steps.map((s) => `<li><b>${esc(s.when.trim() === '' ? 'Date to be agreed' : s.when)}</b> · ${esc(s.what)}</li>`).join('')}</ul>`;
  }
  const shoot = f.shoot.start !== null || f.shoot.end !== null
    ? `<li><b>Shoot</b> · ${esc([f.shoot.start, f.shoot.end].filter((x): x is string => x !== null).join(' – '))}</li>` : '';
  const release = f.shoot.release === null ? '' : `<li><b>Release</b> · ${esc(f.shoot.release)}</li>`;
  return `<h2>Timeline</h2><ul>${t.phases.map((p) => `<li><b>${esc(p)}</b> · to be agreed</li>`).join('')}${shoot}${release}</ul>`;
}

/** "Terms": starting text, with blanks where his figures were. */
export const TERMS_BLOCK = '<h2>Payment terms</h2><p>An advance of ___% is due before work begins, and the balance on delivery. Changes beyond the agreed scope are quoted separately. This proposal is valid for ___ days.</p>';

/** The production's characters, as the parser found them, with who plays them where your team linked an actor. */
export function castBlock(f: ProposalFacts): string {
  if (f.cast === null || f.cast.length === 0) return '';
  return `<h2>Characters</h2><ul>${f.cast.map((c) => `<li><b>${esc(c.name)}</b> · ${esc(c.actor ?? 'cast to be confirmed')} · ${plural(c.scenes, 'scene')}</li>`).join('')}</ul>`;
}

/** A whole starting document: his two pages, filled from the production's records. */
export function buildDocument(key: TemplateKey, f: ProposalFacts, today: string): string[] {
  const t = templateOrFilm(key);
  const note = f.note.trim() === '' ? '' : `<p>${esc(f.note.trim())}</p>`;
  const sign = [f.preparedBy, f.studio].filter((x): x is string => x !== null && x.trim() !== '');
  return [
    `<h1>${esc(t.name)} proposal</h1><p class="meta">${esc(f.title)} · prepared for ${esc(f.house ?? 'the production house')} · ${esc(today)}</p>`
      + `<h2>Overview</h2><p>${esc(t.intro)}</p>${note}<h2>Scope of work</h2><ul>${t.scope.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`
      + (t.cast ? castBlock(f) : ''),
    `${timelineBlock(f, t)}${investmentBlock(f)}${TERMS_BLOCK}${sign.length === 0 ? '' : `<p>${sign.map(esc).join(' · ')}</p>`}`,
  ];
}

/* ── the contract check ─────────────────────────────────────────────────── */

/** One block of the document, read from a page: its page, its tag and its words. */
export interface Block { page: number; tag: string; text: string }

export type Side = 'd' | 'c' | 'both';
export interface Clause {
  id: string;
  label: string;
  group: string;
  /** A heading that names this clause. */
  heading: RegExp;
  sev: 1 | 2 | 3;
  side: Side;
  /** His three sentences: where a dispute could start, and what it gives each side. */
  risk: string;
  designer: string;
  producer: string;
  /** Starting text: a heading this check recognises, and plain words to edit. */
  starter: (who: { studio: string | null }) => string;
}

export const GROUPS = ['Scope & money', 'Rights & credit', 'Costumes & care', 'Risk & disputes'] as const;

/** His `CL`, in his order, with fresh starter text (see the header). */
export const CLAUSES: readonly Clause[] = [
  { id: 'scope', label: 'Scope & deliverables', group: 'Scope & money', heading: /scope|deliverable/i, sev: 3, side: 'both',
    risk: 'Without a clear list of deliverables, "I thought that was included" becomes the dispute.',
    designer: 'You are paid for what is listed, and extras are billed.', producer: 'You know exactly which costumes and fittings you are buying.',
    starter: () => '<h2>Scope & deliverables</h2><p>This proposal covers the costumes, fittings and revision rounds listed in it. Anything outside that list is quoted separately and starts only after written approval.</p>' },
  { id: 'pay', label: 'Payment schedule', group: 'Scope & money', heading: /payment|invoic|advance/i, sev: 3, side: 'd',
    risk: 'No stated advance, balance or due date makes late payment hard to prove or recover.',
    designer: 'Advance and due dates protect your cash flow.', producer: 'Staged payments tie money to approved milestones.',
    starter: () => '<h2>Payment schedule</h2><p>An advance of ___% is due before work begins, ___% on approval of the final looks, and the balance on delivery. Invoices are payable within ___ days of issue.</p>' },
  { id: 'tax', label: 'GST & TDS', group: 'Scope & money', heading: /\bgst\b|\btds\b|\btax/i, sev: 1, side: 'both',
    risk: 'Unclear tax treatment leads to short payments and invoice rejections.',
    designer: 'Tax is added on top, so your margin is not eaten.', producer: 'Clear TDS handling keeps your books and filings clean.',
    starter: () => '<h2>GST & TDS</h2><p>All amounts are before GST, which is added at the rate that applies. Where TDS applies, it is deducted as the law requires and the certificate is shared with us.</p>' },
  { id: 'rev', label: 'Revisions & approvals', group: 'Scope & money', heading: /revision|approv/i, sev: 2, side: 'both',
    risk: 'Unlimited changes are the most common reason a costume budget doubles.',
    designer: 'Extra rounds are billed, not absorbed.', producer: 'Looks are approved in writing before money is spent on fabric.',
    starter: () => '<h2>Revisions & approvals</h2><p>___ rounds of revisions are included. Looks are approved in writing (an email is enough) before fabric is bought. Further rounds are quoted separately.</p>' },
  { id: 'ip', label: 'Design ownership', group: 'Rights & credit', heading: /ownership|intellectual property|copyright|usage rights|design rights/i, sev: 3, side: 'd',
    risk: 'If it is silent, each side can claim the sketches, patterns and finished designs.',
    designer: 'Your sketches and patterns stay yours until final payment.', producer: 'You get clear usage rights for this project once paid.',
    starter: () => '<h2>Design ownership</h2><p>Sketches, patterns and designs remain ours until the final payment is received. After that, the production may use them for this project.</p>' },
  { id: 'credit', label: 'Credit', group: 'Rights & credit', heading: /\bcredit/i, sev: 1, side: 'd',
    risk: 'Missing credit is hard to fix after release and damages reputation.',
    designer: '"Costume Design" credit is guaranteed.', producer: 'Credit rules match the other department heads.',
    starter: ({ studio }) => `<h2>Credit</h2><p>${esc(studio ?? 'The costume designer')} is credited for Costume Design on screen and in publicity, wherever other heads of department are credited.</p>` },
  { id: 'conf', label: 'Confidentiality', group: 'Rights & credit', heading: /confidential|non-disclosure|\bnda\b/i, sev: 2, side: 'both',
    risk: 'Leaked scripts, unreleased looks or cast measurements can trigger claims on either side.',
    designer: 'Your unreleased designs stay private.', producer: 'Scripts and cast details stay private.',
    starter: () => '<h2>Confidentiality</h2><p>Scripts, unreleased looks and cast measurements are kept confidential by both sides and used only for this project.</p>' },
  { id: 'care', label: 'Care, loss & damage', group: 'Costumes & care', heading: /damage|\bloss\b|\bcare\b/i, sev: 2, side: 'd',
    risk: 'Without return dates and replacement values, a lost or ruined costume turns into a negotiation.',
    designer: 'Loss or damage is charged at an agreed value.', producer: 'The condition and return date are written down.',
    starter: () => '<h2>Care, loss & damage</h2><p>Costumes lent or hired for the shoot are kept clean, stored safely and returned by the agreed date. Loss or damage beyond normal wear is charged at the value listed in the costume inventory.</p>' },
  { id: 'time', label: 'Schedule & delays', group: 'Costumes & care', heading: /timeline|delay|delivery date|^schedule\b/i, sev: 2, side: 'c',
    risk: 'Without dates, there is no delay to claim and no deadline to enforce.',
    designer: 'Late approvals move your dates too.', producer: 'You have dates you can hold the studio to.',
    starter: () => '<h2>Schedule & delays</h2><p>Delivery follows the timeline in this proposal. Delays from late approvals or script changes move the dates by the same number of days.</p>' },
  { id: 'safe', label: 'Safety & working hours', group: 'Costumes & care', heading: /safety|working hours/i, sev: 2, side: 'c',
    risk: "Skin reactions, fire safety or a child artist's long fitting day can become a complaint.",
    designer: 'Safe working conditions are agreed up front.', producer: 'Fabrics and fittings meet the safety expectations.',
    starter: () => '<h2>Safety & working hours</h2><p>Fabrics are chosen to be safe on skin, and fire-retardant where a scene needs it. Child artists are fitted with a guardian present, and fittings keep to agreed working hours.</p>' },
  { id: 'cancel', label: 'Cancellation & kill fee', group: 'Risk & disputes', heading: /cancel|kill fee|terminat/i, sev: 3, side: 'd',
    risk: 'If the production stops mid-way, work already done may go unpaid.',
    designer: 'Work done is paid even if the project stops.', producer: 'You can exit cleanly and get any unused advance back.',
    starter: () => '<h2>Cancellation & kill fee</h2><p>If the production cancels, work done to date is paid in full, plus ___% of the remaining fee. If we withdraw without cause, the unused advance is refunded within ___ days.</p>' },
  { id: 'liab', label: 'Liability & indemnity', group: 'Risk & disputes', heading: /liabilit|indemn/i, sev: 3, side: 'd',
    risk: 'Open-ended liability can be bigger than the whole fee.',
    designer: 'Your exposure is capped at the fee.', producer: 'Both sides know the maximum they can claim.',
    starter: () => '<h2>Liability & indemnity</h2><p>Each side&#39;s total liability under this proposal is limited to the fees paid under it. Neither side is liable for indirect or consequential loss.</p>' },
  { id: 'fm', label: 'Force majeure', group: 'Risk & disputes', heading: /force majeure/i, sev: 1, side: 'both',
    risk: 'Strikes, floods or shoot cancellations can leave both sides in breach.',
    designer: 'Dates shift without penalty.', producer: 'No penalty for events nobody controls.',
    starter: () => '<h2>Force majeure</h2><p>Neither side is liable for delays caused by events beyond reasonable control, such as natural disasters, strikes or government orders. Dates move by the length of the delay.</p>' },
  { id: 'law', label: 'Governing law & disputes', group: 'Risk & disputes', heading: /governing law|dispute|jurisdiction|arbitration/i, sev: 2, side: 'both',
    risk: 'Without a named law and venue, a dispute starts with a fight about where to file.',
    designer: 'A fast, low-cost route to settle disputes.', producer: 'The same route applies to you.',
    starter: () => '<h2>Governing law & disputes</h2><p>This proposal is governed by the laws of India. Both sides first try to settle a dispute by talking it through for ___ days; anything unresolved goes to arbitration in ___.</p>' },
];

/** A blank still to fill, in starter text or the terms: three or more underscores. */
export const BLANK = /_{3,}/;

export type ClauseStateName = 'ok' | 'weak' | 'miss';
export interface ClauseState { clause: Clause; state: ClauseStateName; /** The page its heading is on; -1 when it is not in the document. */ page: number }
export interface Analysis {
  items: ClauseState[];
  ok: number;
  weak: number;
  miss: number;
  /** Clauses present (clear or to tighten) ÷ clauses, as a whole percentage. */
  score: number;
  /** Of the clauses that protect the designer (and the producer), the share present, as a whole percentage. */
  designer: number;
  producer: number;
  vague: { word: string; n: number; why: string }[];
}

const HEADING_TAGS = new Set(['h1', 'h2', 'h3']);
const CLAUSE_HEADINGS = new Set(['h2', 'h3']);

/** His `VAGUE`: wording that invites a dispute. */
export const VAGUE: readonly [RegExp, string][] = [
  [/as required/gi, '"As required": who decides what is required?'],
  [/at (our|its|their) discretion/gi, 'One-sided discretion is often read against the party who wrote it.'],
  [/\basap\b|as soon as possible/gi, 'No date means no breach to point at.'],
  [/unlimited/gi, 'Unlimited revisions or liability are rarely enforceable.'],
  [/\betc\.?/gi, '"etc." leaves the scope open.'],
  [/\bapproximately\b|\babout \d/gi, 'Soft numbers invite disputes.'],
];

/** Which clauses the document has a heading for, and whether each still has a blank to fill. */
export function analyze(blocks: readonly Block[]): Analysis {
  const items = CLAUSES.map((clause): ClauseState => {
    const at = blocks.findIndex((b) => CLAUSE_HEADINGS.has(b.tag) && clause.heading.test(b.text));
    const head = at < 0 ? undefined : blocks[at];
    if (head === undefined) return { clause, state: 'miss', page: -1 };
    let end = at + 1;
    while (end < blocks.length && !HEADING_TAGS.has(blocks[end]?.tag ?? '')) end += 1;
    const section = blocks.slice(at, end);
    return { clause, state: section.some((b) => BLANK.test(b.text)) ? 'weak' : 'ok', page: head.page };
  });
  const ok = items.filter((i) => i.state === 'ok').length;
  const weak = items.filter((i) => i.state === 'weak').length;
  const present = (side: 'd' | 'c'): number => {
    const mine = items.filter((i) => i.clause.side === side || i.clause.side === 'both');
    return mine.length === 0 ? 0 : Math.round((mine.filter((i) => i.state !== 'miss').length / mine.length) * 100);
  };
  const all = blocks.map((b) => b.text).join(' ');
  const vague = VAGUE.map(([rx, why]) => {
    const m = all.match(rx);
    return m === null ? null : { word: m[0] ?? '', n: m.length, why };
  }).filter((v): v is { word: string; n: number; why: string } => v !== null);
  return {
    items, ok, weak, miss: items.length - ok - weak,
    score: Math.round(((ok + weak) / CLAUSES.length) * 100),
    designer: present('d'), producer: present('c'), vague,
  };
}

/** His score words (`lvl`) and their colour class. */
export function level(score: number): { words: string; tone: 'g' | 'a' | 'r' } {
  if (score >= 80) return { words: 'Well stitched', tone: 'g' };
  if (score >= 50) return { words: 'Needs a few stitches', tone: 'a' };
  return { words: 'Loose threads', tone: 'r' };
}

/** His "Before you sign" (`CK2`), ticked by hand and kept with the proposal. */
export const SIGNING: readonly { key: string; label: string }[] = [
  { key: 'parties', label: 'Legal names and addresses of both parties match their IDs' },
  { key: 'authority', label: 'The person signing has authority to sign' },
  { key: 'gstin', label: 'GST number is on the proposal and invoices' },
  { key: 'inventory', label: 'Costume inventory list is attached (for rentals)' },
  { key: 'fittings', label: 'Fitting dates are agreed with the cast' },
  { key: 'deposit', label: 'Insurance or deposit is agreed for rented pieces' },
];

/* ── his Search & analysis tools, on the document's own words ───────────── */

/** "Read the contract": only what the document itself says. */
export function readContract(blocks: readonly Block[]): { value: string | null; advance: string | null; valid: string | null; deliverables: string[]; dates: string[] } {
  const all = blocks.map((b) => b.text).join('\n');
  const value = /Total\s*[:-]?\s*((?:₹|Rs\.?|INR|\$|€|£)\s?[\d,]+(?:\.\d+)?)/i.exec(all)?.[1] ?? null;
  const advance = /advance of (\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*advance/i.exec(all);
  const valid = /valid for (\d+) days/i.exec(all)?.[1] ?? null;
  const listAfter = (rx: RegExp): string[] => {
    const at = blocks.findIndex((b) => CLAUSE_HEADINGS.has(b.tag) && rx.test(b.text));
    if (at < 0) return [];
    const out: string[] = [];
    for (let i = at + 1; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (b === undefined || HEADING_TAGS.has(b.tag)) break;
      if (b.tag === 'li') out.push(b.text);
    }
    return out;
  };
  return {
    value,
    advance: advance === null ? null : `${advance[1] ?? advance[2] ?? ''}%`,
    valid: valid === null ? null : `${valid} days`,
    deliverables: listAfter(/scope|deliverable/i),
    dates: listAfter(/timeline|schedule/i),
  };
}

/** "Compare drafts": lines in this version that the other lacks, and the other way round. */
export function compareLines(now: readonly string[], before: readonly string[]): { added: string[]; removed: string[] } {
  const a = new Set(before);
  const b = new Set(now);
  return { added: now.filter((x) => !a.has(x)), removed: before.filter((x) => !b.has(x)) };
}

/** "Clause finder": every block that holds the words, with its page. */
export function findIn(blocks: readonly Block[], query: string): Block[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  return blocks.filter((b) => b.text.toLowerCase().includes(q));
}

/** His `PRIVRX`: what should not travel inside a proposal. */
export const PRIVATE: readonly [string, RegExp][] = [
  ['Phone number', /(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)/g],
  ['Email address', /[\w.+-]+@[\w-]+\.[\w.]+/g],
  ['Aadhaar number', /(?<!\d)\d{4}\s\d{4}\s\d{4}(?!\d)/g],
  ['PAN', /\b[A-Z]{5}\d{4}[A-Z]\b/g],
  ['Body measurement', /\b(?:chest|bust|waist|hip|inseam|shoulder)\s*[:-]?\s*\d{2,3}(?:\.\d)?\s*(?:cm|in|inch|")?/gi],
];

export function privateFinds(text: string): { label: string; n: number; first: string }[] {
  return PRIVATE.map(([label, rx]) => {
    const m = text.match(rx) ?? [];
    return { label, n: m.length, first: m[0] ?? '' };
  }).filter((x) => x.n > 0);
}

/** Every private match in a piece of text, masked. */
export function maskText(text: string): { text: string; n: number } {
  let n = 0;
  let out = text;
  for (const [, rx] of PRIVATE) out = out.replace(rx, () => { n += 1; return '••••••••'; });
  return { text: out, n };
}

/** His `FORMS`: blocks to insert at the end, in plain words. */
export function formBlocks(who: { studio: string | null; house: string | null }): { name: string; html: string }[] {
  const studio = esc(who.studio ?? 'the costume designer');
  const house = esc(who.house ?? 'the production');
  return [
    { name: 'Fitting & measurement consent',
      html: '<h2>Fitting & measurement consent</h2><p>I agree to be measured and fitted for this production. My measurements are used only to make my costumes, and are deleted after the project.</p><p>Name: ____________ Signature: ____________ Date: ________</p>' },
    { name: 'Rental return form',
      html: '<h2>Rental return form</h2><table><tbody><tr><th>Item</th><th>Condition out</th><th>Condition in</th></tr><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table>' },
    { name: 'Sign-off block',
      html: `<h2>Sign-off</h2><table><tbody><tr><th>For ${studio}</th><th>For ${house}</th></tr><tr><td>Name:<br><br>Signature:<br>Date:</td><td>Name:<br><br>Signature:<br>Date:</td></tr></tbody></table>` },
  ];
}

/** His watermark choices, None first. */
export const WATERMARKS: readonly { value: string | null; label: string }[] = [
  { value: null, label: 'None' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'CONFIDENTIAL', label: 'Confidential' },
  { value: 'FOR REVIEW', label: 'For review' },
];

/** A file name from a title, as his `fname`. */
export function fileName(title: string): string {
  return title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'proposal';
}
