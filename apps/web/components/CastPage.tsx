/**
 * THE ROSTER, WITH THE CUES BEHIND IT.
 *
 * `character_aliases` was written on every parse from the beginning and read by
 * nothing. persist.ts says the rows exist so "a human needs to audit a merge
 * later" — and there was nowhere to do it. This is that surface.
 *
 * Why it matters: alias resolution is one of exactly TWO jobs the LLM is
 * allowed here, and the parser's roster is what corrects it. Thirteen invented
 * characters once reached a budget because a model's free text defined the
 * cast; keying on the parser admitted none. The cues below are what made that
 * checkable, and until now they were only checkable with psql.
 */
'use client';

import { Why } from './Why';

export interface CastMember {
  /** Null when this draft names somebody the project roster does not. */
  id: string | null;
  name: string;
  normalized: string;
  sceneCount: number | null;
  speakingSceneCount: number | null;
  fromCastInput: boolean;
  /**
   * THE CUES PRINTED IN THIS DRAFT, and the reason this page exists.
   *
   * Separate from `aliases` below, which is what the PROJECT asserts about a
   * character across every draft — parser, model or person. One is a fact
   * about the page in front of you; the other is a claim about the project.
   * Rendering them as one list is how a model's guess starts looking like
   * something the parser read.
   */
  cues: string[];
  aliases: string[];
  sources: string[];
}

export function CastPage({ cast, editable }: {
  cast: CastMember[];
  editable: boolean;
}): React.ReactElement {
  return (
    <section className="panel" data-testid="cast-page">
      <div className="panel__eyebrow panel__eyebrow--phrase">Speaking roster · from the parser</div>
      <h2 className="panel__headline">Who the parser found, and the cues it saw</h2>
      <p className="panel__detail">
        Every name here comes from a character cue printed above dialogue — not from a model.
      </p>
      <Why>
        The cues are shown so a merge can be checked: two spellings of one person should share
        a row, and two people should never.
      </Why>
      {/*
        WHICH DOCUMENT THIS IS, said out loud.

        This page listed every character in the PROJECT under a header naming
        one file — 55 rows for a script with 27 speaking parts, because a
        second screenplay shared the project. Saying the scope is now the
        surest way a reader catches it if it ever slips again.
      */}
      <p className="panel__detail" data-testid="cast-scope">
        This draft only: the counts are scenes in <b>this</b> draft.
      </p>
      <Why>A character from another script in this project is not on this list.</Why>

      {!editable ? (
        <>
          <p className="panel__detail panel__detail--warn" data-testid="cast-not-editable">
            Nothing on this page can be corrected yet.
          </p>
          <Why>
            It is here to be read — a screen that looked like it accepted corrections and dropped
            them would be worse than one that says it does not.
          </Why>
        </>
      ) : null}

      {cast.length === 0 ? (
        <p className="panel__detail" data-testid="cast-empty">
          No cast recorded for this project.
        </p>
      ) : (
        <div className="table-scroll"><table className="summary__places" data-testid="cast-table">
          <thead>
            <tr>
              <th>Name</th><th>Speaking scenes</th><th>Scenes</th>
              <th>Cues · this draft</th><th>Project aliases</th>
            </tr>
          </thead>
          <tbody>
            {cast.map((member) => (
              /* Key on the normalized cue, not the row id: a character this
                 draft names but the project roster does not has no id, and two
                 of them would collide on `null`. */
              <tr key={member.normalized} data-testid="cast-row">
                <td>
                  {member.name}
                  {/* A name the PRODUCTION typed in is a different fact from one
                      the parser read off the page, and it should not look the same. */}
                  {member.fromCastInput ? (
                    <span className="history__ref"> · from the cast list you entered</span>
                  ) : null}
                </td>
                <td>{member.speakingSceneCount ?? '—'}</td>
                <td>{member.sceneCount ?? '—'}</td>
                <td data-testid="cast-cues">
                  {member.cues.length === 0 ? (
                    <span className="summary__unset">none</span>
                  ) : member.cues.join(' · ')}
                </td>
                <td data-testid="cast-aliases">
                  {member.aliases.length === 0 ? (
                    <span className="summary__unset">none recorded</span>
                  ) : member.aliases.join(' · ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      <p className="summary__note">A cue is the literal text above a line of dialogue.</p>
      <Why>
        Where one person is printed two ways, both appear here against one name — that grouping
        is the parser&apos;s, and it is what a model is never allowed to decide.
      </Why>
    </section>
  );
}

export interface MoodSummary {
  scenes: number;
  analysed: number;
  declined: number;
  assigned: number;
  notAnalysed: number;
  byTag: { tag: string; scenes: number }[];
}

/**
 * MOOD, IN THREE STATES.
 *
 * `pnpm moods` and the blind labeller were CLI-only, so nobody but a developer
 * could assess mood quality — and mood is model output rendered to users.
 *
 * DECLINED IS NOT "NO MOOD". It is the model looking and saying none of the
 * seven apply, which is the right answer on about a quarter of real scenes.
 * Folding it into "not analysed" would read as a failure rather than an answer,
 * which is why the schema keeps them apart and why this page does too.
 */
export function MoodPage({ moods }: { moods: MoodSummary }): React.ReactElement {
  return (
    <section className="panel" data-testid="mood-page">
      <div className="panel__eyebrow">MOOD · MODEL OUTPUT</div>
      <h2 className="panel__headline">What the model assigned, and what it declined</h2>

      <div className="table-scroll"><table className="summary__places" data-testid="mood-figures">
        <tbody>
          <tr><td>Scenes</td><td data-testid="mood-scenes">{moods.scenes}</td></tr>
          <tr><td>Given a mood</td><td data-testid="mood-assigned">{moods.assigned}</td></tr>
          <tr><td>Declined</td><td data-testid="mood-declined">{moods.declined}</td></tr>
          <tr>
            <td>Not analysed</td>
            <td data-testid="mood-not-analysed">{moods.notAnalysed}</td>
          </tr>
        </tbody>
      </table>
      </div>

      <p className="panel__detail"><b>Declined is an answer, not a gap.</b></p>
      <Why>
        It means the model read the scene and said none of the seven moods apply — the correct
        response to an empty scene or an omitted slot, and about a quarter of real scenes.{' '}
        <b>Not analysed</b> is the different fact that nobody has asked yet.
      </Why>

      {moods.byTag.length > 0 ? (
        <div className="table-scroll"><table className="summary__places" data-testid="mood-table">
          <thead><tr><th>Mood</th><th>Scenes</th></tr></thead>
          <tbody>
            {moods.byTag.map((row) => (
              <tr key={row.tag}><td>{row.tag}</td><td>{row.scenes}</td></tr>
            ))}
          </tbody>
        </table>
        </div>
      ) : (
        <p className="panel__detail" data-testid="mood-none">
          No moods assigned yet. Run the analysis from Scene Studio — the cost is shown before
          the button.
        </p>
      )}
    </section>
  );
}
