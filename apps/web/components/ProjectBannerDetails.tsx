'use client';

/**
 * THE BANNER'S BROWSER-KEPT HALF (preview36 layer 27 `projectBanner`).
 *
 * The production's stored facts arrive as `children` from the server. What a
 * production has no column for yet — its logline, language, setting, shoot
 * dates, release, producer, season and episodes, budgets and fees, and the
 * house's banner picture — is read here from `project:<id>:details` in this
 * browser and shown under its own caption, so a reader can tell the two apart.
 */
import Link from 'next/link';
import { useState } from 'react';

import { PROJECT_COLLECTIONS, feeWithGst, rupees, type ProjectDetails } from '../lib/project-preview';
import { useRecord } from '../lib/use-record';
import { initials } from './Monogram';
import { RecordNote } from './RecordNote';
import { ServerImage } from './ServerMedia';
import { hrefFor } from '../lib/entities';

export function ProjectBannerDetails({ projectId, title, cover, typeLabel, houseName, children }: {
  projectId: string;
  title: string;
  cover: string | null;
  typeLabel: string | null;
  houseName: string | null;
  children: React.ReactNode;
}): React.ReactElement {
  const { state, value: d } = useRecord<ProjectDetails>(projectId, PROJECT_COLLECTIONS.details, {});
  const series = d.season !== undefined && d.season !== '' || d.episodes !== undefined && d.episodes !== '';
  const kept: [string, string][] = [];
  const add = (label: string, v: string | null | undefined): void => { if (v !== null && v !== undefined && v.trim() !== '') kept.push([label, v.trim()]); };
  add('Language', d.language);
  add('Setting', d.setting);
  if (series) add('Episodes', [d.season ? `Season ${d.season}` : null, d.episodes ? `${d.episodes} episodes` : null, d.runtime ?? null].filter(Boolean).join(' · '));
  add('Shoot', d.shootStart ? `${d.shootStart} → ${d.shootEnd ?? '…'}` : null);
  add('Release', d.release);
  add('Producer', d.producer);
  add('Movie budget', rupees(d.movieBudget));
  add('Designer fee', rupees(d.designerFee) === null ? null : `${rupees(d.designerFee)}${d.designerFeeExclGst === true ? ' + GST' : ''}`);
  add('Team fee', rupees(d.teamFee) === null ? null : `${rupees(d.teamFee)}${d.teamFeeExclGst === true ? ' + GST' : ''}`);

  return (
    <div className="prj__banner-in">
      {state === 'ready' && d.bannerFileId !== undefined && d.bannerFileId !== '' ? (
        <ServerImage fileId={d.bannerFileId} alt="" className="prj__banner-art" quiet />
      ) : null}
      <div className="prj__poster">
        {cover === null ? <span className="prj__poster-blank" aria-hidden="true">{initials(title)}</span> : <img src={cover} alt="" />}
      </div>
      <div className="prj__head">
        <div className="prj__tags">
          {typeLabel === null ? null : <span className="prj__tag">{typeLabel}</span>}
          {houseName === null ? <span className="prj__tag is-quiet">No production house set</span> : <span className="prj__tag is-quiet">{houseName}</span>}
        </div>
        {state === 'ready' && d.logline !== undefined && d.logline.trim() !== '' ? (
          <p className="prj__logline" data-testid="project-logline">{d.logline}</p>
        ) : null}
        {children}
        {state === 'ready' && kept.length > 0 ? (
          <div className="prj__kept" data-testid="project-kept">
            <dl className="prj__facts">
              {kept.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        ) : null}
        {state === 'unavailable' ? (
          <p className="tprof__muted" data-testid="preview-refused">The production’s details could not be read.</p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Scene Studio and the budget plan show the production the session is in. For
 * another one, the button switches the session first, as the breadcrumb's
 * switcher does, and says so when the switch is refused.
 *
 * `tone` is optional and defaults to the primary button every existing caller
 * draws; the Budgeting overview's cards ask for the ghost one, so a grid of
 * them does not carry a row of primary actions.
 */
export function SwitchAndOpen({ projectId, current, href, label, testid, tone = 'primary' }: {
  projectId: string;
  current: boolean;
  href: string;
  label: string;
  testid: string;
  tone?: 'primary' | 'ghost';
}): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const className = `button button--${tone} button--sm`;
  if (current) {
    return <Link className={className} href={href} data-testid={testid}>{label}</Link>;
  }
  return (
    <>
      <button
        type="button"
        className={className}
        data-testid={testid}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setFailed(false);
          void fetch('/api/projects/switch', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }),
          }).then((r) => {
            if (r.ok) window.location.assign(href);
            else { setFailed(true); setBusy(false); }
          }, () => { setFailed(true); setBusy(false); });
        }}
      >
        {busy ? 'Switching…' : label}
      </button>
      {failed ? <span className="prj__err" role="alert">Could not switch to this production. Nothing changed.</span> : null}
    </>
  );
}

/** The designer's and the team's fees, from the production's details (preview36 layer 28 "fees"). */
export function KeptFees({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: d } = useRecord<ProjectDetails>(projectId, PROJECT_COLLECTIONS.details, {});
  const designer = feeWithGst(d.designerFee, d.designerFeeExclGst, d.gstPercent);
  const team = feeWithGst(d.teamFee, d.teamFeeExclGst, d.gstPercent);
  const movie = rupees(d.movieBudget);
  return (
    <section className="prj__card" data-testid="project-fees">
      <h3 className="prj__card-title">Fees and the movie's budget</h3>
      <RecordNote state={state} />
      {state !== 'ready' ? null : designer === null && team === null && movie === null ? (
        <p className="prj__muted">None entered. Add them on the Budget tab of <Link href={hrefFor('production', projectId, { view: 'edit', query: { tab: 'budget' } })}>Edit project details</Link>.</p>
      ) : (
        <dl className="prj__mini">
          {movie === null ? null : <div><dt>Movie budget</dt><dd>{movie}</dd></div>}
          {designer === null ? null : <div><dt>Designer fee</dt><dd>{designer.fee}{designer.gst === null ? '' : ` + ${designer.gst} = ${designer.total ?? ''}`}</dd></div>}
          {team === null ? null : <div><dt>Team fee</dt><dd>{team.fee}{team.gst === null ? '' : ` + ${team.gst} = ${team.total ?? ''}`}</dd></div>}
        </dl>
      )}
    </section>
  );
}
