/**
 * SCENE RESEARCH — the teacher's fixed words, as he wrote them in "Scene Research · Content Studio"
 * (3 December 2026): his story frameworks, his brain regions and their formulas, his psychology laws,
 * his intent × lever matrix, his colour meanings and his fifty story formats.
 *
 * What is NOT here: his sample film (The Long Winter, its characters, looks and numbers). Every scene,
 * character, costume and figure the page shows comes from the API (lib/scene-research.ts). The keys
 * below are the contract's (IntentKey, ShapeKey, RegionKey); names, colours and the emotion list come
 * from the API's `vocab`, so the page and the engine share one vocabulary.
 *
 * His drawing colours live here too, because the page's .tsx may not carry a colour literal
 * (tests/no-hardcoded-colour.spec.ts).
 */
import type { IntentKey, RegionKey, ShapeKey } from './scene-research';

/** His Pixar six: [beat, stage, what happens, what the garment should do]. */
export const SR_PIXAR: readonly (readonly [string, string, string, string])[] = [
  ['Once upon a time', 'Setup', 'The world as it is.', 'Baseline: the cleanest, most "true to type" version of each look. Whatever you establish here is what the audience will notice you break later.'],
  ['Every day', 'Norm', 'The routine.', 'Repeat the baseline. Let the audience learn each character\'s colour and silhouette so any change reads as meaning.'],
  ['Until one day', 'Disruption', 'The first crack.', 'The first small break: a colour, a texture, a missing piece. One signal, not many.'],
  ['Because of that', 'Consequence', 'The cost arrives.', 'Pressure shows in the garment: wear, layering, contrast rising.'],
  ['Because of that', 'Escalation', 'Things get worse.', 'Silhouette and value contrast sharpen; the palette narrows; the motif is under strain.'],
  ['Until finally', 'Resolution', 'The new normal.', 'Echo the baseline with a visible difference: same garment, changed by what happened.'],
];

/** His Hero's Journey: [stage, line, what the garment should do]. Where each stage begins is the designer's (SrStory.hero). */
export const SR_HERO: readonly (readonly [string, string, string])[] = [
  ['Comfort', 'Familiar and safe.', 'Soft value range, familiar silhouette, the full baseline palette.'],
  ['Crisis', 'The world pushes back.', 'Contrast rises; colour starts to drain or sharpen; first layers.'],
  ['Quest', 'Commitment and risk.', 'Practical, stripped, purposeful; one accent carries the hope.'],
  ['Conquest', 'Cost and change.', 'The baseline returns, altered. Resolution is a changed echo, not a repeat.'],
];

/** His three acts: [act, line, what the garment should do]. Where Acts II and III begin is the designer's (SrStory.acts). */
export const SR_ACTS: readonly (readonly [string, string, string])[] = [
  ['Act I', 'Set up the world.', 'Teach the audience your visual vocabulary.'],
  ['Act II', 'Complicate it.', 'Test the vocabulary under pressure; vary, then narrow.'],
  ['Act III', 'Pay it off.', 'Cash in what you planted; echo and change.'],
];

/** His Story Building System: [step, question, what to do, example]. */
export const SR_SYSTEM: readonly (readonly [string, string, string, string])[] = [
  ['Concept', 'Do you know why this film needs this costume design?', 'State the costume idea in one line.', 'e.g. "Uniform is a cage: the brass is the lock."'],
  ['Explore', 'Do you know where to find your references?', 'Gather period, place and character evidence.', 'Archives, museums, family photos, thrift stock, fabric swatches.'],
  ['Character', 'Do you know each character\'s role in the story?', 'Write what each person wants, hides and shows.', 'Protagonist wants X, hides Y, shows Z — which garment shows it?'],
  ['Function', 'Do you know what each scene needs the garment to do?', 'Give each scene one garment job.', 'Support dialogue / raise stakes / signal the turn / unify the crowd.'],
  ['Structure', 'Do you know how to plan the arc across scenes?', 'Chart the colour and silhouette arc.', 'Use a framework (Pixar, Hero\'s Journey, 3 acts) and mark the hinge.'],
  ['Style', 'Do you know how to tell it through fabric and cut?', 'Choose texture, cut, palette and motifs.', 'Value contrast, one accent, a repeatable motif.'],
  ['Organise', 'Do you know how to share and deliver the plan?', 'Make the plan usable by the whole team.', 'Breakdown sheets, costume plot, budget, fitting schedule.'],
];

/** His three questions for every framework stage. */
export const SR_STAGE_QUESTIONS: readonly string[] = [
  'Which one detail should the audience learn here that you will change later?',
  'What does the focal character want and hide in these scenes, and which garment shows it?',
  'If you removed the dialogue, would the garments still tell this stage?',
];

export interface SrRegionText { name: string; sub: string; evidence: string; lever: string; what: string; garment: string; scene: string }

/** His eight brain regions, in his order, with his words. */
export const SR_REGION_ORDER: readonly RegionKey[] = ['pfc', 'visual', 'face', 'amyg', 'reward', 'hippo', 'sensory', 'lang'];
export const SR_REGIONS: Readonly<Record<RegionKey, SrRegionText>> = {
  pfc: { name: 'Prefrontal cortex', sub: 'Attention, working memory, meaning', evidence: 'Strong', lever: 'Number of colours, patterns and focal points', what: 'Holds what you are tracking right now and decides what matters. Working memory is small, so every extra colour, pattern and prop competes for the same limited capacity.', garment: 'Keep distinct hues per frame low, give each frame one focal garment, and put busy patterns on characters who are not carrying the dialogue.', scene: 'Load rises with the number of characters, distinct colours and dialogue density.' },
  visual: { name: 'Visual cortex', sub: 'Edges, contrast, colour, shape', evidence: 'Strong', lever: 'Value contrast, silhouette, colour', what: 'Builds the image from edges, light-dark contrast, colour and shape. Value contrast (light vs dark) is read first and fastest; hue is read after.', garment: 'Make sure the silhouette separates from the background in grayscale before you choose hue. Contrast ratio against the set is your first check.', scene: 'Drives on the contrast of the focal garment against the location, plus colourfulness.' },
  face: { name: 'Face network (fusiform)', sub: 'Faces, expression, identity', evidence: 'Strong', lever: 'Neckline, collar and skin-tone contrast', what: 'A dedicated network reads faces and expressions. In dialogue scenes the audience is mostly reading faces, so anything near the face either helps or competes.', garment: 'In talk-heavy scenes keep patterns and bright accents away from the collar; let the garment frame the face with enough tonal contrast against skin.', scene: 'Drives on dialogue density, a small cast and garment-to-skin contrast.' },
  amyg: { name: 'Amygdala', sub: 'Emotional salience, threat, arousal', evidence: 'Strong (salience) · Weak (specific colours)', lever: 'Sharp silhouettes, abrupt contrast, warm saturated accents', what: 'Tags what is emotionally significant and speeds up memory for arousing moments. Sharp angles and sudden contrast tend to read as alert; specific colours alone carry weak, culture-dependent effects.', garment: 'Use structure, hard edges and one saturated accent when the scene needs alertness. Save it: if everything is alarming, nothing is.', scene: 'Drives on tension, red or warm saturated colour, and angular, structured silhouettes.' },
  reward: { name: 'Reward system (dopamine)', sub: 'Surprise, payoff, anticipation', evidence: 'Moderate', lever: 'Reveals, payoffs, planted details', what: 'Dopamine circuits respond to prediction errors: a surprise or a payoff to something the audience learned to expect. Emotionally charged moments are remembered better.', garment: 'Plant a detail, repeat it, then change or remove it at the hinge. The payoff only lands if the audience first learned the pattern.', scene: 'Drives on new looks, hinge or ending scenes, and tension.' },
  hippo: { name: 'Hippocampus', sub: 'Memory, recognition, context', evidence: 'Moderate', lever: 'Motifs and repeated details', what: 'Binds a character to a memory trace. Repeated, simple signatures (a scarf, a colour, a button) make characters recognisable and make later changes meaningful.', garment: 'Choose one or two recurring signatures per character and keep them consistent until the story wants them to change.', scene: 'Drives on how often the scene\'s motifs recur elsewhere in the film.' },
  sensory: { name: 'Sensory / motor cortex', sub: 'Touch, movement, embodiment', evidence: 'Debated', lever: 'Texture, fabric movement', what: 'Seeing texture and movement can evoke a sense of touch and motion. The claim that a "mirror system" drives empathy is debated, so treat it as an embodied-viewing heuristic, not a proven mechanism.', garment: 'Let fabric move and show its weight in action scenes; use rough textures for hardship and smooth ones for control.', scene: 'Drives on action level and the average texture of the garments.' },
  lang: { name: 'Language areas', sub: 'Dialogue, comprehension', evidence: 'Strong', lever: 'Keep visual noise away from dialogue', what: 'Listening to dialogue uses language networks while the eyes keep working. When both compete, the audience misses one of them.', garment: 'In dialogue-heavy scenes reduce visual competition: simpler pattern, calmer accents, a clear face frame.', scene: 'Drives on dialogue density and number of speakers on screen.' },
};

/** His formulas, as he states them beside each region's number. */
export const SR_FORMULA: Readonly<Record<RegionKey, string>> = {
  pfc: '35% distinct hues · 25% people on screen · 25% dialogue load · 15% texture',
  visual: '45% focal contrast vs set · 30% saturation · 25% distinct hues',
  face: '50% dialogue load · 30% few faces · 20% garment-to-skin contrast',
  amyg: '55% tension · 25% red/warm accent · 20% angular silhouette',
  reward: '50% change from previous scene · 30% hinge or ending · 20% tension',
  hippo: 'Share of the scene\'s garment motifs seen in other scenes',
  sensory: '50% physical action · 50% fabric texture',
  lang: 'Dialogue load × a small bonus for more speakers',
};

/** Where each region sits on his brain drawing: [x, y, radius]. */
export const SR_BRAIN_POS: Readonly<Record<RegionKey, readonly [number, number, number]>> = {
  pfc: [120, 125, 42], visual: [430, 170, 44], face: [375, 262, 28], amyg: [275, 228, 22],
  reward: [235, 160, 26], hippo: [335, 200, 22], sensory: [260, 75, 32], lang: [190, 215, 32],
};

export interface SrLaw { id: string; name: string; evidence: string; region: RegionKey; line: string; body: string; doIt: string; avoid: string }

/** His psychology laws. The ids are the ones the engine's checks name. */
export const SR_LAWS: readonly SrLaw[] = [
  { id: 'hick', name: 'Hick\'s law · colour count', evidence: 'Strong', region: 'pfc', line: 'More choices take longer to process.', body: 'Every extra hue, pattern or accessory in the frame is another thing to decide about. Keep a frame to about four distinct hues.', doIt: 'Reduce supporting characters to neutrals or tone-on-tone.', avoid: 'Give each character a different bright colour.' },
  { id: 'hierarchy', name: 'Visual hierarchy', evidence: 'Strong', region: 'visual', line: 'The eye reads the most contrasting thing first.', body: 'One focal garment per frame. Contrast, saturation and accent decide who is read first.', doIt: 'Give the focal character the strongest value contrast and the only accent.', avoid: 'Let a background extra wear the brightest colour.' },
  { id: 'load', name: 'Cognitive load', evidence: 'Strong', region: 'pfc', line: 'Working memory holds only a few items at once.', body: 'In dense dialogue the audience is already busy. Quiet garments leave capacity for the lines.', doIt: 'Simplify prints and layers in talk-heavy scenes.', avoid: 'Add busy patterns near the face during long exchanges.' },
  { id: 'weight', name: 'Visual weight', evidence: 'Moderate', region: 'visual', line: 'Dark, saturated and large shapes feel heavier.', body: 'An oversized dark coat reads heavy and withdrawn; a light fitted shirt reads exposed.', doIt: 'Use weight to show status or burden.', avoid: 'Put the heaviest shape on the character who should feel light.' },
  { id: 'space', name: 'Negative space', evidence: 'Moderate', region: 'visual', line: 'Empty space gives a subject room to be read.', body: 'A single figure in a plain set reads as isolated. A crowded set needs a cleaner silhouette.', doIt: 'Choose silhouette with the set in mind.', avoid: 'Put a busy look in a busy room.' },
  { id: 'align', name: 'Alignment & continuity', evidence: 'Moderate', region: 'hippo', line: 'Repeated structure makes a world feel designed.', body: 'Keep one construction logic for a group (uniform cut, shared trim) so changes stand out.', doIt: 'Vary one thing at a time.', avoid: 'Change cut, colour and fabric at once for no story reason.' },
  { id: 'contrast', name: 'Contrast distribution', evidence: 'Strong', region: 'visual', line: 'Where the contrast sits is where the eye goes.', body: 'Put the highest contrast where the story is: face, hands, the object that matters.', doIt: 'Check the frame in grayscale.', avoid: 'Spend the contrast budget on a wall or prop.' },
  { id: 'balance', name: 'Colour balance', evidence: 'Moderate', region: 'visual', line: 'Dominant, secondary and accent in about 60-30-10.', body: 'Frames feel resolved when one colour dominates and an accent is rare.', doIt: 'Make the set, the garment and the accent play different roles.', avoid: 'Use three equal colours.' },
  { id: 'rhythm', name: 'Rhythm & repetition', evidence: 'Moderate', region: 'hippo', line: 'Repeat, then break the pattern.', body: 'A planted detail repeated across scenes becomes a signal; the break is the payoff.', doIt: 'Plant a detail at least twice before changing it.', avoid: 'Introduce and remove a detail in the same scene.' },
  { id: 'social', name: 'Crowd & social proof', evidence: 'Moderate', region: 'amyg', line: 'People read groups as one and individuals as different.', body: 'Uniform the crowd so the hero is the one who is not uniform.', doIt: 'Differentiate the hero by value, accent or silhouette.', avoid: 'Dress the hero exactly like the crowd unless blending in is the point.' },
  { id: 'genre', name: 'Genre familiarity (Jakob)', evidence: 'Moderate', region: 'hippo', line: 'People expect things to work like others they know.', body: 'Genre sets a vocabulary: war reads olive and grey, romance reads warm. Break it on purpose.', doIt: 'Establish the genre palette in Act I.', avoid: 'Break the vocabulary before the audience has learned it.' },
];

/** His five costume levers, and the brain region each aims at. */
export const SR_LEVERS: readonly { lever: string; region: RegionKey }[] = [
  { lever: 'Colour', region: 'visual' }, { lever: 'Silhouette', region: 'amyg' }, { lever: 'Texture', region: 'sensory' },
  { lever: 'Accent / detail', region: 'reward' }, { lever: 'Contrast', region: 'visual' },
];

/** His intent × lever matrix: for each scene intent, one line per lever, in SR_LEVERS order. */
export const SR_MATRIX: Readonly<Record<IntentKey, readonly string[]>> = {
  establish: ['Neutral, true to period', 'Standard shapes', 'Honest fabric', 'One planted detail', 'Moderate'],
  threat: ['Cool, desaturated', 'Sharper lines', 'Harder surfaces', 'Detail goes missing', 'Rising'],
  intimacy: ['Warm neutrals', 'Soft, loose', 'Soft, tactile', 'Small private detail', 'Low'],
  confrontation: ['Opposed hues', 'Structured vs fluid', 'Contrasting textures', 'Rival accents', 'High'],
  loss: ['Drained, tonal', 'Heavy, withdrawn', 'Worn, plain', 'Accent removed', 'Low'],
  reveal: ['One new colour', 'Altered silhouette', 'Changed surface', 'Planted detail paid off', 'Spike'],
  action: ['Readable at speed', 'Clean outline', 'Moves with the body', 'Minimal', 'High'],
  resolution: ['Settled palette', 'Relaxed shape', 'Comfortable', 'Echo of Scene 1', 'Moderate'],
};

/** His colour meanings: [colour, common Western read, in India, designer's note]. */
export const SR_COLOUR_MEANING: readonly (readonly [string, string, string, string])[] = [
  ['Red', 'Danger, passion, anger, power', 'Auspicious, marriage, strength; also danger', 'Amygdala arousal is real; the meaning is cultural.'],
  ['White', 'Purity, clinical, peace', 'Mourning and widowhood in many communities', 'Treat as high-risk in grief scenes for Indian audiences.'],
  ['Black', 'Death, authority, formal', 'Protection from evil eye (small accents); mourning in some regions', 'Context decides.'],
  ['Yellow', 'Caution, optimism', 'Turmeric, harvest, auspicious rites', 'Warmth in India more than warning.'],
  ['Green', 'Nature, envy, calm', 'Fertility, harvest, Islamic associations', 'Not neutral in political settings.'],
  ['Blue', 'Trust, sadness, cold', 'Krishna, protection; calm', 'Cool reads similarly, with divine undertones.'],
  ['Saffron', 'Rarely used in the West', 'Religious, ascetic, political', 'Handle with care in any political scene.'],
  ['Purple', 'Royalty, mystery', 'Less traditional; modern luxury', 'Weak shared meaning.'],
];

/** His story formats, by the story shape each belongs to. */
export const SR_FORMATS: Readonly<Record<ShapeKey, readonly string[]>> = {
  transformation: ['Rags to riches', 'Coming of age', 'Redemption', 'Makeover', 'Origin story', 'Hero\'s journey', 'Awakening'],
  descent: ['Tragedy', 'Rise and fall', 'Corruption', 'Decay', 'Downfall', 'Cautionary tale', 'Slow burn collapse'],
  mystery: ['Whodunit', 'Thriller', 'Noir', 'Heist', 'Conspiracy', 'Slow reveal', 'Unreliable narrator'],
  journey: ['Road story', 'Quest', 'Voyage and return', 'Odyssey', 'Pilgrimage', 'Chase', 'Escape'],
  conflict: ['Rivalry', 'War story', 'Courtroom', 'Underdog', 'David vs Goliath', 'Duel', 'Showdown'],
  timeshape: ['Flashback', 'Parallel lives', 'Nonlinear', 'Time loop', 'Frame story', 'Two timelines', 'Anthology'],
  cause: ['Domino effect', 'Butterfly effect', 'Consequence', 'Revenge', 'Fate and choice', 'Mistake escalates'],
  legacy: ['Family saga', 'Generational', 'Memory piece', 'Elegy', 'Love and loss', 'Homecoming', 'Slice of life'],
};

/** His costume strategy for each story shape. */
export const SR_FORMAT_STRATEGY: Readonly<Record<ShapeKey, string>> = {
  transformation: 'Start restrained and true-to-type. Let one colour or silhouette arrive after the turn and stay.',
  descent: 'Begin full, then remove colour, structure and detail scene by scene.',
  mystery: 'Keep the palette tonal so one planted detail can carry a clue. Spend colour only on the reveal.',
  journey: 'Use the journey stages as costume layers; wear and weather show distance.',
  conflict: 'Give each side its own palette and silhouette, then let them bleed at the end.',
  timeshape: 'Give each timeline its own palette so the viewer always knows where they are.',
  cause: 'Plant small, quiet details early. They must be easy to miss and impossible to forget.',
  legacy: 'Reuse fabrics and motifs across generations; show time through softening, not change.',
};

const smooth = (t: number, a: number, b: number): number => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

/**
 * The SHAPE of each story family, 0–1 over the film, as he draws it in the Library's small chart beside
 * a format ("typical colour-intensity arc"). A drawing of a family, not a figure about this film: the
 * film's own target and actual arcs come from the API (FilmAnalysis).
 */
export const SR_SHAPE_CURVE: Readonly<Record<ShapeKey, (t: number) => number>> = {
  transformation: (t) => 0.1 + 0.8 * smooth(t, 0.4, 0.8),
  descent: (t) => 0.85 - 0.7 * t,
  mystery: (t) => 0.15 + 0.1 * Math.sin(t * 9) + (t > 0.75 ? 0.5 : 0),
  journey: (t) => 0.45 + 0.3 * Math.sin(t * Math.PI * 3),
  conflict: (t) => 0.2 + 0.65 * Math.pow(t, 1.4),
  timeshape: (t) => 0.3 + 0.4 * (Math.floor(t * 6) % 2),
  cause: (t) => 0.12 + 0.75 * Math.pow(t, 3),
  legacy: (t) => 0.6 - 0.3 * t,
};

/** His silhouette words for the concept map. */
export const SR_SILHOUETTE_READ: Readonly<Record<string, string>> = {
  structured: 'authority and control', fitted: 'precision and exposure', flowing: 'motion and openness', oversized: 'shelter, weight or withdrawal',
};

/** His colours for drawing (charts, the brain, the figures). The page's own colours. */
export const SR_COLOUR = {
  ink: '#1f1b2e', white: '#ffffff', mut: '#7a7590', line: '#ece9f3', shade: '#f7f6fb', shade2: '#efedf7',
  pri: '#4a3a8a', och: '#b9822a', ok: '#2f8f6b', bad: '#c2415a', teal: '#2a8f8a', faint: '#a8a3b8',
  heatHigh: '#c2415a', heatMid: '#b9822a', heatLow: '#7a8aa8',
  brainFill: '#f7f6fb', brainEdge: '#d6d1e6', brainFold: '#e4e0ef', hollow: '#9a96ab', dashed: '#d6d1e6',
  hair: '#2a2630', heat: '#ff2d6f', shadow: '#00000033', texture: '#000000', unset: '#e8e5f0',
  /** His default accent when an accent is switched on before a colour is chosen. */
  accentDefault: '#b9822a',
} as const;

export const heatColour = (v: number): string => (v >= 66 ? SR_COLOUR.heatHigh : v >= 40 ? SR_COLOUR.heatMid : SR_COLOUR.heatLow);

/** A tint of a colour, lighter or darker by `d` (−1…1 of lightness): for drawing the figures' legs and the set's floor. */
export function shadeHex(hex: string, d: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  const mx = Math.max(r, g, b) / 255; const mn = Math.min(r, g, b) / 255; const l = (mx + mn) / 2;
  let s = 0; let hh = 0;
  if (mx !== mn) {
    const dd = mx - mn; s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
    const R = r / 255; const G = g / 255; const B = b / 255;
    hh = mx === R ? (G - B) / dd + (G < B ? 6 : 0) : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4; hh *= 60;
  }
  const L = Math.max(0.03, Math.min(0.97, l + d));
  const k = (m: number): number => (m + hh / 30) % 12;
  const a = s * Math.min(L, 1 - L);
  const f = (m: number): number => L - a * Math.max(-1, Math.min(k(m) - 3, Math.min(9 - k(m), 1)));
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** Relative luminance (for choosing a readable label colour on a swatch; not a figure the page reports). */
export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const lin = (v: number): number => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** His seven tabs, in his order. A plain module, so the server page can read a tab from the address. */
export type SrTab = 'overview' | 'frameworks' | 'brain' | 'scene' | 'garment' | 'map' | 'library';
export const SR_TABS: readonly (readonly [SrTab, string])[] = [
  ['overview', 'Overview'], ['frameworks', 'Frameworks'], ['brain', 'Brain map'], ['scene', 'Scene analysis'],
  ['garment', 'Garment strategy'], ['map', 'Concept map'], ['library', 'Library'],
];
export const srTabOf = (v: string | null): SrTab => SR_TABS.find(([k]) => k === v)?.[0] ?? 'overview';
