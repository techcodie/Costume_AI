/**
 * THE CONTROLLED VOCABULARY A `chosen` ATTRIBUTE MAY USE.
 *
 * ── TWO VOCABULARIES, AND THE ASYMMETRY IS THE DESIGN ──
 *
 * `specified` matches against the closed hardcoded `LEXICON`. It stays closed
 * because it is matched against the WRITER's text to decide what the script
 * SAID: widening it changes what every existing garment is read as saying,
 * retroactively and silently, across every costume in the database.
 *
 * `chosen` is ours. A closed list there would mean a costume designer cannot
 * say `oxblood` or `houndstooth` — a test constraining the product, which is a
 * test that gets deleted and rightly. So it is a table, and it grows.
 *
 * ── IT GROWS BY AN AUTHORED ACT AND NEVER BY A MODEL USING A WORD ──
 *
 * `addTerm` is the only way in and it records who. The proposer's JSON schema
 * is an enum built from this table as it stands, so a word the model invents is
 * a schema violation rather than a new row. A vocabulary that grows when a
 * model uses a word is not a controlled vocabulary; it is a log of whatever the
 * model said.
 */
import type { OrgTx } from '../org-context.js';
import { ATTRIBUTE_KINDS, LEXICON, NOT_CHOOSABLE, type AttributeKind } from './attributes.js';
import { promptFor } from './garment-image.js';
import { wholeCostumePromptFor } from './costume-image.js';

/** A term, and which kind of attribute it expresses. */
export interface VocabularyTerm {
  word: string;
  kind: AttributeKind;
  /**
   * May a designer pick this as a GARMENT ATTRIBUTE, as opposed to using it as
   * a state name. False for every phrase — see `addTerm`.
   */
  choosable: boolean;
}

/** One word of a term: lowercase, digits, intra-word hyphens. */
const TERM_TOKEN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * ── WHY A CONDITION TERM MAY BE A PHRASE AND NOTHING ELSE MAY ──
 *
 * `^[a-z0-9]+(-[a-z0-9]+)*$` was applied to every kind, and its reason is
 * sound for five of them: those words are matched against text a token at a
 * time, so a term with a space is unmatchable and would sit in the vocabulary
 * looking available.
 *
 * A CONDITION STATE NAME is not matched against anything. It is compared whole,
 * against a stored `state_name`, by an equality test. So the reason does not
 * reach it — and the rule locked out `blood stage one`, which is the example
 * the condition-state design uses twice and the shape a costume department
 * actually writes. A vocabulary that cannot express its own canonical example
 * is a fixed list of thirty words wearing the word "vocabulary".
 *
 * Four is a name; five is a sentence.
 */
const MAX_PHRASE_WORDS = 4;

/** Does the bare template already contain this phrase, as a phrase? */
function templateContainsPhrase(phrase: string): boolean {
  const bare = `${promptFor('')}\n${wholeCostumePromptFor([])}`
    .toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9-]+/g, ' ');
  return ` ${bare} `.includes(` ${phrase} `);
}

/** Thrown when a term cannot be added, with the reason a person needs. */
export class VocabularyRejected extends Error {
  constructor(readonly word: string, readonly why: string) {
    super(`"${word}" cannot be added to the vocabulary: ${why}`);
  }
}

/**
 * THE WORDS THE BARE PROMPT TEMPLATES ALREADY USE.
 *
 * ── WHY THIS EXISTS, AND WHY IT IS COMPUTED RATHER THAN LISTED ──
 *
 * The enforcement test renders both templates with NO garments and asserts that
 * not one attribute word appears. That assertion is the strong mechanical form
 * the whole guarantee rests on, and it passes today only because the craft
 * language and the lexicon happen not to overlap — the craft sentences contain
 * `flat`, `natural`, `soft`, `plain`, `even` and `sharp`, and none of those is
 * among the 232 words.
 *
 * The moment the vocabulary is a table, a designer can add `plain` as a colour
 * and that assertion starts failing — in a file about the template, because of
 * an edit made somewhere else entirely.
 *
 * The template is NOT loosened for that. It is refused here instead, so the
 * failure lands where the mistake was made, at the moment it was made, with the
 * colliding word named.
 *
 * Computed FROM the templates rather than written out, because a hand-kept list
 * would be a second copy of the craft language and would drift the first time
 * anybody edited a sentence — and it would drift silently, since nothing would
 * fail until a designer happened to add the newly-introduced word.
 */
function templateWords(): ReadonlySet<string> {
  const bare = `${promptFor('')}\n${wholeCostumePromptFor([])}`;
  return new Set(
    bare
      .toLowerCase()
      .replace(/[’']/g, '')
      .split(/[^a-z0-9-]+/)
      .map((w) => w.replace(/^-+|-+$/g, ''))
      .filter((w) => w !== ''),
  );
}

/** Exported for the test that watches the guard refuse. */
export function collidesWithTemplate(word: string): boolean {
  return templateWords().has(word.toLowerCase());
}

/**
 * Every term this org may use, grouped by kind.
 *
 * ── `choosable` DECIDES WHO IS ASKING ──
 *
 * `false` returns everything, including the modifiers — `muted`, `bright`,
 * `monochrome`. That set is for CONTAINMENT: a word that may legitimately
 * appear in a prompt because the script's own text contained it.
 *
 * `true` returns only real colours, deduped by spelling. That set is for
 * CHOICE, and it is the one a picker and a proposer see. Offering a designer
 * `muted` as a colour is offering a modifier as a decision, and offering
 * `gray` beside `grey` is offering the same decision twice.
 *
 * Read at call time rather than cached: the whole point of the table is that it
 * changes, and a cache would let a proposer keep offering a vocabulary a
 * designer has since extended.
 */
export async function vocabularyFor(
  tx: OrgTx, orgId: string, options: { choosableOnly?: boolean } = {},
): Promise<Record<AttributeKind, string[]>> {
  const rows = options.choosableOnly === true
    ? await tx<{ word: string; kind: string }[]>`
        select word, kind from attribute_vocabulary
        where org_id = ${orgId}::uuid and choosable order by kind, word`
    : await tx<{ word: string; kind: string }[]>`
        select word, kind from attribute_vocabulary
        where org_id = ${orgId}::uuid order by kind, word`;
  const out = Object.fromEntries(
    ATTRIBUTE_KINDS.map((k) => [k, [] as string[]]),
  ) as Record<AttributeKind, string[]>;
  for (const row of rows) {
    const kind = row.kind as AttributeKind;
    if (ATTRIBUTE_KINDS.includes(kind)) out[kind].push(row.word);
  }
  return out;
}

/**
 * Every term with its `choosable` flag, for a route to hand to two screens.
 *
 * The flag TRAVELS rather than being applied here: the attribute picker wants
 * the choosable ones and the state-name picker wants every `condition` term,
 * phrases included. A reader that decides for both makes one of them wrong.
 */
export async function vocabularyTerms(
  tx: OrgTx, orgId: string,
): Promise<VocabularyTerm[]> {
  const rows = await tx<{ word: string; kind: string; choosable: boolean }[]>`
    select word, kind, choosable from attribute_vocabulary
    where org_id = ${orgId}::uuid order by kind, word`;
  return rows
    .filter((r) => ATTRIBUTE_KINDS.includes(r.kind as AttributeKind))
    .map((r) => ({ word: r.word, kind: r.kind as AttributeKind, choosable: r.choosable }));
}

/** Flat, for the containment test. */
export async function vocabularyWords(tx: OrgTx, orgId: string): Promise<string[]> {
  const by = await vocabularyFor(tx, orgId);
  return Object.values(by).flat();
}

/**
 * Add a term. The ONLY way a word enters the vocabulary.
 *
 * `addedBy` is required by the column, not merely by this signature: a term
 * with no author is a term that arrived by accident, which is the thing the
 * table exists to prevent.
 */
export async function addTerm(
  tx: OrgTx,
  input: { orgId: string; addedBy: string; word: string; kind: AttributeKind },
): Promise<VocabularyTerm> {
  const word = input.word.trim().toLowerCase().replace(/\s+/g, ' ');
  const tokens = word.split(' ');

  if (tokens.length > 1 && input.kind !== 'condition') {
    throw new VocabularyRejected(
      input.word,
      'a term of this kind is one lowercase word, hyphens allowed. It is matched '
      + 'against text a token at a time, so a term with a space could never be '
      + 'matched and would sit in the vocabulary looking available. Only '
      + '`condition` admits a phrase, because a state NAME is compared whole and '
      + 'never tokenised.',
    );
  }
  if (tokens.length > MAX_PHRASE_WORDS) {
    throw new VocabularyRejected(
      input.word,
      `a term is at most ${MAX_PHRASE_WORDS} words. Past that it is a description `
      + 'of a state rather than a name for one, and two people will write it two ways.',
    );
  }
  for (const token of tokens) {
    if (!TERM_TOKEN.test(token)) {
      throw new VocabularyRejected(
        input.word,
        'a term is lowercase letters, digits and hyphens, in words separated by '
        + 'single spaces.',
      );
    }
  }

  /*
   * ── THE COLLISION GUARD, ASKED THE WAY THE TERM WILL ACTUALLY BE READ ──
   *
   * A single word is compared against the template's TOKENS, because that is
   * how the containment scan finds it. A phrase never appears in that token
   * set — `blood stage one` is not a token — so asking the same question of it
   * would be a check that cannot fail, which is worse than no check. A phrase
   * is therefore compared against the template TEXT, which is how a phrase
   * would actually show up there.
   */
  const collision = tokens.length === 1
    ? (collidesWithTemplate(word) ? word : null)
    : (templateContainsPhrase(word) ? word : null);
  if (collision !== null) {
    throw new VocabularyRejected(
      collision,
      'the prompt template already uses this word as CRAFT language — how a '
      + 'garment is photographed, not what it is. Adding it would make the '
      + 'template appear to state an attribute on every garment, including ones '
      + 'the script said nothing about. Choose a different term.',
    );
  }

  /*
   * ── SET `choosable` HERE RATHER THAN LETTING THE COLUMN DEFAULT IT ──
   *
   * A phrase is a STATE NAME, never a garment attribute. An attribute reaches
   * the image prompt as a word and is checked there a word at a time; a phrase
   * is invisible to that scan, so a phrase offered in the attribute picker
   * would be the one value able to reach a prompt unchecked.
   *
   * The column defaults to true, and a default is a value written by code
   * nobody edited — which is how a fresh org came to offer `muted` as a colour.
   * So it is stated on every insert instead.
   */
  const choosable = tokens.length === 1;

  await tx`
    insert into attribute_vocabulary (org_id, word, kind, added_by, source, choosable)
    values (${input.orgId}::uuid, ${word}, ${input.kind}, ${input.addedBy}::uuid,
            'designer', ${choosable})
    on conflict (org_id, word) do nothing`;
  return { word, kind: input.kind, choosable };
}

/**
 * Copy the hardcoded lexicon in, once, for an org that has none.
 *
 * A COPY, NOT A LINK. The table diverging upwards is the point of the table;
 * re-seeding an org that already has terms would be a second source of truth
 * quietly reasserting itself over a designer's edits.
 *
 * Words that collide with the template are SKIPPED and counted rather than
 * inserted. None do today — checked by the test — but seeding past the guard
 * would put the vocabulary in exactly the state `addTerm` refuses to create.
 */
export async function seedVocabulary(
  tx: OrgTx, input: { orgId: string; addedBy: string },
): Promise<{ inserted: number; skippedForCollision: string[] }> {
  const [existing] = await tx<{ n: string }[]>`
    select count(*)::text as n from attribute_vocabulary where org_id = ${input.orgId}::uuid`;
  if (Number(existing?.n ?? 0) > 0) return { inserted: 0, skippedForCollision: [] };

  const collides = templateWords();
  const skippedForCollision: string[] = [];
  const rows: { word: string; kind: AttributeKind }[] = [];
  const seen = new Set<string>();
  for (const kind of ATTRIBUTE_KINDS) {
    for (const word of LEXICON[kind]) {
      if (collides.has(word)) { skippedForCollision.push(word); continue; }
      // The unique index is per (org, word), so a word appearing under two
      // kinds must be resolved here rather than left to the insert to drop —
      // silently dropping would make which kind wins depend on iteration order.
      if (seen.has(word)) continue;
      seen.add(word);
      rows.push({ word, kind });
    }
  }
  /*
   * ONE STATEMENT, NOT 236.
   *
   * It was a loop, and a loop is 236 round trips inside the request that
   * triggers the first seed — slow enough to time out a browser fetch, which
   * is how it was found: a palette save that worked against a warm org and
   * failed against a fresh one.
   */
  if (rows.length > 0) {
    await tx`
      insert into attribute_vocabulary ${tx(
        rows.map((r) => ({
          org_id: input.orgId, word: r.word, kind: r.kind,
          added_by: input.addedBy, source: 'seed',
          /*
           * THE SEED IS WHERE THE LEAK WAS. Migration 0038 cleaned the rows
           * that existed; without this every new org re-introduced them,
           * because the column defaults to true. Found by the picker's test
           * offering `muted` on a fresh database.
           */
          choosable: !NOT_CHOOSABLE.has(r.word),
        })) as never,
      )}
      on conflict (org_id, word) do nothing`;
  }
  return { inserted: rows.length, skippedForCollision };
}
