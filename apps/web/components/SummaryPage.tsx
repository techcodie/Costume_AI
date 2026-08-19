/**
 * The production summary, rendered.
 *
 * ── EVERY LINE IS CHECKABLE, AND THAT IS THE WHOLE VALUE ──
 *
 * Scenes, characters, locations, pages, eighths, INT/EXT, DAY/NIGHT are
 * counting, and the parser counts them exactly. There is no model-written prose
 * on this page and there must not be: a summary's worth is that a producer can
 * take any figure to the script and check it. See design/README.md, claim 3.
 *
 * ── TWO RULES THIS COMPONENT EXISTS TO ENFORCE ──
 *
 * 1. A COUNT WITH NO EVIDENCE RENDERS AS UNKNOWN, NEVER 0. `null` never
 *    reaches a number formatter here; it takes a different branch with a
 *    reason beside it. Zero is a claim — it says somebody looked and found
 *    none — and this codebase has three separate findings about making it by
 *    accident.
 * 2. ANYTHING THE MODEL CONTRIBUTED IS VISUALLY DISTINCT AND SAYS SO. It is
 *    fenced into its own block at the bottom, in its own style, under a
 *    heading that names it. Nothing above that block came from a provider.
 */
import type { ProductionSummary } from '../lib/api';

/** A figure with no evidence behind it. Never rendered as a number. */
function Unknown({ why }: { why: string }): React.ReactElement {
  return (
    <span className="summary__unknown" title={why}>
      UNKNOWN
      <span className="summary__why">{why}</span>
    </span>
  );
}

function Figure({
  label, value, unit, why, note,
}: {
  label: string;
  value: number | null;
  unit?: string;
  /** Required when value can be null — the reason ships with the absence. */
  why?: string;
  note?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="summary__figure">
      <dt>{label}</dt>
      <dd>
        {value === null
          ? <Unknown why={why ?? 'nothing has measured this'} />
          : <>{value.toLocaleString('en-IN')}{unit === undefined ? '' : ` ${unit}`}</>}
      </dd>
      {note === undefined ? null : <dd className="summary__note">{note}</dd>}
    </div>
  );
}

/** `26` -> `3 2/8`. The industry unit, not a decimal. */
function eighths(total: number): string {
  const pages = Math.floor(total / 8);
  const rest = total % 8;
  if (pages === 0) return `${rest}/8`;
  return rest === 0 ? `${pages}` : `${pages} ${rest}/8`;
}

export function SummaryPage({ summary: s }: { summary: ProductionSummary }): React.ReactElement {
  const a = s.analysis;
  return (
    <section className="summary" data-testid="summary">
      {/*
        WHICH DOCUMENT THIS DESCRIBES, before any figure.
        A raw parse and an edited breakdown are different documents, and a
        producer reading "112 scenes" is entitled to know whether a person has
        moved any of them.
      */}
      <p className="summary__provenance" data-testid="summary-provenance">
        {s.breakdown.source === 'parse' ? (
          <>Counted from the <b>parse</b>. No edits have been applied.</>
        ) : (
          <>
            Counted from the <b>current breakdown</b> — {s.breakdown.operations} edit
            {s.breakdown.operations === 1 ? '' : 's'} applied
            {s.breakdown.merged > 0 ? `, ${s.breakdown.merged} merged` : ''}
            {s.breakdown.added > 0 ? `, ${s.breakdown.added} added by you` : ''}
            {s.breakdown.approved > 0 ? `, ${s.breakdown.approved} approved` : ''}.
          </>
        )}
        {s.breakdown.conflicts > 0 ? (
          <span className="summary__conflict">
            {' '}{s.breakdown.conflicts} edit{s.breakdown.conflicts === 1 ? '' : 's'} could
            not be applied to this parse.
          </span>
        ) : null}
      </p>

      <dl className="summary__grid">
        <Figure
          label="Scenes"
          value={s.scenes.total}
          note={s.scenes.omitted > 0 ? (
            /* An OMITTED slot is a locked number that survives a cut. Not a
               scene anybody shoots, and not nothing. */
            <>plus {s.scenes.omitted} omitted slot{s.scenes.omitted === 1 ? '' : 's'}, not shot</>
          ) : undefined}
        />
        <Figure
          label="Speaking cast"
          value={s.cast.speaking}
          note={<>from the parser roster · non-speaking presence is not detected</>}
        />
        <Figure
          label="Premises"
          value={s.locations.premises}
          note={s.locations.suspectedAliases.length > 0 ? (
            <span className="summary__review">
              {s.locations.suspectedAliases.length} may be the same place under different
              names. Review below.
            </span>
          ) : undefined}
        />
        <Figure
          label="Setups"
          value={s.locations.setups}
          note={<>INT/EXT × location · {s.locations.bothIntAndExt} shot both inside and out</>}
        />
        <Figure
          label="Pages"
          value={s.pages.physical}
          why="this format carries no page geometry"
          note={s.pages.printed === null
            ? <>no printed page numbers</>
            : <>printed {s.pages.printed.first}–{s.pages.printed.last}</>}
        />
        {/*
          THE HEADLINE IS THE PAGE FIGURE, not the raw eighths count.

          It rendered `717` at first, which sits in a grid beside `Pages 124`
          and reads as a bigger page count. Eighths are the unit the industry
          works in and `89 5/8` is how it is written; the raw total is what you
          divide by 8 to get there, and it is not what anybody says out loud.
        */}
        <div className="summary__figure">
          <dt>Length</dt>
          <dd>
            {s.eighths.total === null
              ? <Unknown why="no scene in this breakdown carries a measured length" />
              : `${eighths(s.eighths.total)} pages`}
          </dd>
          {s.eighths.total === null ? null : (
            /* NEVER one number hiding both. An estimate presented as a
               measurement is a day of shooting nobody costed. */
            <dd className="summary__note">
              {s.eighths.total} eighths ·{' '}
              <b>{eighths(s.eighths.measured)} measured</b>
              {s.eighths.estimated > 0 ? <>, {eighths(s.eighths.estimated)} estimated</> : null}
              {s.eighths.unmeasurable > 0
                ? <>, {eighths(s.eighths.unmeasurable)} unmeasurable</> : null}
              {s.eighths.unknown > 0 ? <>, {s.eighths.unknown} scenes with none</> : null}
            </dd>
          )}
        </div>
        <Figure label="Interior" value={s.intExt.int} note={<>{s.intExt.ext} exterior{s.intExt.other > 0 ? `, ${s.intExt.other} neither` : ''}</>} />
        <Figure
          label="Day"
          value={s.timeOfDay.day}
          note={(
            /* `none` is a real answer on a spec script and must not be folded
               into `other` — 107 of 112 on one real script. */
            <>
              {s.timeOfDay.night} night
              {s.timeOfDay.other > 0 ? `, ${s.timeOfDay.other} other` : ''}
              {s.timeOfDay.none > 0 ? `, ${s.timeOfDay.none} state none` : ''}
            </>
          )}
        />
        <Figure
          label="Costumes"
          value={s.costumes.total}
          note={(
            <>
              {s.costumes.principal} principal, {s.costumes.supporting} supporting,{' '}
              {s.costumes.incidental} incidental · from the cast structure
            </>
          )}
        />
        {/*
          SONGS ARE TAGGED, NOT DETECTED.

          No standard convention exists for marking a musical number, and every
          breakdown tool in the industry treats Music as one of ~13 manual
          categories — a person highlights a span and picks one. So this is a
          count of what somebody tagged, and UNKNOWN until somebody has. Zero
          would claim a search happened.
        */}
        <Figure
          label="Songs"
          value={s.songs.count}
          why={s.songs.reason}
          note={s.songs.count === null ? undefined : <>tagged by you · nothing detected</>}
        />
      </dl>

      {/*
        SHOOT TIME — the only figure here that needs a number from OUTSIDE the
        script, which is why it is its own block rather than a Figure in the
        list. Everything in that list is counting; this is counting times a rate
        somebody entered, and a reader is entitled to see which is which.
      */}
      <div className="summary__shoot" data-testid="summary-shoot">
        <h3>Shooting days</h3>
        {s.shootTime.cannotEstimate !== null ? (
          <p className="summary__cannot" data-testid="shoot-cannot-estimate">
            <b>CANNOT ESTIMATE.</b> {s.shootTime.cannotEstimate}
          </p>
        ) : (
          <>
            <p data-testid="shoot-total">
              <b>{s.shootTime.totals.days} days</b> at {s.shootTime.pagesPerDay} pages a day,
              across {s.scenes.total - s.shootTime.totals.unestimated
                - s.shootTime.totals.flagged} scenes.
            </p>
            {/*
              FLAGGED DAYS ARE NOT IN THE TOTAL ABOVE. Eighths measure page, not
              time, and a song is the case where those come apart hardest — one
              line of script, minutes of screen time, and a shoot day nothing on
              the page predicts.
            */}
            {s.shootTime.totals.flagged > 0 ? (
              <p className="summary__flagged" data-testid="shoot-flagged">
                <b>Plus {s.shootTime.totals.flaggedDays} days across{' '}
                  {s.shootTime.totals.flagged} scenes tagged as musical numbers</b>, counted
                separately and almost certainly TOO LOW. Eighths measure page, not time: a song
                is often one line of script and two to three minutes of screen time, with
                playback and choreography no page count predicts.
              </p>
            ) : null}
            {s.shootTime.totals.unestimated > 0 ? (
              <p data-testid="shoot-unestimated">
                {s.shootTime.totals.unestimated} scene
                {s.shootTime.totals.unestimated === 1 ? ' has' : 's have'} no estimate at all —
                added to the breakdown rather than parsed, so there is no length to multiply.
                Not zero.
              </p>
            ) : null}

            <table className="summary__places">
              <thead>
                <tr><th>Set</th><th>Scenes</th><th>Days</th><th>Shooting location</th></tr>
              </thead>
              <tbody>
                {s.shootTime.byPremises.map((place) => (
                  <tr key={place.premises} data-testid="shoot-place">
                    <td>{place.premises}</td>
                    <td>{place.scenes}</td>
                    <td>{place.days ?? '—'}</td>
                    {/*
                      NEVER DERIVED. A slugline names a SET; which real place it
                      is shot at is a production decision that appears nowhere in
                      the screenplay. The column exists so somebody can fill it,
                      and says so rather than sitting blank.
                    */}
                    <td className="summary__unset" data-testid="shoot-location">not set</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="summary__note">
              The set is from the slugline. The shooting location is a production decision and
              is not in the script — nothing here guesses one.
            </p>

            {/*
              PER SCENE. A 1st AD schedules from this, not from the total — and
              it was computed, returned by the API, and absent from the client
              type, so nothing could render it. See docs/reachability.md.
            */}
            <details className="summary__scenes" data-testid="shoot-per-scene">
              <summary>Every scene, longest first</summary>
              <table className="summary__places">
                <thead>
                  <tr><th>Scene</th><th>Eighths</th><th>Days</th><th></th></tr>
                </thead>
                <tbody>
                  {[...s.shootTime.scenes]
                    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1))
                    .map((scene) => (
                      <tr
                        key={scene.key}
                        data-testid="shoot-scene-row"
                        data-unreliable={scene.unreliable ? 'true' : 'false'}
                      >
                        <td>{scene.slug}</td>
                        <td>
                          {scene.eighths === null ? '—' : `${scene.eighths}/8`}
                          {scene.eighthsSource === null ? '' : ` ${scene.eighthsSource}`}
                        </td>
                        <td>{scene.days ?? '—'}</td>
                        {/* The reason travels with the absence or the flag,
                            never a bare dash. */}
                        <td className="summary__unset">{scene.reason ?? ''}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </div>

      {s.locations.suspectedAliases.length > 0 ? (
        <div className="summary__aliases" data-testid="summary-aliases">
          <h3>Locations that may be the same place</h3>
          <p>
            The premises count above is an <b>overcount</b> if any of these are one
            place. Nothing is merged — deciding needs somebody who has read the
            script, and a rule that guessed would merge two real locations on one
            script and split one on the next.
          </p>
          <ul>
            {s.locations.suspectedAliases.map((alias) => (
              <li key={alias.premises.join('|')} data-rarity={alias.rarity}>
                <span className="summary__alias-pair">{alias.premises.join('  ·  ')}</span>
                <span className="summary__alias-why">
                  share {alias.sharedTokens.join(' ')} — used by {alias.rarity} premises
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/*
        THE ONLY MODEL-DERIVED BLOCK ON THE PAGE, fenced and labelled.
        Everything above is counting. This is provenance for the mood and
        costume-brief metadata, and it is styled so it cannot be mistaken for a
        count.
      */}
      <div className="summary__model" data-testid="summary-model">
        <h3>What a model contributed</h3>
        <p>
          Nothing above this line. Scenes, cast, locations, pages, length,
          INT/EXT and time of day are counted by the parser.
        </p>
        <p className="summary__model-figures">
          {a.scenesAnalysed === 0 ? (
            <>No scene has been analysed. Mood and costume briefs are absent, not empty.</>
          ) : (
            <>
              <b>{a.scenesAnalysed} of {a.scenesTotal}</b> scenes carry a mood tag and a
              costume brief, from {a.providers.join(', ')} · prompt {a.promptVersions.join(', ')}
            </>
          )}
        </p>
        {a.fake ? (
          <p className="summary__warn">⚠ FAKE PROVIDER — none of that was written by a model.</p>
        ) : null}
        {a.mixedPrompts ? (
          <p className="summary__warn">⚠ Mixed prompt versions across scenes.</p>
        ) : null}
        {a.staleParser ? (
          <p className="summary__warn">
            ⚠ Generated against parser {a.parserVersions.join(', ')}; {a.currentParserVersion} is
            running now. Boundaries may have moved.
          </p>
        ) : null}
      </div>
    </section>
  );
}
