/**
 * Parse a script and persist the whole breakdown, or persist none of it.
 *
 * ONE TRANSACTION. A half-inserted script is worse than a failed one: the user
 * sees a script row that says "ready", opens it, and finds forty scenes of a
 * hundred and thirty — with no way to tell that from a script that genuinely
 * has forty. Every downstream number is then wrong and looks fine. A failed
 * upload is annoying; a silently truncated breakdown is a costume director
 * building a budget on it.
 *
 * The parse itself runs BEFORE the transaction opens. It is CPU work with no
 * database involvement, and holding a connection — and a row lock — for the
 * duration would be a pool exhaustion waiting for a 900-page input.
 */
import {
  ParseError, parseScreenplay, readHeadingHints, type ClassifiedLine, type HeadingHints, type ParseResult, type Scene,
} from '@costume/screenplay-parser';

import type { OrgTx } from './org-context.js';
import { recordParseEvent } from './history/events.js';
import { recordedMime, scriptSource, type ScriptSource } from './script-source.js';

/**
 * Initial spacing between scenes. WIDE.
 *
 * 1000, not 1. Fractional ordering halves the gap on every insert between the
 * same pair, and `numeric(30,15)` is spent after about fifty halvings — at
 * which point the whole script has to be rewritten to make room. Starting at 1
 * would put the very first "add a scene here" ten insertions from a rebalance.
 * Starting at 1000 means the first insertion has a whole unit to work with and
 * the rebalance path is somewhere a normal user never goes.
 *
 * It costs nothing: the column holds 15 integer digits.
 */
export const ORDER_KEY_SPACING = 1000;

/**
 * Page ceiling. A feature is 90–130 pages; a bound series or a novel is not a
 * script and parsing it produces a breakdown nobody wants.
 *
 * Set HERE rather than left unbounded, because parse-errors.ts promises the
 * user a limit exists — "this document is longer than we parse in one piece" —
 * and a message describing a state that cannot occur is a lie in the UI and a
 * dead branch in the code. 400 is generous enough for a double episode.
 */
export const MAX_PAGES = 400;

/**
 * The parse every upload and re-parse runs, REFUSING a document past the page ceiling rather than cutting it there.
 *
 * The parser's PDF reader stops at `maxPages` and still reports `truncated: false`, so handing it MAX_PAGES made a
 * 450-page PDF a confident breakdown of its first 400 pages: 392 of 444 scenes, no warning (docs/big-files.md). A
 * text, Fountain or Final Draft file it reads whole whatever `maxPages` says. So it reads ONE page past the ceiling,
 * and a page count past it is TOO_MANY_PAGES, the 413 parse-errors.ts words and the web explains. A text file with no
 * form feeds and no page furniture is ONE page to the parser however long it is (ParseResult `pageCount`), so this
 * never refuses one; there is no byte limit on a script either.
 *
 * The bytes go through scriptSource (script-source.ts) first, so the upload, the preview and the re-parse share one
 * door: a Word document becomes its text, and a file with no text the parser can read is refused before any parse. A
 * Word document's pages reach the parser as the form feeds docx-script.ts writes, so the ceiling counts them as it
 * counts a text file's; no test here covers a Word document past it.
 */
export async function parseWithinCeiling(
  bytes: Uint8Array,
  options: { password?: string | undefined; headingHints?: HeadingHints | undefined },
): Promise<ParseResult> {
  return parseSourceWithinCeiling(scriptSource(bytes), options);
}

/** parseWithinCeiling for a file scriptSource has already read, so the upload can record what it found (recordedMime). */
export async function parseSourceWithinCeiling(
  source: ScriptSource,
  options: { password?: string | undefined; headingHints?: HeadingHints | undefined },
): Promise<ParseResult> {
  const result = await parseScreenplay(source.input, {
    diagnostics: false,
    maxPages: MAX_PAGES + 1,
    ...source.options,
    ...(options.password === undefined ? {} : { password: options.password }),
    ...(options.headingHints === undefined ? {} : { headingHints: options.headingHints }),
  });
  if (result.pageCount > MAX_PAGES) {
    throw new ParseError('TOO_MANY_PAGES', `The document has more than ${MAX_PAGES} pages.`);
  }
  return result;
}

/**
 * `scripts.heading_hints` as the parser takes it: undefined for a script parsed without hints. A value that no longer
 * reads THROWS: dropped, the re-parse would replace a whole breakdown with an empty one and look like it had worked.
 */
export function storedHeadingHints(value: unknown): HeadingHints | undefined {
  if (value === null || value === undefined) return undefined;
  const hints = readHeadingHints(value);
  if (hints === null) throw new Error('scripts.heading_hints cannot be read, so the script was not re-parsed');
  return hints;
}

/** An upload already parsed, before the transaction that stores it opened (heading-hints.ts). */
export type PreparedParse =
  | { source: ScriptSource; result: ParseResult; hints: HeadingHints | null }
  /** The parse failed. The upload reports it where it always has. */
  | { error: unknown };

export interface PersistedScript {
  scriptId: string;
  sceneCount: number;
  characterCount: number;
  warningCount: number;
}

/**
 * Parse bytes and write the result.
 *
 * `tx` already carries the org context — that is the only kind of handle a
 * route can obtain — so nothing below writes an org filter by hand, and every
 * INSERT is checked against the policy on the way in.
 */
export async function parseAndPersist(
  tx: OrgTx,
  input: {
    orgId: string;
    projectId: string;
    storageKey: string;
    filename: string | null;
    mime: string | null;
    bytes: Uint8Array;
    /**
     * Digest of the FILE AS UPLOADED, verified against storage by the route.
     *
     * NOT `ParseResult.sourceHash`, which hashes the EXTRACTED TEXT. The two
     * are different identities and conflating them broke de-duplication in both
     * directions: the lookup by file digest never matched, so the same file
     * re-parsed every time, and the insert then collided on the unique index
     * because two rows carried the same text hash — a 500 on the second upload
     * of a file the user had every right to send again.
     *
     * The column means "which file is this", and a file is its bytes.
     */
    sha256: string;
    password?: string | undefined;
    /** Who uploaded it. Null under the dev login shim, which has no real user. */
    createdBy?: string | null | undefined;
    /** The parse of these same bytes, when it has already run. Absent, it runs here. */
    prepared?: PreparedParse | undefined;
  },
): Promise<{ result: ParseResult; persisted: PersistedScript }> {
  // Outside the transaction's control flow but inside its lifetime: a ParseError
  // thrown here propagates out of the callback and the transaction rolls back,
  // which is exactly the "nothing lands" property.
  //
  // The file is looked at first: a Word document becomes its text, and a file
  // with no text the parser can read is refused rather than parsed as nothing.
  // Then the parse, under the page ceiling: past MAX_PAGES it is refused, never cut.
  const { prepared } = input;
  if (prepared !== undefined && 'error' in prepared) throw prepared.error;
  const source = prepared?.source ?? scriptSource(input.bytes);
  const result = prepared?.result ?? await parseSourceWithinCeiling(source, { password: input.password });
  const hints = prepared?.hints ?? null;

  const [script] = await tx<{ id: string }[]>`
    insert into scripts (
      org_id, project_id, filename, mime, byte_size, sha256, storage_key,
      source_format, parser_version, normalized_text, parse_profile, revision,
      parse_stats, page_count, scene_count, truncated, warnings, heading_hints, status
    ) values (
      ${input.orgId}::uuid, ${input.projectId}::uuid, ${input.filename}, ${recordedMime(source, input.mime)},
      ${input.bytes.byteLength}, ${input.sha256.toLowerCase()}, ${input.storageKey},
      ${result.sourceFormat}, ${result.parserVersion}, ${result.normalizedText},
      ${tx.json(result.profile as never)},
      ${result.revision === undefined ? null : tx.json(result.revision as never)},
      ${tx.json({
        ...result.stats,
        // The parser's hash of the EXTRACTED TEXT, kept beside the file digest
        // rather than instead of it. Useful and distinct: two different PDF
        // exports of one script have different file digests and the same text
        // hash, which is how a re-export is recognised later.
        extractedTextHash: result.sourceHash,
      } as never)},
      ${result.pageCount}, ${result.scenes.length}, ${result.truncated},
      ${tx.json(result.warnings as never)},
      ${hints === null ? null : tx.json(hints as never)},
      'ready'
    ) returning id`;
  const scriptId = script?.id;
  if (scriptId === undefined) throw new Error('script insert returned no id');

  await insertScenes(tx, {
    orgId: input.orgId,
    projectId: input.projectId,
    scriptId,
    result,
    lines: result.lines,
    carry: new Map(),
  });

  /*
   * THE FIRST ENTRY IN THIS SCRIPT'S HISTORY, written here so a re-parse is
   * not the only parse anybody can see. `null` on both `before` fields is the
   * fact that nothing came before — the CHECK ties that to kind 'parse', so
   * the two cannot drift.
   */
  await recordParseEvent(tx, {
    orgId: input.orgId,
    projectId: input.projectId,
    scriptId,
    parserVersionBefore: null,
    parserVersionAfter: result.parserVersion,
    sceneCountBefore: null,
    sceneCountAfter: result.scenes.length,
    outcome: {},
    createdBy: input.createdBy ?? null,
  });

  return {
    result,
    persisted: {
      scriptId,
      sceneCount: result.scenes.length,
      characterCount: result.characters.length,
      warningCount: result.warnings.length,
    },
  };
}

/**
 * Write the roster and the scenes. Shared by the first parse and by a RE-PARSE.
 *
 * `carry` is how a re-parse preserves user edits: keyed on the index of the new
 * scene, holding the `status` of whichever old scene it
 * matched. Empty on a first parse, and the code path is identical either way —
 * deliberately, so the preservation logic cannot rot in a branch nobody
 * exercises. See reparse.ts for the match order.
 */
export async function insertScenes(
  tx: OrgTx,
  args: {
    orgId: string;
    projectId: string;
    scriptId: string;
    result: ParseResult;
    lines: ClassifiedLine[];
    carry: Map<number, { status: string }>;
  },
): Promise<void> {
  const { result, scriptId } = args;
  const input = { orgId: args.orgId, projectId: args.projectId };

  // ── characters, project-wide ──
  //
  // The roster is per PROJECT, not per script: draft 4 of the same film shares
  // its cast with draft 3, and a costume file follows the character across
  // drafts. ON CONFLICT keeps the existing row and refreshes the counts.
  const characterIdByNormalized = new Map<string, string>();
  for (const entry of result.characters) {
    const [row] = await tx<{ id: string }[]>`
      insert into characters (
        org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count
      ) values (
        ${input.orgId}::uuid, ${input.projectId}::uuid, ${entry.normalized},
        ${entry.cues[0] ?? entry.normalized}, ${entry.sceneCount}, ${entry.speakingSceneCount}
      )
      on conflict (project_id, normalized) do update set
        scene_count = excluded.scene_count,
        speaking_scene_count = excluded.speaking_scene_count
      returning id`;
    if (row !== undefined) characterIdByNormalized.set(entry.normalized, row.id);

    // Every printed spelling is recorded as an alias. NOT alias RESOLUTION —
    // that is the LLM's job and must not leak in here. These are the literal
    // cues the parser saw, which is what a human needs to audit a merge later.
    for (const cue of entry.cues) {
      await tx`
        insert into character_aliases (org_id, character_id, alias, source)
        values (${input.orgId}::uuid, ${row?.id ?? ''}::uuid, ${cue}, 'parser')
        on conflict (character_id, alias) do nothing`;
    }
  }

  // ── scenes ──
  /*
   * WHETHER THIS FORMAT MEASURES BLANK LINES AT ALL. A PDF's are recovered from
   * its baseline gaps, a text or Fountain file's from its blank runs; a Final
   * Draft file has paragraphs with no blank lines between them, so its lines
   * all carry `blankBefore: 0` — a constant, which is not a measurement, and
   * storing it would tell the reader the script prints with no spacing.
   */
  const measuresBlankLines = result.sourceFormat !== 'fdx';
  for (const [index, scene] of result.scenes.entries()) {
    const sceneId = await insertScene(
      tx, input, scriptId, index, scene, args.lines, args.carry.get(index) ?? null, measuresBlankLines,
    );
    for (const character of scene.characters) {
      const characterId = characterIdByNormalized.get(character.normalized);
      /*
       * LOUD, NOT SKIPPED — and this one is an invariant, not a lookup.
       *
       * `characterIdByNormalized` is built from `result.characters`, the
       * parser's own roster, a few lines above. A scene character absent from
       * it means the parser emitted a cue it did not put in its own cast, and
       * the previous `continue` dropped that link silently: the character
       * simply would not appear in the scene, on a screen whose whole value is
       * that the cast is complete.
       *
       * Counted rather than thrown would be the wrong remedy here. A counter
       * is for a condition that legitimately happens; this one cannot happen
       * unless the parser is inconsistent with itself, and a run that continues
       * past that produces a breakdown nobody should act on.
       */
      if (characterId === undefined) {
        throw new Error(
          `scene character "${character.normalized}" is not in the parser's own roster `
          + '— the breakdown would be missing a cast link, silently',
        );
      }
      // joint_cues is written here, never left to its default (0238): the
      // parser omits `jointCues` when it split no joint cue, and that absence
      // is the empty list, said explicitly.
      await tx`
        insert into scene_characters (
          org_id, scene_id, character_id, cue, speaking, physically_present,
          extensions, line_count, first_line_index, joint_cues, source
        ) values (
          ${input.orgId}::uuid, ${sceneId}::uuid, ${characterId}::uuid, ${character.cue},
          ${character.speaking}, ${character.physicallyPresent},
          ${tx.array(character.extensions)}, ${character.lineCount},
          ${character.firstLineIndex}, ${tx.array(character.jointCues ?? [])}::text[], 'parser'
        )
        on conflict (scene_id, character_id) do nothing`;
    }
  }

}

async function insertScene(
  tx: OrgTx,
  input: { orgId: string; projectId: string },
  scriptId: string,
  index: number,
  scene: Scene,
  lines: ClassifiedLine[],
  /** Edits carried from the scene this one matched on a re-parse. */
  carried: { status: string } | null,
  /** False for a format whose lines carry no blank-line measurement (fdx). */
  measuresBlankLines: boolean,
): Promise<string> {
  /**
   * The parser's own classification for this scene's lines, kept.
   *
   * `body` is left-trimmed text with no structure, and a screenplay's meaning
   * is carried by typography — a cue, a parenthetical, dialogue and action are
   * distinguished by position on the page, not by their words. Re-deriving that
   * in the UI would be guessing at screenplay structure, which is the one thing
   * this codebase does not do.
   *
   * The slugline is dropped: it is the heading, not the body, and it is already
   * stored as `slug`. Page furniture goes too — printed by the page, not
   * written by the author, and nobody reads it.
   */
  const bodyElements = lines
    .slice(scene.lineStart, scene.lineEnd + 1)
    .filter((l) => l.type !== 'slugline' && l.type !== 'page_furniture' && l.text.trim() !== '')
    /*
     * THE PAGE TRAVELS WITH THE LINE.
     *
     * `PositionedLine.page` is the parser's own 1-based page number, and this
     * mapping used to discard it. Nothing downstream could then say where
     * inside a scene a page ends — a scene carries `pageStart`/`pageEnd`, which
     * is the range, not the break.
     *
     * That mattered the moment anything wanted to render the script paginated:
     * the only alternatives were CSS overflow or recomputing lines-per-page in
     * a second place, and a second page model disagrees with the eighths the
     * first one produced. One field, carried, removes the choice.
     *
     * THE SPACING AND THE DUAL COLUMNS TRAVEL TOO (23 November 2026), for the
     * same reason: a screen that reads the script as pages needs them, and the
     * only alternative is guessing. `blankBefore` is the parser's own count of
     * blank lines above the line, from the page's geometry — without it two
     * action paragraphs read as one. `column` and `dual` are the parser's
     * dual-dialogue block: stored in reading order, a PDF's two simultaneous
     * speeches interleave line by line, and only the block id lets a reader set
     * them side by side again. Both are layout inputs; neither moves a page
     * break, a scene boundary or a cue. The dual fields are written only on dual
     * lines; `blankBefore` on every line of a format that measures it.
     */
    .map((l) => ({
      type: l.type,
      text: l.text,
      page: l.page,
      ...(measuresBlankLines ? { blankBefore: l.blankBefore } : {}),
      ...(l.dualGroupId !== null && l.column !== null ? { column: l.column, dual: l.dualGroupId } : {}),
    }));

  const [row] = await tx<{ id: string }[]>`
    insert into scenes (
      org_id, project_id, script_id, scene_index, order_key, display_number,
      fingerprint, slug_fingerprint, slug_occurrence, slug, int_ext,
      location_parts, location_raw, time_of_day, time_of_day_raw, time_of_day_inherited,
      intercut_with, scene_kind, omitted, revision_marked,
      page_start, page_start_offset, page_end, page_end_offset,
      printed_page_start, printed_page_end,
      eighths, eighths_source, body, body_elements, char_start, char_end,
      boundary_rule_id, confidence, status
    ) values (
      ${input.orgId}::uuid, ${input.projectId}::uuid, ${scriptId}::uuid,
      ${scene.index}, ${(index + 1) * ORDER_KEY_SPACING}, ${scene.displayNumber},
      ${scene.fingerprint}, ${scene.slugFingerprint}, ${scene.slugOccurrence},
      ${scene.slug}, ${scene.intExt},
      ${tx.array(scene.locationParts)}, ${scene.locationRaw},
      ${scene.timeOfDay}, ${scene.timeOfDayRaw}, ${scene.timeOfDayInherited},
      ${tx.array(scene.intercutWith)}, ${scene.sceneKind}, ${scene.omitted},
      ${scene.revisionMarked},
      ${scene.pageStart}, ${scene.pageStartOffset}, ${scene.pageEnd}, ${scene.pageEndOffset},
      ${scene.printedPageStart}, ${scene.printedPageEnd},
      ${scene.eighths}, ${scene.eighthsSource}, ${scene.body},
      ${tx.json(bodyElements as never)},
      ${scene.charStart}, ${scene.charEnd},
      ${scene.boundaryRuleId}, ${scene.confidence},
      ${carried?.status ?? 'draft'}
    ) returning id`;
  const id = row?.id;
  if (id === undefined) throw new Error(`scene insert returned no id (index ${index})`);
  return id;
}
