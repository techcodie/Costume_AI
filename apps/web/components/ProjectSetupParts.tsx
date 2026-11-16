'use client';

/**
 * THE TEN TABS OF A PRODUCTION'S SETUP (preview36 layer 27 `setupHTML`, with
 * layer 28's KYC, songs, locations, merchandise planner, brand deals and fees).
 *
 * Each tab edits a draft held by `ProjectSetup`; nothing here saves on its
 * own. Every row has an id minted when it is added (`newId`), and that id is
 * its React key and the identity other rows point at — a manager is chosen by
 * the member's id, a song's scene by its breakdown key, a deal's character by
 * the character's id. A key built from what is being typed would remount the
 * row on every keystroke (CLAUDE.md, "a list keyed by its own mutable content").
 */
import Link from 'next/link';

import {
  DEAL_STATUS, DEPARTMENTS, INT_EXT, MERCH_CATEGORIES, MERCH_REVIEW, MERCH_SIZES, feeWithGst, mapsLink, merchPieces, merchTotal,
  type BrandDeal, type MerchPlanItem, type PinnedLocation, type ProjectDetails, type Song, type TeamMember,
} from '../lib/project-preview';
import { newId, putFile } from '../lib/preview-store';
import { PreviewImage, toast } from './Preview';

export interface SetupDraft {
  details: ProjectDetails;
  team: TeamMember[];
  locations: PinnedLocation[];
  songs: Song[];
  merch: MerchPlanItem[];
  brands: BrandDeal[];
}

export type SetDraft = (change: (d: SetupDraft) => SetupDraft) => void;

export interface SceneOption { key: string; label: string; lines: { cue: string; text: string }[] }
export interface CharacterOption { id: string; name: string; actor: string | null }

/* ── small parts ────────────────────────────────────────────────────────── */

function Field({ id, label, hint, children, wide = false }: {
  id: string; label: string; hint?: string; children: React.ReactNode; wide?: boolean;
}): React.ReactElement {
  return (
    <div className={`psu__field${wide ? ' is-wide' : ''}`}>
      <label className="psu__label" htmlFor={id}>{label}</label>
      {children}
      {hint === undefined ? null : <small className="psu__hint">{hint}</small>}
    </div>
  );
}

/** Keeps a picked file in this browser and hands back its id; says so when the browser refuses. */
async function keepFile(file: File | undefined): Promise<string | null> {
  if (file === undefined) return null;
  const id = await putFile(file);
  if (id === null) toast('This browser refused to keep that file');
  return id;
}

function update<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

function Kept({ what }: { what: string }): React.ReactElement {
  return <p className="pvw__note"><span className="pvw__tag">Preview</span>{what} are kept in this browser until they can be saved for your team.</p>;
}

/* ── Overview ───────────────────────────────────────────────────────────── */

export interface RealFields {
  title: string;
  contentType: string;
  /** A house's id, '' for none, or NEW_HOUSE while one is being added. */
  houseId: string;
  newHouse: string;
  newHouseCity: string;
  director: string;
  cover: File | null;
}

export const NEW_HOUSE = '__new';

export function OverviewTab({ real, setReal, draft, setDraft, houses, contentTypes, coverUrl }: {
  real: RealFields;
  setReal: (change: (r: RealFields) => RealFields) => void;
  draft: SetupDraft;
  setDraft: SetDraft;
  houses: { id: string; name: string; city: string | null }[] | null;
  contentTypes: { key: string; label: string }[] | null;
  coverUrl: string | null;
}): React.ReactElement {
  const d = draft.details;
  const set = (patch: Partial<ProjectDetails>): void => setDraft((x) => ({ ...x, details: { ...x.details, ...patch } }));
  const typeLabel = contentTypes?.find((t) => t.key === real.contentType)?.label ?? '';
  const series = /series|episod/i.test(`${real.contentType} ${typeLabel}`);
  return (
    <div className="psu__grid">
      <Field id="setup-title" label="Production name (needed)" wide>
        <input id="setup-title" className="phx__input" value={real.title} maxLength={200} placeholder="e.g. The Salt Road"
          onChange={(e) => setReal((r) => ({ ...r, title: e.target.value }))} data-testid="setup-title" />
      </Field>
      <Field id="setup-type" label="Type">
        {contentTypes === null ? <p className="psu__hint">The types could not be read.</p> : (
          <select id="setup-type" className="phx__input" value={real.contentType} onChange={(e) => setReal((r) => ({ ...r, contentType: e.target.value }))} data-testid="setup-type">
            <option value="">Not set</option>
            {contentTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        )}
      </Field>
      <Field id="setup-director" label="Director">
        <input id="setup-director" className="phx__input" value={real.director} maxLength={200} onChange={(e) => setReal((r) => ({ ...r, director: e.target.value }))} data-testid="setup-director" />
      </Field>
      {series ? (
        <>
          <Field id="setup-season" label="Season"><input id="setup-season" className="phx__input" value={d.season ?? ''} onChange={(e) => set({ season: e.target.value })} /></Field>
          <Field id="setup-episodes" label="Episodes"><input id="setup-episodes" className="phx__input" inputMode="numeric" value={d.episodes ?? ''} onChange={(e) => set({ episodes: e.target.value })} /></Field>
          <Field id="setup-runtime" label="Episode runtime"><input id="setup-runtime" className="phx__input" placeholder="40 min" value={d.runtime ?? ''} onChange={(e) => set({ runtime: e.target.value })} /></Field>
        </>
      ) : null}
      <Field id="setup-language" label="Language"><input id="setup-language" className="phx__input" value={d.language ?? ''} onChange={(e) => set({ language: e.target.value })} data-testid="setup-language" /></Field>
      <Field id="setup-setting" label="Period or setting"><input id="setup-setting" className="phx__input" placeholder="Mumbai, 1947" value={d.setting ?? ''} onChange={(e) => set({ setting: e.target.value })} /></Field>
      <Field id="setup-release" label="Release"><input id="setup-release" className="phx__input" value={d.release ?? ''} onChange={(e) => set({ release: e.target.value })} /></Field>
      <Field id="setup-producer" label="Producer"><input id="setup-producer" className="phx__input" value={d.producer ?? ''} onChange={(e) => set({ producer: e.target.value })} /></Field>
      <Field id="setup-shoot-start" label="Shoot starts"><input id="setup-shoot-start" type="date" className="phx__input" value={d.shootStart ?? ''} onChange={(e) => set({ shootStart: e.target.value })} /></Field>
      <Field id="setup-shoot-end" label="Shoot wraps"><input id="setup-shoot-end" type="date" className="phx__input" value={d.shootEnd ?? ''} onChange={(e) => set({ shootEnd: e.target.value })} /></Field>
      <Field id="setup-logline" label="Logline" wide>
        <textarea id="setup-logline" className="phx__input psu__ta" value={d.logline ?? ''} onChange={(e) => set({ logline: e.target.value })} data-testid="setup-logline" />
      </Field>
      <Field id="setup-house" label="Production house" wide>
        {houses === null ? <p className="psu__hint">The production houses could not be read; one can be chosen later.</p> : (
          <select id="setup-house" className="phx__input" value={real.houseId} onChange={(e) => setReal((r) => ({ ...r, houseId: e.target.value }))} data-testid="setup-house">
            <option value="">None yet</option>
            {houses.map((h) => <option key={h.id} value={h.id}>{h.city === null || h.city === '' ? h.name : `${h.name} · ${h.city}`}</option>)}
            <option value={NEW_HOUSE}>+ A new production house…</option>
          </select>
        )}
      </Field>
      {real.houseId === NEW_HOUSE ? (
        <>
          <Field id="setup-new-house" label="New house’s name"><input id="setup-new-house" className="phx__input" value={real.newHouse} onChange={(e) => setReal((r) => ({ ...r, newHouse: e.target.value }))} data-testid="setup-new-house" /></Field>
          <Field id="setup-new-city" label="Its city"><input id="setup-new-city" className="phx__input" value={real.newHouseCity} onChange={(e) => setReal((r) => ({ ...r, newHouseCity: e.target.value }))} /></Field>
        </>
      ) : null}
      <Field id="setup-banner" label="Production house banner" hint="Kept in this browser.">
        <input id="setup-banner" type="file" accept="image/*" className="psu__file"
          onChange={(e) => { void keepFile(e.target.files?.[0]).then((id) => { if (id !== null) set({ bannerFileId: id }); }); }} />
        {d.bannerFileId === undefined || d.bannerFileId === '' ? null : <PreviewImage fileId={d.bannerFileId} alt="The banner" className="psu__thumb" />}
      </Field>
      <Field id="setup-poster" label="Poster" hint="Saved for your team as the production’s cover.">
        <input id="setup-poster" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="psu__file"
          onChange={(e) => { const f = e.target.files?.[0] ?? null; setReal((r) => ({ ...r, cover: f })); }} />
        {real.cover !== null ? <span className="psu__hint">{real.cover.name}, saved with the rest</span>
          : coverUrl === null ? null : <img src={coverUrl} alt="The current cover" className="psu__thumb" />}
      </Field>
    </div>
  );
}

/* ── Script ─────────────────────────────────────────────────────────────── */

export function ScriptTab({ scripts, mode, draft, setDraft, studio }: {
  scripts: { id: string; filename: string; status: string; sceneCount: number | null }[] | null;
  mode: 'new' | 'edit';
  draft: SetupDraft;
  setDraft: SetDraft;
  /** The control that opens Scene Studio on this production. */
  studio: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="psu__stack">
      {mode === 'new' ? (
        <p className="psu__lead">Create the production first; its script is then uploaded in Scene Studio, where the parser reads it into scenes.</p>
      ) : scripts === null ? <p className="psu__lead" role="alert">Its scripts could not be read.</p> : scripts.length === 0 ? (
        <div className="psu__stack"><p className="psu__lead">No script yet. Upload it in Scene Studio, where the parser reads it into scenes and cast.</p>{studio}</div>
      ) : (
        <div className="psu__stack">
          <ul className="psu__list" data-testid="setup-scripts">
            {scripts.map((s) => (
              <li key={s.id}>
                <b>{s.filename}</b>
                <span className="psu__hint">{s.status === 'ready' || s.status === 'analyzing' ? `${s.sceneCount ?? '—'} scenes, as the parser read them` : `still being read (${s.status})`}</span>
                <Link className="button button--ghost button--sm" href={`/content-studio/${s.id}`}>Read</Link>
              </li>
            ))}
          </ul>
          {studio}
        </div>
      )}
      <Field id="setup-draft" label="Draft or version" hint="As your team calls it, e.g. v7 · locked. Kept in this browser.">
        <input id="setup-draft" className="phx__input" value={draft.details.draft ?? ''} onChange={(e) => setDraft((x) => ({ ...x, details: { ...x.details, draft: e.target.value } }))} />
      </Field>
    </div>
  );
}

/* ── Team ───────────────────────────────────────────────────────────────── */

const blankMember = (): TeamMember => ({ id: newId(), name: '', role: '', department: '', mobile: '', city: '', from: '', to: '', reportsToId: '' });

export function TeamTab({ draft, setDraft }: { draft: SetupDraft; setDraft: SetDraft }): React.ReactElement {
  const team = draft.team;
  const set = (id: string, patch: Partial<TeamMember>): void => setDraft((x) => ({ ...x, team: update(x.team, id, patch) }));
  return (
    <div className="psu__stack">
      <Kept what="The team and its hierarchy" />
      <p className="psu__lead">Everyone on this production, with their designation, phone, city and dates. “Reports to” builds the hierarchy.</p>
      <div className="table-scroll">
        <table className="psu__table" data-testid="setup-team">
          <thead><tr><th>Name</th><th>Designation</th><th>Department</th><th>Mobile</th><th>City</th><th>From</th><th>To</th><th>Reports to</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>
            {team.length === 0 ? <tr><td colSpan={9} className="psu__hint">Nobody added yet.</td></tr> : team.map((m) => (
              <tr key={m.id} data-testid="setup-member" data-member={m.id}>
                <td><input className="phx__input" aria-label="Name" value={m.name} onChange={(e) => set(m.id, { name: e.target.value })} data-testid="member-name" /></td>
                <td><input className="phx__input" aria-label="Designation" placeholder="e.g. Assistant Designer" value={m.role} onChange={(e) => set(m.id, { role: e.target.value })} data-testid="member-role" /></td>
                <td>
                  <select className="phx__input" aria-label="Department" value={m.department} onChange={(e) => set(m.id, { department: e.target.value })}>
                    <option value="">—</option>
                    {DEPARTMENTS.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </td>
                <td><input className="phx__input" aria-label="Mobile" type="tel" placeholder="+91" value={m.mobile} onChange={(e) => set(m.id, { mobile: e.target.value })} /></td>
                <td><input className="phx__input" aria-label="City" value={m.city} onChange={(e) => set(m.id, { city: e.target.value })} /></td>
                <td><input className="phx__input" aria-label="From" type="date" value={m.from} onChange={(e) => set(m.id, { from: e.target.value })} /></td>
                <td><input className="phx__input" aria-label="To" type="date" value={m.to} onChange={(e) => set(m.id, { to: e.target.value })} /></td>
                <td>
                  <select className="phx__input" aria-label="Reports to" value={m.reportsToId} onChange={(e) => set(m.id, { reportsToId: e.target.value })} data-testid="member-reports-to">
                    <option value="">Nobody here</option>
                    {team.filter((o) => o.id !== m.id).map((o) => <option key={o.id} value={o.id}>{o.name || 'Unnamed member'}</option>)}
                  </select>
                </td>
                <td>
                  <button type="button" className="button button--ghost button--sm" onClick={() => setDraft((x) => ({
                    ...x,
                    /* Whoever reported to them now reports to nobody here, rather than to someone gone. */
                    team: x.team.filter((o) => o.id !== m.id).map((o) => (o.reportsToId === m.id ? { ...o, reportsToId: '' } : o)),
                  }))}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="button button--ghost" onClick={() => setDraft((x) => ({ ...x, team: [...x.team, blankMember()] }))} data-testid="setup-add-member">+ Add a team member</button>
      <p className="psu__hint">KYC documents — Aadhaar, GST certificate, PAN — are not collected here yet: they are sensitive personal data, and nothing that keeps them safely is built.</p>
    </div>
  );
}

/* ── Cast ───────────────────────────────────────────────────────────────── */

export function CastTab({ characters, mode }: { characters: CharacterOption[]; mode: 'new' | 'edit' }): React.ReactElement {
  if (mode === 'new' || characters.length === 0) {
    return <p className="psu__lead">The cast comes from the script: every character who speaks, as the parser reads them. Once the script is in, each character’s actor is linked on the character’s own page.</p>;
  }
  return (
    <div className="psu__stack">
      <p className="psu__lead">Who plays whom is linked on each character’s page, with the actor’s contact.</p>
      <ul className="psu__list" data-testid="setup-cast">
        {characters.map((c) => (
          <li key={c.id}>
            <b>{c.name}</b>
            <span className="psu__hint">{c.actor === null ? 'No actor linked' : `played by ${c.actor}`}</span>
            <Link className="button button--ghost button--sm" href={`/characters/${c.id}`}>Character page</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Locations ──────────────────────────────────────────────────────────── */

const blankPlace = (): PinnedLocation => ({ id: newId(), name: '', address: '', intExt: '', scenes: '' });

export function LocationsTab({ draft, setDraft }: { draft: SetupDraft; setDraft: SetDraft }): React.ReactElement {
  const set = (id: string, patch: Partial<PinnedLocation>): void => setDraft((x) => ({ ...x, locations: update(x.locations, id, patch) }));
  return (
    <div className="psu__stack">
      <Kept what="Shooting locations" />
      <p className="psu__lead">The places you will shoot, with their address. The places the script names are listed on the production’s Locations tab, from the scene headings.</p>
      <div className="table-scroll">
        <table className="psu__table" data-testid="setup-locations">
          <thead><tr><th>Place</th><th>Address</th><th>INT / EXT</th><th>Scenes</th><th>Map</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>
            {draft.locations.length === 0 ? <tr><td colSpan={6} className="psu__hint">No locations yet.</td></tr> : draft.locations.map((l) => (
              <tr key={l.id} data-testid="setup-place" data-place={l.id}>
                <td><input className="phx__input" aria-label="Place" placeholder="e.g. Palace ballroom" value={l.name} onChange={(e) => set(l.id, { name: e.target.value })} data-testid="place-name" /></td>
                <td><input className="phx__input" aria-label="Address" placeholder="Full address" value={l.address} onChange={(e) => set(l.id, { address: e.target.value })} /></td>
                <td>
                  <select className="phx__input" aria-label="INT or EXT" value={l.intExt} onChange={(e) => set(l.id, { intExt: e.target.value as PinnedLocation['intExt'] })}>
                    <option value="">—</option>
                    {INT_EXT.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </td>
                <td><input className="phx__input" aria-label="Scenes" placeholder="Sc 12, Sc 14" value={l.scenes} onChange={(e) => set(l.id, { scenes: e.target.value })} /></td>
                <td>{(l.address || l.name).trim() === '' ? null : <a className="prj__more" href={mapsLink(l.address || l.name)} target="_blank" rel="noopener noreferrer">Google Maps</a>}</td>
                <td><button type="button" className="button button--ghost button--sm" onClick={() => setDraft((x) => ({ ...x, locations: x.locations.filter((o) => o.id !== l.id) }))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="button button--ghost" onClick={() => setDraft((x) => ({ ...x, locations: [...x.locations, blankPlace()] }))} data-testid="setup-add-place">+ Add a location</button>
    </div>
  );
}

/* ── Songs ──────────────────────────────────────────────────────────────── */

const blankSong = (): Song => ({ id: newId(), title: '', sceneKey: '', singer: '', choreographer: '', looks: '', youtube: '', audioFileId: '', audioName: '' });

export function SongsTab({ draft, setDraft, scenes }: { draft: SetupDraft; setDraft: SetDraft; scenes: SceneOption[] }): React.ReactElement {
  const set = (id: string, patch: Partial<Song>): void => setDraft((x) => ({ ...x, songs: update(x.songs, id, patch) }));
  return (
    <div className="psu__stack">
      <Kept what="Songs and their references" />
      <div className="table-scroll">
        <table className="psu__table" data-testid="setup-songs">
          <thead><tr><th>Song</th><th>Scene</th><th>Singer</th><th>Choreographer</th><th>Looks</th><th>YouTube reference</th><th>MP3</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
          <tbody>
            {draft.songs.length === 0 ? <tr><td colSpan={8} className="psu__hint">No songs yet.</td></tr> : draft.songs.map((s) => (
              <tr key={s.id} data-testid="setup-song" data-song={s.id}>
                <td><input className="phx__input" aria-label="Song" value={s.title} onChange={(e) => set(s.id, { title: e.target.value })} data-testid="song-title" /></td>
                <td>
                  <select className="phx__input" aria-label="Scene" value={s.sceneKey} onChange={(e) => set(s.id, { sceneKey: e.target.value })} data-testid="song-scene">
                    <option value="">{scenes.length === 0 ? 'No script yet' : 'Not chosen'}</option>
                    {s.sceneKey !== '' && !scenes.some((o) => o.key === s.sceneKey) ? <option value={s.sceneKey}>No longer in the script</option> : null}
                    {scenes.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                </td>
                <td><input className="phx__input" aria-label="Singer" value={s.singer} onChange={(e) => set(s.id, { singer: e.target.value })} /></td>
                <td><input className="phx__input" aria-label="Choreographer" value={s.choreographer} onChange={(e) => set(s.id, { choreographer: e.target.value })} /></td>
                <td><input className="phx__input psu__num" aria-label="Looks" inputMode="numeric" value={s.looks} onChange={(e) => set(s.id, { looks: e.target.value })} /></td>
                <td><input className="phx__input" aria-label="YouTube reference" type="url" placeholder="https://youtu.be/…" value={s.youtube} onChange={(e) => set(s.id, { youtube: e.target.value })} /></td>
                <td>
                  <label className="button button--ghost button--sm psu__file-btn">
                    {s.audioName === '' ? 'Add MP3' : s.audioName}
                    <input type="file" accept="audio/*" className="visually-hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; void keepFile(f).then((id) => { if (id !== null) set(s.id, { audioFileId: id, audioName: f?.name ?? 'audio' }); }); }} />
                  </label>
                </td>
                <td><button type="button" className="button button--ghost button--sm" onClick={() => setDraft((x) => ({ ...x, songs: x.songs.filter((o) => o.id !== s.id) }))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="button button--ghost" onClick={() => setDraft((x) => ({ ...x, songs: [...x.songs, blankSong()] }))} data-testid="setup-add-song">+ Add a song</button>
    </div>
  );
}

/* ── Scenes ─────────────────────────────────────────────────────────────── */

export function ScenesTab({ scenes }: { scenes: SceneOption[] }): React.ReactElement {
  if (scenes.length === 0) {
    return <p className="psu__lead">Scenes come from the script, found by the parser by fixed rules. Upload it in Scene Studio and they appear here.</p>;
  }
  return (
    <div className="psu__stack">
      <p className="psu__lead">{scenes.length} scene{scenes.length === 1 ? '' : 's'}, as the parser found them. Merging or adding a scene is done in Scene Studio, where every change is logged.</p>
      <ol className="psu__scenes" data-testid="setup-scenes">{scenes.map((s) => <li key={s.key}>{s.label}</li>)}</ol>
    </div>
  );
}

/* ── Movie merchandise ──────────────────────────────────────────────────── */

const blankPiece = (): MerchPlanItem => ({
  id: newId(), imageFileId: '', category: '', forWhom: '', name: '', colour: '', graphics: '', embroidery: '',
  sizes: { S: '', M: '', L: '', XL: '', XXL: '' }, unitBudget: '', review: 'Pending',
});

export function MerchTab({ draft, setDraft }: { draft: SetupDraft; setDraft: SetDraft }): React.ReactElement {
  const set = (id: string, patch: Partial<MerchPlanItem>): void => setDraft((x) => ({ ...x, merch: update(x.merch, id, patch) }));
  return (
    <div className="psu__stack">
      <Kept what="The merchandise plan" />
      <p className="psu__lead">Plan each piece: a reference image, its category, the details, pieces per size and a budget per piece.</p>
      <ul className="psu__cards" data-testid="setup-merch">
        {draft.merch.map((m) => {
          const total = merchTotal(m);
          const f = (field: keyof MerchPlanItem): string => `merch-${field}-${m.id}`;
          return (
            <li key={m.id} className="psu__card" data-testid="setup-piece" data-item={m.id}>
              <label className="psu__img">
                {m.imageFileId === '' ? <span>+ Reference image</span> : <PreviewImage fileId={m.imageFileId} alt="Reference" />}
                <input type="file" accept="image/*" className="visually-hidden"
                  onChange={(e) => { void keepFile(e.target.files?.[0]).then((id) => { if (id !== null) set(m.id, { imageFileId: id }); }); }} />
              </label>
              <div className="psu__grid">
                <Field id={f('category')} label="Category">
                  <select id={f('category')} className="phx__input" value={m.category} onChange={(e) => set(m.id, { category: e.target.value })}>
                    <option value="">—</option>
                    {MERCH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field id={f('forWhom')} label="For">
                  <select id={f('forWhom')} className="phx__input" value={m.forWhom} onChange={(e) => set(m.id, { forWhom: e.target.value })}>
                    <option value="">—</option>
                    {['Men', 'Women', 'Unisex', 'Kids'].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field id={f('name')} label="Item name" wide><input id={f('name')} className="phx__input" value={m.name} onChange={(e) => set(m.id, { name: e.target.value })} data-testid="piece-name" /></Field>
                <Field id={f('colour')} label="Colour"><input id={f('colour')} className="phx__input" value={m.colour} onChange={(e) => set(m.id, { colour: e.target.value })} /></Field>
                <Field id={f('graphics')} label="Graphics"><input id={f('graphics')} className="phx__input" value={m.graphics} onChange={(e) => set(m.id, { graphics: e.target.value })} /></Field>
                <Field id={f('embroidery')} label="Embroidery" wide><input id={f('embroidery')} className="phx__input" value={m.embroidery} onChange={(e) => set(m.id, { embroidery: e.target.value })} /></Field>
              </div>
              <fieldset className="psu__sizes">
                <legend>Pieces per size</legend>
                {MERCH_SIZES.map((s) => (
                  <label key={s}>
                    <span>{s}</span>
                    <input className="phx__input psu__num" inputMode="numeric" value={m.sizes[s]} onChange={(e) => set(m.id, { sizes: { ...m.sizes, [s]: e.target.value } })} data-testid={`piece-size-${s}`} />
                  </label>
                ))}
              </fieldset>
              <div className="psu__grid">
                <Field id={f('unitBudget')} label="Budget per piece (₹)"><input id={f('unitBudget')} className="phx__input" inputMode="decimal" value={m.unitBudget} onChange={(e) => set(m.id, { unitBudget: e.target.value })} data-testid="piece-unit" /></Field>
                <Field id={f('review')} label="Review">
                  <select id={f('review')} className="phx__input" value={m.review} onChange={(e) => set(m.id, { review: e.target.value as MerchPlanItem['review'] })}>
                    {MERCH_REVIEW.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </Field>
              </div>
              <p className="psu__total" data-testid="piece-total">{merchPieces(m)} pcs · {total === null ? 'no budget per piece' : `₹${total.toLocaleString('en-IN')}`}</p>
              <button type="button" className="button button--ghost button--sm" onClick={() => setDraft((x) => ({ ...x, merch: x.merch.filter((o) => o.id !== m.id) }))}>Remove</button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="button button--ghost" onClick={() => setDraft((x) => ({ ...x, merch: [...x.merch, blankPiece()] }))} data-testid="setup-add-piece">+ Add a piece</button>
    </div>
  );
}

/* ── Brand deals ────────────────────────────────────────────────────────── */

const blankDeal = (): BrandDeal => ({
  id: newId(), brand: '', product: '', characterId: '', sceneKey: '', dialogue: '', dealType: '', value: '',
  contact: '', phone: '', email: '', status: 'In talks', imageFileId: '',
});

export function BrandsTab({ draft, setDraft, scenes, characters }: {
  draft: SetupDraft; setDraft: SetDraft; scenes: SceneOption[]; characters: CharacterOption[];
}): React.ReactElement {
  const set = (id: string, patch: Partial<BrandDeal>): void => setDraft((x) => ({ ...x, brands: update(x.brands, id, patch) }));
  return (
    <div className="psu__stack">
      <Kept what="Brand deals" />
      <p className="psu__lead">For each deal: the brand, the product, who uses it, the scene, and the line that carries it.</p>
      <ul className="psu__cards" data-testid="setup-brands">
        {draft.brands.map((b) => {
          const f = (field: string): string => `deal-${field}-${b.id}`;
          const scene = scenes.find((s) => s.key === b.sceneKey);
          return (
            <li key={b.id} className="psu__card" data-testid="setup-deal" data-deal={b.id}>
              <div className="psu__grid">
                <Field id={f('brand')} label="Brand"><input id={f('brand')} className="phx__input" value={b.brand} onChange={(e) => set(b.id, { brand: e.target.value })} data-testid="deal-brand" /></Field>
                <Field id={f('product')} label="Product"><input id={f('product')} className="phx__input" placeholder="e.g. Wrist watch" value={b.product} onChange={(e) => set(b.id, { product: e.target.value })} /></Field>
                <Field id={f('character')} label="Character using it">
                  <select id={f('character')} className="phx__input" value={b.characterId} onChange={(e) => set(b.id, { characterId: e.target.value })} data-testid="deal-character">
                    <option value="">{characters.length === 0 ? 'No cast yet' : 'Not chosen'}</option>
                    {b.characterId !== '' && !characters.some((c) => c.id === b.characterId) ? <option value={b.characterId}>No longer in this production</option> : null}
                    {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field id={f('scene')} label="Shown in scene">
                  <select id={f('scene')} className="phx__input" value={b.sceneKey} onChange={(e) => set(b.id, { sceneKey: e.target.value })} data-testid="deal-scene">
                    <option value="">{scenes.length === 0 ? 'No script yet' : 'Not chosen'}</option>
                    {b.sceneKey !== '' && scene === undefined ? <option value={b.sceneKey}>No longer in the script</option> : null}
                    {scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                </Field>
                <Field id={f('dialogue')} label="The line that carries the brand" wide>
                  <textarea id={f('dialogue')} className="phx__input psu__ta" value={b.dialogue} onChange={(e) => set(b.id, { dialogue: e.target.value })} data-testid="deal-dialogue" />
                </Field>
                {scene === undefined || scene.lines.length === 0 ? null : (
                  <Field id={f('line')} label="Or pick one of the scene’s own lines" wide>
                    <select id={f('line')} className="phx__input" value="" onChange={(e) => { const i = Number(e.target.value); const l = scene.lines[i]; if (l !== undefined) set(b.id, { dialogue: l.text }); }} data-testid="deal-pick-line">
                      <option value="">Choose a line…</option>
                      {/* A scene's lines are fixed text in document order, never edited here, so the option
                          value is the line's place in that scene — the only handle a line has. */}
                      {scene.lines.map((l, i) => <option key={`${i}`} value={i}>{l.cue === '' ? '' : `${l.cue}: `}{l.text.length > 90 ? `${l.text.slice(0, 87)}…` : l.text}</option>)}
                    </select>
                  </Field>
                )}
                <Field id={f('type')} label="Deal type"><input id={f('type')} className="phx__input" placeholder="Placement, credit…" value={b.dealType} onChange={(e) => set(b.id, { dealType: e.target.value })} /></Field>
                <Field id={f('value')} label="Value (₹)"><input id={f('value')} className="phx__input" inputMode="decimal" value={b.value} onChange={(e) => set(b.id, { value: e.target.value })} /></Field>
                <Field id={f('contact')} label="Contact person"><input id={f('contact')} className="phx__input" value={b.contact} onChange={(e) => set(b.id, { contact: e.target.value })} /></Field>
                <Field id={f('phone')} label="Phone"><input id={f('phone')} className="phx__input" type="tel" placeholder="+91" value={b.phone} onChange={(e) => set(b.id, { phone: e.target.value })} /></Field>
                <Field id={f('email')} label="Email"><input id={f('email')} className="phx__input" type="email" value={b.email} onChange={(e) => set(b.id, { email: e.target.value })} /></Field>
                <Field id={f('status')} label="Status">
                  <select id={f('status')} className="phx__input" value={b.status} onChange={(e) => set(b.id, { status: e.target.value as BrandDeal['status'] })}>
                    {DEAL_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Field>
              </div>
              <label className="psu__img is-small">
                {b.imageFileId === '' ? <span>+ Reference image</span> : <PreviewImage fileId={b.imageFileId} alt="Reference" />}
                <input type="file" accept="image/*" className="visually-hidden"
                  onChange={(e) => { void keepFile(e.target.files?.[0]).then((id) => { if (id !== null) set(b.id, { imageFileId: id }); }); }} />
              </label>
              <button type="button" className="button button--ghost button--sm" onClick={() => setDraft((x) => ({ ...x, brands: x.brands.filter((o) => o.id !== b.id) }))}>Remove</button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="button button--ghost" onClick={() => setDraft((x) => ({ ...x, brands: [...x.brands, blankDeal()] }))} data-testid="setup-add-deal">+ Add a brand deal</button>
    </div>
  );
}

/* ── Budget ─────────────────────────────────────────────────────────────── */

export function BudgetTab({ draft, setDraft }: { draft: SetupDraft; setDraft: SetDraft }): React.ReactElement {
  const d = draft.details;
  const set = (patch: Partial<ProjectDetails>): void => setDraft((x) => ({ ...x, details: { ...x.details, ...patch } }));
  const anyExcl = d.designerFeeExclGst === true || d.teamFeeExclGst === true;
  const designer = feeWithGst(d.designerFee, d.designerFeeExclGst, d.gstPercent);
  const team = feeWithGst(d.teamFee, d.teamFeeExclGst, d.gstPercent);
  /* Ticking "before GST" fills the rate in where it can be seen and changed
     (18%, India's rate on professional services), so the profile reads the same
     stored figure rather than assuming one. */
  const exclusive = (patch: Partial<ProjectDetails>): void => set({ ...patch, gstPercent: d.gstPercent ?? '18' });
  return (
    <div className="psu__stack">
      <Kept what="The movie’s budget and the fees" />
      <div className="psu__grid">
        <Field id="setup-movie-budget" label="Overall movie budget (₹)">
          <input id="setup-movie-budget" className="phx__input" inputMode="decimal" value={d.movieBudget ?? ''} onChange={(e) => set({ movieBudget: e.target.value })} data-testid="setup-movie-budget" />
        </Field>
        <Field id="setup-designer-fee" label="Designer fee (₹)" hint={designer?.gst === null || designer === null ? undefined : `${designer.gst} → ${designer.total ?? ''}`}>
          <input id="setup-designer-fee" className="phx__input" inputMode="decimal" value={d.designerFee ?? ''} onChange={(e) => set({ designerFee: e.target.value })} data-testid="setup-designer-fee" />
          <label className="psu__check"><input type="checkbox" checked={d.designerFeeExclGst === true} onChange={(e) => (e.target.checked ? exclusive({ designerFeeExclGst: true }) : set({ designerFeeExclGst: false }))} data-testid="setup-designer-excl" /> before GST</label>
        </Field>
        <Field id="setup-team-fee" label="Team fee (₹)" hint={team?.gst === null || team === null ? undefined : `${team.gst} → ${team.total ?? ''}`}>
          <input id="setup-team-fee" className="phx__input" inputMode="decimal" value={d.teamFee ?? ''} onChange={(e) => set({ teamFee: e.target.value })} />
          <label className="psu__check"><input type="checkbox" checked={d.teamFeeExclGst === true} onChange={(e) => (e.target.checked ? exclusive({ teamFeeExclGst: true }) : set({ teamFeeExclGst: false }))} /> before GST</label>
        </Field>
        {anyExcl ? (
          <Field id="setup-gst" label="GST %" hint="For the fees marked before GST.">
            <input id="setup-gst" className="phx__input psu__num" inputMode="decimal" value={d.gstPercent ?? ''} onChange={(e) => set({ gstPercent: e.target.value })} data-testid="setup-gst" />
          </Field>
        ) : null}
      </div>
      <p className="psu__hint">The costume budget is the budget plan’s, built on the script’s costumes; it is set on the plan, not here.</p>
    </div>
  );
}
