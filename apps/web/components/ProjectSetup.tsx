'use client';

/**
 * A PRODUCTION'S FULL-PAGE SETUP (preview36 layer 27 `dhNewProject` /
 * `editProject`, with layer 28's additions): ten tabs down the left, one form,
 * one Save.
 *
 * ── TWO KINDS OF FIELD, SAID ONCE ──
 *
 * The production's name, type, house, director and poster are saved through
 * the production's own routes; its details, team, places, songs, merchandise
 * plan, brand deals and fees through its records (Update 5, Prompt 3). All of
 * it is the team's.
 *
 * ── SAVE ORDER, AND WHAT A FAILURE LEAVES ──
 *
 * A new house first, then the production (created or changed), then its
 * cover, then its records, then — for a new production — the session
 * switches to it, as + New Project always did. The first refusal stops the
 * rest and the message says what is already saved, so nothing is left
 * half-done without a word.
 */
import { useEffect, useMemo, useState } from 'react';

import { PROJECT_COLLECTIONS, type BrandDeal, type MerchPlanItem, type PinnedLocation, type ProjectDetails, type Song, type TeamMember } from '../lib/project-preview';
import { SETUP_TABS, type SetupTab } from '../lib/project-tabs';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { saveRecord, useRecord } from '../lib/use-record';
import { toast } from './Preview';
import { SwitchAndOpen } from './ProjectBannerDetails';
import { ProjectImportBanners } from './ProjectSetupServer';
import {
  BrandsTab, BudgetTab, CastTab, LocationsTab, MerchTab, NEW_HOUSE, OverviewTab, ScenesTab, ScriptTab, SongsTab, TeamTab,
  type CharacterOption, type RealFields, type SceneOption, type SetupDraft,
} from './ProjectSetupParts';
import { hrefFor } from '../lib/entities';

export interface SetupProject {
  id: string;
  title: string;
  contentType: string | null;
  houseId: string | null;
  director: string | null;
  coverUrl: string | null;
}

async function json<T>(r: Response): Promise<T | null> {
  try { return await r.json() as T; } catch { return null; }
}

async function refusal(r: Response, what: string): Promise<string> {
  const body = await json<{ error?: string; detail?: string }>(r);
  return `${what} was refused: ${body?.detail ?? body?.error ?? `the server answered ${r.status}`}.`;
}

export function ProjectSetup({ mode, project, houses, contentTypes, characters, scenes, scripts, current, initialTab, initialHouseId = null }: {
  mode: 'new' | 'edit';
  project: SetupProject | null;
  houses: { id: string; name: string; city: string | null }[] | null;
  contentTypes: { key: string; label: string }[] | null;
  characters: CharacterOption[];
  scenes: SceneOption[];
  scripts: { id: string; filename: string; status: string; sceneCount: number | null }[] | null;
  current: boolean;
  initialTab: SetupTab;
  /** A new production started from a house's profile: that house, chosen already. Ignored unless it is in `houses`. */
  initialHouseId?: string | null;
}): React.ReactElement {
  const [tab, setTab] = useState<SetupTab>(initialTab);
  const startingHouse = initialHouseId !== null && (houses ?? []).some((h) => h.id === initialHouseId) ? initialHouseId : '';
  const [real, setReal] = useState<RealFields>({
    title: project?.title ?? '',
    contentType: project?.contentType ?? '',
    houseId: project?.houseId ?? startingHouse,
    newHouse: '',
    newHouseCity: '',
    director: project?.director ?? '',
    cover: null,
  });

  /* The production's records, read for an existing production; a new one starts empty. */
  const pid = project?.id ?? null;
  const details = useRecord<ProjectDetails>(pid, PROJECT_COLLECTIONS.details, {});
  const team = useRecord<TeamMember[]>(pid, PROJECT_COLLECTIONS.team, []);
  const locations = useRecord<PinnedLocation[]>(pid, PROJECT_COLLECTIONS.locations, []);
  const songs = useRecord<Song[]>(pid, PROJECT_COLLECTIONS.songs, []);
  const merch = useRecord<MerchPlanItem[]>(pid, PROJECT_COLLECTIONS.merch, []);
  const brands = useRecord<BrandDeal[]>(pid, PROJECT_COLLECTIONS.brands, []);
  const all = [details, team, locations, songs, merch, brands];
  const reading = all.some((d) => d.state === 'loading');
  const refused = all.some((d) => d.state === 'unavailable');

  /* The draft is taken once every collection has been read, never before: a
     draft started from an unread collection would save an empty list over it. */
  const [draft, setDraftState] = useState<SetupDraft | null>(null);
  useEffect(() => {
    if (draft !== null || reading) return;
    setDraftState({
      details: details.value, team: team.value, locations: locations.value,
      songs: songs.value, merch: merch.value, brands: brands.value,
    });
  }, [draft, reading, details.value, team.value, locations.value, songs.value, merch.value, brands.value]);
  const setDraft = (change: (d: SetupDraft) => SetupDraft): void => setDraftState((d) => (d === null ? d : change(d)));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = useMemo((): Record<SetupTab, boolean> => ({
    overview: real.title.trim() !== '',
    script: (scripts ?? []).length > 0,
    team: (draft?.team.length ?? 0) > 0,
    cast: characters.length > 0,
    locations: (draft?.locations.length ?? 0) > 0,
    songs: (draft?.songs.length ?? 0) > 0,
    scenes: scenes.length > 0,
    merch: (draft?.merch.length ?? 0) > 0,
    brands: (draft?.brands.length ?? 0) > 0,
    budget: [draft?.details.movieBudget, draft?.details.designerFee, draft?.details.teamFee].some((v) => v !== undefined && v !== ''),
  }), [real.title, scripts, draft, characters.length, scenes.length]);

  const at = SETUP_TABS.findIndex((t) => t.key === tab);
  const next = SETUP_TABS[at + 1];

  const save = async (): Promise<void> => {
    if (draft === null) return;
    const title = real.title.trim();
    if (title === '') { setTab('overview'); setError('Give the production a name — it heads every printed sheet.'); return; }
    if (real.houseId === NEW_HOUSE && real.newHouse.trim() === '') { setTab('overview'); setError('Name the new production house, or choose one.'); return; }
    setSaving(true);
    setError(null);
    const saved: string[] = [];
    const stop = (message: string): void => {
      setError(saved.length === 0 ? message : `${message} Already saved: ${saved.join(', ')}.`);
      setSaving(false);
    };
    try {
      /* 1 · a new house */
      let houseId: string | null = real.houseId === '' ? null : real.houseId;
      if (real.houseId === NEW_HOUSE) {
        const r = await fetch('/api/production-houses', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: real.newHouse.trim() }) });
        if (!r.ok) { stop(await refusal(r, 'Adding the production house')); return; }
        const body = await json<{ house?: { id: string } }>(r);
        houseId = body?.house?.id ?? null;
        if (houseId === null) { stop('Adding the production house gave no id back.'); return; }
        saved.push('the production house');
        if (real.newHouseCity.trim() !== '') {
          const c = await fetch(`/api/house-place/${houseId}/place`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ city: real.newHouseCity.trim() }) });
          if (!c.ok) { stop(await refusal(c, 'Saving the house’s city')); return; }
        }
      }

      /* 2 · the production itself */
      let id = project?.id ?? null;
      if (mode === 'new' || id === null) {
        const r = await fetch('/api/projects', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title, productionHouseId: houseId, contentType: real.contentType === '' ? null : real.contentType }),
        });
        if (!r.ok) { stop(await refusal(r, 'Creating the production')); return; }
        const body = await json<{ project?: { id: string }; id?: string }>(r);
        id = body?.project?.id ?? body?.id ?? null;
        if (id === null) { stop('Creating the production gave no id back.'); return; }
        saved.push('the production');
      } else {
        const patch: Record<string, unknown> = {};
        if (title !== project?.title) patch['title'] = title;
        if ((real.contentType || null) !== (project?.contentType ?? null)) patch['contentType'] = real.contentType === '' ? null : real.contentType;
        if (houseId !== (project?.houseId ?? null)) patch['productionHouseId'] = houseId;
        if (Object.keys(patch).length > 0) {
          const r = await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
          if (!r.ok) { stop(await refusal(r, 'Saving the production')); return; }
          saved.push('the production');
        }
      }
      if (real.director.trim() !== (project?.director ?? '')) {
        const r = await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ director: real.director.trim() === '' ? null : real.director.trim() }) });
        if (!r.ok) { stop(await refusal(r, 'Saving the director')); return; }
        saved.push('the director');
      }

      /* 3 · the cover */
      if (real.cover !== null) {
        const up = await uploadFile(real.cover, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { stop(`The poster: ${up.error}`); return; }
        const r = await fetch(`/api/project-status/${id}/cover`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up) });
        if (!r.ok) { stop(await refusal(r, 'Saving the poster')); return; }
        saved.push('the poster');
      }

      /* 4 · its records — in turn, so the first refusal names what it was and what is already saved */
      const records: [string, string, unknown, unknown][] = [
        ['the details and fees', PROJECT_COLLECTIONS.details, draft.details, details.value],
        ['the team', PROJECT_COLLECTIONS.team, draft.team, mode === 'new' ? [] : team.value],
        ['the locations', PROJECT_COLLECTIONS.locations, draft.locations, mode === 'new' ? [] : locations.value],
        ['the songs', PROJECT_COLLECTIONS.songs, draft.songs, mode === 'new' ? [] : songs.value],
        ['the merchandise plan', PROJECT_COLLECTIONS.merch, draft.merch, mode === 'new' ? [] : merch.value],
        ['the brand deals', PROJECT_COLLECTIONS.brands, draft.brands, mode === 'new' ? [] : brands.value],
      ];
      for (const [label, collection, next, previous] of records) {
        const r = await saveRecord(id, collection, next, previous);
        if (!r.ok) { stop(`Saving ${label} was refused: ${r.error}`); return; }
        saved.push(label);
      }

      /* 5 · a new production becomes the one you are in, as + New Project always did */
      if (mode === 'new') {
        const r = await fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId: id }) });
        if (!r.ok) toast('Saved — but the switch to it was refused; pick it from Productions.');
      } else {
        toast('Saved');
      }
      window.location.assign(hrefFor('production', id));
    } catch {
      stop('The connection dropped before everything was saved.');
    }
  };

  return (
    <div className="psu" data-testid="project-setup" data-mode={mode}>
      <nav className="psu__nav" aria-label="Setup steps">
        {SETUP_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`psu__step${tab === t.key ? ' is-on' : ''}`}
            aria-current={tab === t.key ? 'step' : undefined}
            onClick={() => setTab(t.key)}
            data-testid={`setup-tab-${t.key}`}
          >
            <span>{t.label}</span>
            {done[t.key] ? <span className="psu__done" aria-label="has something in it">✓</span> : null}
          </button>
        ))}
      </nav>
      <section className="psu__body" aria-labelledby="setup-heading">
        <h2 id="setup-heading" className="psu__h">{SETUP_TABS[at]?.label}</h2>
        {pid === null ? null : <ProjectImportBanners projectId={pid} />}
        {refused ? (
          <p className="pvw__note is-refused" role="alert" data-testid="preview-refused">
            This production’s records could not be read, so they cannot be edited here right now — refresh to try again. The name, type, house, director and poster can still be saved.
          </p>
        ) : null}
        {draft === null ? <p className="psu__lead" aria-live="polite">Reading this production’s records…</p> : (
          <>
            {tab === 'overview' ? <OverviewTab real={real} setReal={setReal} draft={draft} setDraft={setDraft} houses={houses} contentTypes={contentTypes} coverUrl={project?.coverUrl ?? null} /> : null}
            {tab === 'script' ? (
              <ScriptTab scripts={scripts} mode={mode} draft={draft} setDraft={setDraft}
                studio={project === null ? null : <SwitchAndOpen projectId={project.id} current={current} href="/scene" label="Open Scene Studio" testid="setup-open-studio" />} />
            ) : null}
            {tab === 'team' ? <TeamTab draft={draft} setDraft={setDraft} projectId={pid} /> : null}
            {tab === 'cast' ? <CastTab characters={characters} mode={mode} /> : null}
            {tab === 'locations' ? <LocationsTab draft={draft} setDraft={setDraft} /> : null}
            {tab === 'songs' ? <SongsTab draft={draft} setDraft={setDraft} scenes={scenes} /> : null}
            {tab === 'scenes' ? <ScenesTab scenes={scenes} projectId={pid} /> : null}
            {tab === 'merch' ? <MerchTab draft={draft} setDraft={setDraft} /> : null}
            {tab === 'brands' ? <BrandsTab draft={draft} setDraft={setDraft} scenes={scenes} characters={characters} /> : null}
            {tab === 'budget' ? <BudgetTab draft={draft} setDraft={setDraft} /> : null}
          </>
        )}
        {error === null ? null : <p className="psu__error" role="alert" data-testid="setup-error">{error}</p>}
        <div className="psu__foot">
          <a className="button button--ghost" href={project === null ? '/projects' : hrefFor('production', project.id)}>Cancel</a>
          <span className="psu__spacer" />
          {next === undefined ? null : (
            <button type="button" className="button button--ghost" onClick={() => setTab(next.key)} data-testid="setup-next">Next: {next.label}</button>
          )}
          <button type="button" className="button button--primary" disabled={saving || draft === null} onClick={() => { void save(); }} data-testid="setup-save">
            {saving ? 'Saving…' : mode === 'new' ? 'Create the production' : 'Save changes'}
          </button>
        </div>
      </section>
    </div>
  );
}
