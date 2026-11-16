'use client';

/**
 * A PRODUCTION'S PROFILE TABS WHOSE DATA HAS NO TABLE YET (preview36 layers 23,
 * 27 and 28): its team and hierarchy, pinned locations, songs, brand deals,
 * merchandise plan and glossary. Each reads its collection from this browser
 * (`lib/project-preview.ts`) and says so in one line; each is edited on the
 * production's setup page, except the merchandise review and the glossary,
 * which the design edits in place.
 *
 * ── REFERENCES THAT NO LONGER RESOLVE ──
 *
 * A song or a brand deal names a scene by its breakdown key and a character by
 * its id. When the script changes so that the key names no scene, the card
 * says so — "no longer in the script" — rather than dropping the reference or
 * showing an empty field that reads as "never chosen".
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { GLOSSARY } from '../lib/glossary';
import {
  MERCH_REVIEW, MERCH_SIZES, PROJECT_COLLECTIONS, mailtoLink, mapsLink, merchPieces, merchTotal, telLink, whatsappLink,
  type BrandDeal, type MerchPlanItem, type PinnedLocation, type ProjectTerm, type Song, type TeamMember,
} from '../lib/project-preview';
import { newId, projectKey, readFile } from '../lib/preview-store';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewImage, PreviewNote, toast } from './Preview';

function EditLink({ projectId, tab, children }: { projectId: string; tab: string; children: React.ReactNode }): React.ReactElement {
  return <Link className="button button--ghost button--sm" href={`/projects/${projectId}/edit?tab=${tab}`}>{children}</Link>;
}

function Waiting(): React.ReactElement {
  return <p className="prj__muted" aria-live="polite">Reading what this browser keeps…</p>;
}

/* ── Team and hierarchy ─────────────────────────────────────────────────── */

export function ProjectTeam({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: team } = usePreviewDoc<TeamMember[]>(projectKey(projectId, PROJECT_COLLECTIONS.team), []);
  const byId = new Map(team.map((m) => [m.id, m]));
  /* Children by their manager's id. A member whose manager is not on this
     team, or who sits in a loop, is drawn as a root: everyone is shown once. */
  const kids = new Map<string, TeamMember[]>();
  for (const m of team) {
    if (m.reportsToId !== '' && byId.has(m.reportsToId) && m.reportsToId !== m.id) {
      kids.set(m.reportsToId, [...(kids.get(m.reportsToId) ?? []), m]);
    }
  }
  const drawn = new Set<string>();
  const branch = (m: TeamMember): React.ReactElement => {
    drawn.add(m.id);
    const under = (kids.get(m.id) ?? []).filter((k) => !drawn.has(k.id));
    return (
      <li key={m.id} data-testid="team-node" data-member={m.id}>
        <span className="prj__node"><b>{m.name || 'Unnamed'}</b><small>{m.role || 'No designation'}</small></span>
        {under.length === 0 ? null : <ul>{under.map(branch)}</ul>}
      </li>
    );
  };
  const roots = team.filter((m) => m.reportsToId === '' || !byId.has(m.reportsToId) || m.reportsToId === m.id);
  const tree = roots.map(branch);
  const rest = team.filter((m) => !drawn.has(m.id)).map(branch);

  return (
    <div className="prj__stack" data-testid="project-team">
      <div className="prj__row-head">
        <PreviewNote state={state} what="The team and its hierarchy" />
        <EditLink projectId={projectId} tab="team">Edit team</EditLink>
      </div>
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : team.length === 0 ? (
        <div className="prj__empty" data-testid="project-empty">
          <b>No team members yet.</b> Add everyone working on this production, with their designation,
          phone, city, dates and who they report to. That builds the hierarchy.
        </div>
      ) : (
        <div className="prj__split">
          <section className="prj__card" aria-label="Team hierarchy">
            <h3 className="prj__card-title">Team hierarchy</h3>
            <ul className="prj__tree" data-testid="team-tree">{tree}{rest}</ul>
          </section>
          <section aria-label="Team members">
            <ul className="prj__grid">
              {team.map((m) => {
                const tel = telLink(m.mobile);
                const wa = whatsappLink(m.mobile);
                const boss = m.reportsToId === '' ? undefined : byId.get(m.reportsToId);
                return (
                  <li key={m.id} className="prj__card" data-testid="team-card" data-member={m.id}>
                    <h4 className="prj__card-title">{m.name || 'Unnamed'}</h4>
                    <p className="prj__card-sub">{[m.role, m.department].filter((x) => x !== '').join(' · ') || 'No designation'}</p>
                    <ul className="prj__contact">
                      <li>{m.mobile === '' ? 'No mobile number' : m.mobile}</li>
                      {m.city === '' ? null : <li>{m.city}</li>}
                      <li>{m.from === '' ? 'Dates not set' : `${m.from} → ${m.to === '' ? '…' : m.to}`}</li>
                      {boss === undefined ? null : <li>Reports to {boss.name || 'an unnamed member'}</li>}
                    </ul>
                    <div className="prj__card-acts">
                      {tel === null ? null : <a className="button button--ghost button--sm" href={tel}>Call</a>}
                      {wa === null ? null : <a className="button button--ghost button--sm" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

/* ── Pinned locations ───────────────────────────────────────────────────── */

export function PinnedLocations({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: places } = usePreviewDoc<PinnedLocation[]>(projectKey(projectId, PROJECT_COLLECTIONS.locations), []);
  return (
    <section className="prj__stack" data-testid="project-pinned-places">
      <div className="prj__row-head">
        <h3 className="prj__h">Shooting locations</h3>
        <EditLink projectId={projectId} tab="locations">Edit locations</EditLink>
      </div>
      <PreviewNote state={state} what="Shooting locations" />
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : places.length === 0 ? (
        <p className="prj__muted">No locations pinned yet.</p>
      ) : (
        <ul className="prj__grid">
          {places.map((l) => {
            const where = l.address.trim() !== '' ? l.address : l.name;
            return (
              <li key={l.id} className="prj__card" data-testid="pinned-place" data-place={l.id}>
                <h4 className="prj__card-title">{l.name || 'Unnamed place'}</h4>
                <p className="prj__card-sub">{[l.intExt, l.scenes].filter((x) => x !== '').join(' · ') || 'No scenes noted'}</p>
                {l.address === '' ? null : <p className="prj__muted">{l.address}</p>}
                {where.trim() === '' ? null : (
                  <a className="prj__more" href={mapsLink(where)} target="_blank" rel="noopener noreferrer">Find on Google Maps</a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ── Songs ──────────────────────────────────────────────────────────────── */

function PreviewAudio({ fileId, name }: { fileId: string; name: string }): React.ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  /* The object URL holds the clip in memory until it is released. */
  useEffect(() => () => { if (url !== null) URL.revokeObjectURL(url); }, [url]);
  const load = (): void => {
    void readFile(fileId).then((blob) => {
      if (blob === null) { setMissing(true); return; }
      setUrl(URL.createObjectURL(blob));
    });
  };
  if (missing) return <p className="prj__muted">The audio is not in this browser.</p>;
  /* Loaded on request: a list of songs should not pull every MP3 into memory. */
  if (url === null) return <button type="button" className="button button--ghost button--sm" onClick={load}>Play {name}</button>;
  return <audio controls src={url} className="prj__audio" aria-label={name} />;
}

function youtubeLink(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return /(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export function ProjectSongs({ projectId, sceneLabels }: {
  projectId: string;
  /** Breakdown key → the scene's label, for the script as it is now. */
  sceneLabels: Record<string, string>;
}): React.ReactElement {
  const { state, value: songs } = usePreviewDoc<Song[]>(projectKey(projectId, PROJECT_COLLECTIONS.songs), []);
  return (
    <div className="prj__stack" data-testid="project-songs">
      <div className="prj__row-head">
        <PreviewNote state={state} what="Songs" />
        <EditLink projectId={projectId} tab="songs">Edit songs</EditLink>
      </div>
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : songs.length === 0 ? (
        <div className="prj__empty" data-testid="project-empty"><b>No songs yet.</b> Add each song with its scene, singer, choreographer, how many looks it needs, and a reference: an MP3 or a YouTube link.</div>
      ) : (
        <ul className="prj__grid">
          {songs.map((s) => {
            const yt = youtubeLink(s.youtube);
            const scene = s.sceneKey === '' ? null : sceneLabels[s.sceneKey] ?? undefined;
            return (
              <li key={s.id} className="prj__card" data-testid="project-song" data-song={s.id}>
                <h4 className="prj__card-title">{s.title || 'Untitled song'}</h4>
                <p className="prj__card-sub">
                  {scene === null ? 'No scene chosen' : scene === undefined ? 'Its scene is no longer in the script' : scene}
                  {s.singer === '' ? '' : ` · ${s.singer}`}
                </p>
                <dl className="prj__mini">
                  {s.choreographer === '' ? null : <div><dt>Choreographer</dt><dd>{s.choreographer}</dd></div>}
                  {s.looks === '' ? null : <div><dt>Looks</dt><dd>{s.looks}</dd></div>}
                </dl>
                {s.audioFileId === '' ? null : <PreviewAudio fileId={s.audioFileId} name={s.audioName || 'the reference'} />}
                {yt === null ? null : <a className="prj__more" href={yt} target="_blank" rel="noopener noreferrer">Watch the reference on YouTube</a>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ── Brand deals ────────────────────────────────────────────────────────── */

export function ProjectBrands({ projectId, sceneLabels, characterNames }: {
  projectId: string;
  sceneLabels: Record<string, string>;
  characterNames: Record<string, string>;
}): React.ReactElement {
  const { state, value: deals } = usePreviewDoc<BrandDeal[]>(projectKey(projectId, PROJECT_COLLECTIONS.brands), []);
  const signed = deals.filter((d) => d.status === 'Signed').length;
  return (
    <div className="prj__stack" data-testid="project-brands">
      <div className="prj__row-head">
        <PreviewNote state={state} what="Brand deals" />
        <EditLink projectId={projectId} tab="brands">Edit brand deals</EditLink>
      </div>
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : deals.length === 0 ? (
        <div className="prj__empty" data-testid="project-empty"><b>No brand deals yet.</b> For each deal note the brand, the product, who uses it, the scene and the line that carries it.</div>
      ) : (
        <>
          <p className="prj__muted" data-testid="brands-summary">{deals.length} deal{deals.length === 1 ? '' : 's'} · {signed} signed</p>
          <ul className="prj__grid">
            {deals.map((d) => {
              const scene = d.sceneKey === '' ? null : sceneLabels[d.sceneKey] ?? undefined;
              const who = d.characterId === '' ? null : characterNames[d.characterId] ?? undefined;
              const tel = telLink(d.phone);
              const wa = whatsappLink(d.phone);
              const mail = mailtoLink(d.email);
              const value = Number.parseFloat(d.value);
              return (
                <li key={d.id} className="prj__card" data-testid="project-brand" data-deal={d.id}>
                  {d.imageFileId === '' ? null : <PreviewImage fileId={d.imageFileId} alt={`Reference for ${d.brand || 'the deal'}`} className="prj__ref" />}
                  <div className="prj__tags">
                    {d.product === '' ? null : <span className="prj__tag">{d.product}</span>}
                    <span className={`prj__tag${d.status === 'Signed' ? ' is-good' : ' is-quiet'}`}>{d.status}</span>
                  </div>
                  <h4 className="prj__card-title">{d.brand || 'Unnamed brand'}</h4>
                  <p className="prj__card-sub">{[d.dealType, Number.isFinite(value) && value > 0 ? `₹${value.toLocaleString('en-IN')}` : ''].filter((x) => x !== '').join(' · ') || 'No deal type or value'}</p>
                  <ul className="prj__contact">
                    {who === null ? null : <li>{who === undefined ? 'Its character is no longer in this production' : `Used by ${who}`}</li>}
                    {scene === null ? null : <li>{scene === undefined ? 'Its scene is no longer in the script' : scene}</li>}
                    {d.dialogue.trim() === '' ? null : <li className="prj__quote">“{d.dialogue}”</li>}
                    <li>{d.contact === '' ? 'No contact yet' : d.contact}</li>
                    {d.phone === '' ? null : <li>{d.phone}</li>}
                    {d.email === '' ? null : <li>{d.email}</li>}
                  </ul>
                  <div className="prj__card-acts">
                    {tel === null ? null : <a className="button button--ghost button--sm" href={tel}>Call</a>}
                    {wa === null ? null : <a className="button button--ghost button--sm" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    {mail === null ? null : <a className="button button--ghost button--sm" href={mail}>Email</a>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Merchandise plan ───────────────────────────────────────────────────── */

export function ProjectMerch({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: items, save } = usePreviewDoc<MerchPlanItem[]>(projectKey(projectId, PROJECT_COLLECTIONS.merch), []);
  const review = (id: string, to: MerchPlanItem['review']): void => {
    void save(items.map((m) => (m.id === id ? { ...m, review: to } : m))).then((ok) => { if (ok) toast(`Marked ${to.toLowerCase()} in this browser`); });
  };
  const pieces = items.reduce((n, m) => n + merchPieces(m), 0);
  const budgets = items.map(merchTotal);
  const priced = budgets.filter((b): b is number => b !== null);
  return (
    <div className="prj__stack" data-testid="project-merch">
      <div className="prj__row-head">
        <PreviewNote state={state} what="The merchandise plan" />
        <div className="prj__card-acts">
          <EditLink projectId={projectId} tab="merch">Edit the plan</EditLink>
          {items.length === 0 ? null : <Link className="button button--ghost button--sm" href={`/projects/${projectId}/merch/print`} data-testid="merch-print">Print on letterhead</Link>}
          <Link className="button button--ghost button--sm" href="/merchandise">Movie Merchandise</Link>
        </div>
      </div>
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : items.length === 0 ? (
        <div className="prj__empty" data-testid="project-empty"><b>No merchandise planned yet.</b> Plan each piece with a reference image, its category, sizes and budget per piece.</div>
      ) : (
        <>
          <p className="prj__muted" data-testid="merch-summary">
            {items.length} item{items.length === 1 ? '' : 's'} · {pieces} piece{pieces === 1 ? '' : 's'}
            {priced.length === 0 ? '' : ` · ₹${priced.reduce((a, b) => a + b, 0).toLocaleString('en-IN')} budgeted`}
            {priced.length < items.length ? ` · ${items.length - priced.length} without a budget per piece` : ''}
          </p>
          <ul className="prj__grid">
            {items.map((m) => {
              const total = merchTotal(m);
              return (
                <li key={m.id} className="prj__card" data-testid="merch-item" data-item={m.id}>
                  {m.imageFileId === '' ? null : <PreviewImage fileId={m.imageFileId} alt={`Reference for ${m.name || m.category || 'the piece'}`} className="prj__ref" />}
                  <div className="prj__tags">
                    {m.category === '' ? null : <span className="prj__tag">{m.category}</span>}
                    <span className={`prj__tag${m.review === 'Approved' ? ' is-good' : m.review === 'Rejected' ? ' is-bad' : ' is-quiet'}`}>{m.review}</span>
                  </div>
                  <h4 className="prj__card-title">{m.name || m.category || 'Unnamed piece'}</h4>
                  <p className="prj__card-sub">{[m.forWhom, m.colour, m.graphics, m.embroidery].filter((x) => x !== '').join(' · ') || 'No details yet'}</p>
                  <p className="prj__muted">
                    {MERCH_SIZES.filter((s) => (Number.parseInt(m.sizes[s], 10) || 0) > 0).map((s) => `${s} × ${m.sizes[s]}`).join(' · ') || 'No sizes yet'}
                  </p>
                  <p className="prj__muted">{merchPieces(m)} pcs{total === null ? ' · no budget per piece' : ` · ₹${total.toLocaleString('en-IN')}`}</p>
                  <div className="prj__card-acts" role="group" aria-label={`Review ${m.name || m.category || 'this piece'}`}>
                    {MERCH_REVIEW.filter((r) => r !== 'Pending').map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={`button button--ghost button--sm${m.review === r ? ' is-on' : ''}`}
                        aria-pressed={m.review === r}
                        data-testid={`merch-review-${r.toLowerCase()}`}
                        onClick={() => review(m.id, r)}
                      >
                        {r === 'Finalized' ? 'Finalize' : r === 'Approved' ? 'Approve' : 'Reject'}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Glossary ───────────────────────────────────────────────────────────── */

export function ProjectGlossary({ projectId }: { projectId: string }): React.ReactElement {
  const { state, value: terms, save } = usePreviewDoc<ProjectTerm[]>(projectKey(projectId, PROJECT_COLLECTIONS.terms), []);
  const [word, setWord] = useState('');
  const [meaning, setMeaning] = useState('');
  const known = GLOSSARY.find((t) => t.word.toLowerCase() === word.trim().toLowerCase());
  const add = (): void => {
    const w = word.trim();
    if (w === '') return;
    const m = meaning.trim() !== '' ? meaning.trim() : known?.definition ?? '';
    void save([...terms, { id: newId(), word: w, meaning: m }]).then((ok) => {
      if (ok) { toast('Added in this browser'); setWord(''); setMeaning(''); }
    });
  };
  return (
    <div className="prj__stack" data-testid="project-glossary">
      <PreviewNote state={state} what="This production's terms" />
      {state === 'unavailable' ? null : (
        <form className="prj__form-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="visually-hidden" htmlFor="glossary-word">Term</label>
          <input id="glossary-word" className="phx__input" list="glossary-known" placeholder="A term used on this production" value={word} onChange={(e) => setWord(e.target.value)} data-testid="glossary-word" />
          <datalist id="glossary-known">{GLOSSARY.map((t) => <option key={t.key} value={t.word} />)}</datalist>
          <label className="visually-hidden" htmlFor="glossary-meaning">What it means</label>
          <input id="glossary-meaning" className="phx__input" placeholder={known === undefined ? 'What it means here' : 'Left empty, the glossary’s own definition is used'} value={meaning} onChange={(e) => setMeaning(e.target.value)} data-testid="glossary-meaning" />
          <button type="submit" className="button button--primary button--sm" disabled={word.trim() === '' || state !== 'ready'} data-testid="glossary-add">Add</button>
        </form>
      )}
      {state === 'loading' ? <Waiting /> : state === 'unavailable' ? null : terms.length === 0 ? (
        <p className="prj__muted">No terms yet. Add the words this production uses, so everyone means the same thing by them.</p>
      ) : (
        <ul className="prj__grid">
          {terms.map((t) => (
            <li key={t.id} className="prj__card" data-testid="glossary-term" data-term={t.id}>
              <h4 className="prj__card-title">{t.word}</h4>
              <p className="prj__muted">{t.meaning === '' ? 'No meaning written yet.' : t.meaning}</p>
              <button
                type="button"
                className="button button--ghost button--sm"
                onClick={() => { void save(terms.filter((x) => x.id !== t.id)).then((ok) => { if (ok) toast('Removed in this browser'); }); }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
