/**
 * WHERE THIS SCRIPT HAS GOT TO — STATE, NOT A SEQUENCE.
 *
 * ── WHY THIS IS NOT A WIZARD ──
 *
 * The obvious build is a stepper: numbered steps, one current, forward through
 * them. It would be wrong about the work. A costume director sets a palette,
 * works a character, comes back and changes the palette, and reworks — and a
 * linear stepper tells them they are going backwards while they are doing the
 * job correctly.
 *
 * So every stage is reachable at any time, in any order. What this shows is
 * which have been REACHED, and one suggestion of where somebody starting fresh
 * would usually go next. A suggestion is not a position.
 *
 * ── NOTHING IS STORED ──
 *
 * Every fact comes from a count over data that already exists. There is no
 * `current_step` column: it would be a second copy of what the tables already
 * say, and it would drift the first time somebody deleted a palette — the same
 * class of defect as a stored row id, one axis over.
 *
 * ── AND NOTHING LOCKS ──
 *
 * No stage gates another, nothing is "finalised", and no count is a target.
 * The word `finalizing` does not appear here, because nothing in this product
 * locks and a progress display is exactly where somebody would assume it does.
 * That is said on the interface rather than only in this comment.
 */
'use client';

import { useEffect, useState } from 'react';

export interface Stage {
  key: string;
  label: string;
  done: boolean;
  detail: string;
}

interface StagesResponse {
  stages: Stage[];
  /** Where somebody starting fresh would usually go. Null when all reached. */
  suggested: string | null;
  note: string;
}

/** Where each stage lives, so a stage is a place you can actually go.
 *  Exported for Home's checklist, so the two cannot send a stage to two pages. */
export const STAGE_WHERE: Record<string, { href: string; verb: string }> = {
  parsed: { href: '/scene', verb: 'Open the script' },
  analysed: { href: '/scene', verb: 'Analyse the scenes' },
  palette: { href: '/costume', verb: 'Set the palette' },
  wardrobe: { href: '/costume', verb: 'Extract the wardrobe' },
  choices: { href: '/costume', verb: 'Choose attributes' },
  images: { href: '/costume', verb: 'Generate references' },
};

export function StageBar({ scriptId, revision = 0 }: {
  scriptId: string;
  /*
   * BUMPED BY THE PARENT WHENEVER SOMETHING THIS BAR COUNTS CHANGES.
   *
   * The read used to happen once per `scriptId` and never again, so every
   * count here went stale the moment anything was edited: "Palette set 2
   * colours" immediately after saving three, "56 of 56 costumes described"
   * after a split had made it 58. Both corrected themselves on reload, which
   * is the tell — the data underneath was right the whole time and only this
   * bar was behind.
   *
   * A number that is right until you touch it and wrong afterwards is worse
   * than one that is always wrong: the first edit a stranger makes is the
   * moment the screen starts lying to them.
   *
   * A counter rather than a boolean, so two changes in a row are two reads.
   */
  revision?: number;
}): React.ReactElement | null {
  const [data, setData] = useState<StagesResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/scripts/${scriptId}/stages`)
      .then((r) => (r.ok ? r.json() as Promise<StagesResponse> : Promise.reject(new Error())))
      .then((b) => { if (live) { setData(b); setFailed(false); } })
      // A failed read is not "no progress". Same rule as everywhere else here.
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [scriptId, revision]);

  if (failed) {
    return (
      <p className="panel__detail panel__detail--warn" data-testid="stages-failed">
        Could not read where this script has got to. Nothing here is cached or
        assumed — the stages below would be a guess.
      </p>
    );
  }
  if (data === null) return null;

  return (
    <nav className="stages" data-testid="stage-bar" aria-label="Stages of this script">
      <ol className="stages__list">
        {data.stages.map((s) => {
          const where = STAGE_WHERE[s.key];
          const suggested = data.suggested === s.key;
          return (
            <li
              key={s.key}
              className={`stage${s.done ? ' stage--done' : ''}${suggested ? ' stage--next' : ''}`}
              data-testid="stage"
              data-stage={s.key}
              data-done={s.done ? 'true' : 'false'}
              data-suggested={suggested ? 'true' : 'false'}
            >
              {/*
                EVERY STAGE IS A LINK, REACHED OR NOT. Disabling the ones not
                yet done would be the wizard this deliberately is not — and it
                would block the exact move the work depends on, which is going
                back to something already done and changing it.
              */}
              <a className="stage__link" href={where?.href ?? '/costume'}>
                <span className="stage__mark" aria-hidden="true">{s.done ? '●' : '○'}</span>
                <span className="stage__label">{s.label}</span>
                {/* THE COUNT IS A FACT, not a score. `0 analysed` is a true
                    and ordinary state, so it renders like any other. */}
                <span className="stage__detail">{s.detail}</span>
              </a>
              {suggested ? (
                <span className="stage__suggested" data-testid="stage-suggested">
                  {where?.verb ?? 'next'} — suggested
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {/*
        SAID OUT LOUD. A row of dots reads as a progress bar, and a progress bar
        implies a finish and usually a gate. Neither exists here.
      */}
      <p className="stages__note" data-testid="stages-note">{data.note}</p>
    </nav>
  );
}
