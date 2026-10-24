/**
 * ══ THE STUDIO CANNOT OFFER A VALUE THE API WOULD SILENTLY REWRITE ══
 *
 * Six closed sets describe an embroidery design — style, density, stitch
 * length, thickness, garment and placement preset. Each is written down TWICE:
 * once in `apps/web/lib/embroidery.ts` and `apps/web/lib/garment-assets.ts`,
 * where it becomes the controls a designer touches, and again in
 * `apps/api/src/routes/costumes.ts`, where it decides what may be stored.
 *
 * Both files SAY they are kept in step. `EMBROIDERY_GARMENTS` carries
 * "Kept in step with `GARMENT_ASSET_KEYS` in the web client", and
 * `GARMENT_ASSET_KEYS` carries the same promise back. Nothing checked it. The
 * API cannot import from the web app, so the promise was the whole mechanism.
 *
 * ── WHY THIS DRIFT IS SILENT, WHICH IS WHAT MAKES IT WORTH A GUARD ──
 *
 * `normalizeEmbroidery` reads every one of these through `oneOf`:
 *
 *     oneOf(input['garment'], EMBROIDERY_GARMENTS, 'tshirt')
 *
 * `oneOf` does not REFUSE an unknown value. It returns the fallback. So a
 * seventh garment added to the studio and not to the API is not a 400 anybody
 * would notice — it is a 200. The design saves, the panel says "Saved to this
 * costume.", and reopening the costume shows the crest on a t-shirt. That is
 * precisely the shape this repo keeps paying for: a write that reports success
 * and stores something nobody chose.
 *
 * The other direction is quieter still. A value the API permits and the studio
 * cannot render reaches `PITCH[settings.density]` as `undefined`, and the
 * arithmetic below it turns the whole stitch plan to NaN — a blank preview with
 * no error, for a costume that loaded cleanly.
 *
 * ── WHAT THIS PROVES, AND WHAT IT DOES NOT ──
 *
 * It reads the API's source text. That is the honest level: the web suite
 * cannot import a Fastify route module, and the alternative — a third
 * hand-written copy of all six lists in this file — is one more list to keep in
 * step and drifts exactly like the second. So the only lists anybody maintains
 * are the two real ones, and this compares them.
 *
 * It does NOT prove the database agrees. `config` is jsonb with no CHECK on
 * these fields, so the API list is the last word on what can be stored, and
 * there is no third place to compare against. `garment_type` on
 * `measurement_specifications` IS constrained in SQL and is a different,
 * three-way problem — see the note at the foot of this file.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { GAUGE, PITCH, PLACEMENT_PRESETS, SPAN, STYLE_OPTIONS } from '../lib/embroidery';
import { GARMENT_ASSET_KEYS } from '../lib/garment-assets';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COSTUMES_ROUTE = path.join(HERE, '..', '..', 'api', 'src', 'routes', 'costumes.ts');

/**
 * The route's source with comments removed.
 *
 * The prose above each list quotes the values it governs, so a scan over the
 * raw file would read a comment as a vocabulary. Stripping first means every
 * literal this file matches is one the compiler sees.
 */
function apiSource(): string {
  return readFileSync(COSTUMES_ROUTE, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

/**
 * The values one `as const` array permits, read from the definition.
 *
 * Returns null when the const is not there in that shape — deliberately
 * distinct from "there and empty", because the two want opposite reactions and
 * a guard that conflated them would pass over a rename.
 */
function apiVocabulary(source: string, name: string): string[] | null {
  const declaration = new RegExp(`const ${name} = \\[([^\\]]*)\\] as const;`).exec(source);
  if (declaration === null) return null;
  /* Postgres's own escape for a quote inside a literal, and TypeScript's too.
     No value contains one today; unescaping costs nothing against the day one
     does. */
  return [...(declaration[1] ?? '').matchAll(/'((?:[^']|'')*)'/g)]
    .map((m) => (m[1] ?? '').replace(/''/g, "'"));
}

/**
 * The fallback `normalizeEmbroidery` substitutes for an unrecognised value.
 *
 * Read rather than assumed, because a fallback outside its own list would be a
 * value every write silently stores and no control can display.
 */
function apiFallback(source: string, name: string): string | null {
  const call = new RegExp(`oneOf\\(\\s*[^,]+,\\s*${name},\\s*'([^']*)'`).exec(source);
  return call?.[1] ?? null;
}

interface Vocabulary {
  /** The const in `costumes.ts`. */
  api: string;
  /** Where the studio's copy lives, for a failure message that names a file. */
  web: string;
  values: readonly string[];
}

const VOCABULARIES: readonly Vocabulary[] = [
  { api: 'EMBROIDERY_STYLES', web: 'STYLE_OPTIONS (lib/embroidery.ts)', values: STYLE_OPTIONS.map((s) => s.key) },
  /* `Record<Density, number>` — the type makes the key set exhaustive, so these
     ARE the densities rather than a list that happens to sit beside them. */
  { api: 'EMBROIDERY_DENSITIES', web: 'PITCH (lib/embroidery.ts)', values: Object.keys(PITCH) },
  { api: 'EMBROIDERY_LENGTHS', web: 'SPAN (lib/embroidery.ts)', values: Object.keys(SPAN) },
  { api: 'EMBROIDERY_THICKNESSES', web: 'GAUGE (lib/embroidery.ts)', values: Object.keys(GAUGE) },
  { api: 'EMBROIDERY_GARMENTS', web: 'GARMENT_ASSET_KEYS (lib/garment-assets.ts)', values: GARMENT_ASSET_KEYS },
  { api: 'EMBROIDERY_PLACEMENTS', web: 'PLACEMENT_PRESETS (lib/embroidery.ts)', values: PLACEMENT_PRESETS.map((p) => p.key) },
];

test.describe('the studio and the API name the same embroidery vocabularies', () => {
  for (const vocabulary of VOCABULARIES) {
    test(`${vocabulary.api} agrees with ${vocabulary.web.split(' ')[0]}`, () => {
      const source = apiSource();
      const permitted = apiVocabulary(source, vocabulary.api);

      /*
       * THE PREMISE, FIRST. Everything below is true of `[]`, so a renamed or
       * restructured const would make this file pass while comparing nothing —
       * the vacuous green this repo has been bitten by more than once.
       */
      expect(
        permitted,
        `${vocabulary.api} is no longer declared as \`const ${vocabulary.api} = [...] as const;\` `
        + `in apps/api/src/routes/costumes.ts. This guard has stopped guarding: every `
        + `assertion below is satisfied by having read nothing. Point it at the new `
        + `declaration, or — if the vocabulary is now derived from somewhere both sides `
        + `share — delete this case rather than leaving it passing over a shape it was `
        + `not written for.`,
      ).not.toBeNull();

      const api = [...(permitted ?? [])].sort();
      const web = [...vocabulary.values].sort();

      expect(api.length, `${vocabulary.api} read as empty — see the message above`)
        .toBeGreaterThan(0);
      expect(web.length, `${vocabulary.web} is empty, so the studio offers no choice at all`)
        .toBeGreaterThan(0);

      /*
       * Compared as SETS. The order of `PLACEMENT_PRESETS` is the order the
       * controls appear in, which is a design decision the API has no opinion
       * about — asserting it here would fail on a harmless reordering and teach
       * nobody anything.
       */
      const offeredButNotStorable = web.filter((v) => !api.includes(v));
      expect(
        offeredButNotStorable,
        `${vocabulary.web} offers ${offeredButNotStorable.join(', ')}, which `
        + `${vocabulary.api} does not permit. \`oneOf\` does not refuse it — it returns the `
        + `fallback — so choosing it saves with a 200, the panel says "Saved to this `
        + `costume.", and reopening the costume shows something the designer did not `
        + `choose. Add it to ${vocabulary.api} in apps/api/src/routes/costumes.ts.`,
      ).toEqual([]);

      const storableButNotOffered = api.filter((v) => !web.includes(v));
      expect(
        storableButNotOffered,
        `${vocabulary.api} permits ${storableButNotOffered.join(', ')}, which the studio `
        + `cannot render. A costume already carrying one loads with no control able to `
        + `show it, and an unrecognised density or style reaches PITCH/SPAN/GAUGE as `
        + `undefined — which turns the stitch plan to NaN and previews blank, with no `
        + `error. Either offer it in ${vocabulary.web} or drop it from ${vocabulary.api}.`,
      ).toEqual([]);

      /*
       * THE FALLBACK IS ONE OF THE VALUES IT FALLS BACK TO.
       *
       * Its own list is where it has to be a member: a fallback outside it is
       * stored by every write that trips it and displayed by no control, which
       * is the defect above with nothing left to compare against.
       */
      const fallback = apiFallback(source, vocabulary.api);
      expect(
        fallback,
        `no \`oneOf(..., ${vocabulary.api}, '...')\` call found. If this field is now `
        + 'validated by refusing rather than defaulting, the two assertions above still '
        + 'hold and this one should be removed with a note saying so.',
      ).not.toBeNull();
      expect(
        api,
        `${vocabulary.api} falls back to '${fallback}', which is not one of its own `
        + 'values. Every request carrying an unrecognised value stores it, and no '
        + 'control can display it.',
      ).toContain(fallback);
    });
  }

  /**
   * `garment_type` on `measurement_specifications` is the same hazard with a
   * third copy — `GARMENT_TYPES` in `lib/garment.ts`, `GARMENT_TYPES` in
   * `routes/measurement-specs.ts`, and a CHECK added by migration 0061 — and
   * all three currently agree. It is NOT guarded here, for a reason worth
   * writing down rather than leaving as an omission: it fails LOUDLY. The API
   * reads it with `readNullableEnum`, which returns `'invalid'` and answers
   * 400, and the CHECK answers 23514. Both send somebody to the cause.
   *
   * The embroidery six are guarded because they fail silently. A guard for the
   * garment types belongs with the SQL, reading `pg_get_constraintdef` the way
   * `apps/api/test/the-check-and-the-type-agree.test.ts` already does — which
   * needs a database this suite does not have a handle on.
   */
});
