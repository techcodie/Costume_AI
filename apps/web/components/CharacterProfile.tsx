'use client';

/**
 * The interactive parts of the Characters library and profile (design
 * 9336–9732): the library cards, toolbar and New Character dialog; the hero's
 * photo and actions; the profile form; hair & makeup; colour palettes; and the
 * co-star side panel.
 *
 * ── NOTHING IS INFERRED ──
 *
 * Gender shows only when the team recorded it; "Not recorded" is counted as
 * its own chip. Tags are the team's. A character is "Measured" when the
 * measurement record exists, and the parser's counts are shown as they are.
 */
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { Character } from '../lib/api';
import { GENDER_LABEL, type Actor, type Profile } from '../lib/character-types';
import { addedBy } from '../lib/tailors';
import { MEASUREMENT_FIELDS, toDisplay, unitLabel } from '../lib/units';
import { COLOR } from '../lib/tokens';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { Monogram } from './Monogram';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';
import { recordsMeasurement } from '../lib/measured';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
type Gender = keyof typeof GENDER_LABEL;
const VIEW_KEY = 'characters-view';

/* ── the library ────────────────────────────────────────────────────────── */

/** preview36's gender marks on the library's tiles and filter (♂ ♀ ⚧); "All" and "Not recorded" draw none. */
const GENDER_SIGN: Record<'all' | 'none' | keyof typeof GENDER_LABEL, string> = {
  all: '', none: '', male: '♂', female: '♀', non_binary: '⚧', other: '⚧',
};

export function CharacterLibrary({ characters, profiles }: { characters: Character[]; profiles: Profile[] }): React.ReactElement {
  const byId = useMemo(() => new Map(profiles.map((p) => [p.characterId, p])), [profiles]);
  /* Update 5, Prompt 15g: the search and the gender filter live in the URL
     (`?q=&gender=`), so Back returns to the same list and a filtered roster can
     be shared as a link. The field keeps its own state while typing; the URL
     follows it (replace, never push: a filter refines this place). The
     browser's own replaceState, which Next's router follows: the list is
     filtered here, so a router navigation asked the server for the page again
     on every keystroke, and a reload before it answered restored the filter
     before last. */
  const params = useSearchParams();
  const pathname = usePathname();
  const startGender = params.get('gender');
  const [query, setQueryState] = useState(params.get('q') ?? '');
  const [gender, setGenderState] = useState<Gender | 'none' | 'all'>(
    startGender === 'none' || (startGender !== null && Object.prototype.hasOwnProperty.call(GENDER_LABEL, startGender))
      ? startGender as Gender | 'none' : 'all');
  const writeUrl = (q: string, g: Gender | 'none' | 'all'): void => {
    const next = new URLSearchParams(window.location.search);
    if (q === '') next.delete('q'); else next.set('q', q);
    if (g === 'all') next.delete('gender'); else next.set('gender', g);
    const qs = next.toString();
    window.history.replaceState(null, '', qs === '' ? pathname : `${pathname}?${qs}`);
  };
  const setQuery = (v: string): void => { setQueryState(v); writeUrl(v, gender); };
  const setGender = (g: Gender | 'none' | 'all'): void => { setGenderState(g); writeUrl(query, g); };
  const [view, setView] = useState<'cards' | 'roster'>('cards');
  const [dialog, setDialog] = useState(false);
  useEffect(() => {
    try { if (window.localStorage.getItem(VIEW_KEY) === 'roster') setView('roster'); } catch { /* storage blocked: cards */ }
  }, []);
  const choose = (v: 'cards' | 'roster'): void => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* not remembered, still shown */ }
  };
  const genderOf = (c: Character): Gender | 'none' => byId.get(c.id)?.gender ?? 'none';
  const count = (g: Gender | 'none' | 'all'): number => characters.filter((c) => g === 'all' || genderOf(c) === g).length;
  const shown = characters.filter((c) => {
    const q = query.trim().toLowerCase();
    const text = [c.canonicalName, ...c.aliases, ...(byId.get(c.id)?.tags ?? [])].join(' ').toLowerCase();
    return (gender === 'all' || genderOf(c) === gender) && (q === '' || text.includes(q));
  });

  return (
    <div className="dhome__stack" data-testid="character-library">
      {/* preview36's library bar (`renderCharLib`): the title with its count, one line, the search,
          the gender filter as one segmented control, and + New Character — one row. */}
      <div className="tlib__toolbar cprof__bar">
        <div className="tlib__heading">
          <h2 className="tlib__title">
            Characters Library <span className="tlib__count cprof__count" data-testid="character-count">{characters.length}<span className="visually-hidden"> characters</span></span>
          </h2>
          <p className="cprof__line">Click any card to open the full character profile.</p>
        </div>
        <input className="phx__input tlib__search" type="search" placeholder="Search characters, roles, tags…" aria-label="Search characters"
          value={query} data-testid="characters-search" onChange={(e) => setQuery(e.target.value)} />
        <div className="cprof__seg" role="group" aria-label="Gender">
          {(['all', 'male', 'female', 'non_binary', 'other', 'none'] as const).map((g) => (
            <button key={g} type="button" className={`cprof__seg-btn is-${g}${gender === g ? ' is-on' : ''}`} aria-pressed={gender === g}
              data-testid={`characters-gender-${g}`} onClick={() => setGender(g)}>
              {GENDER_SIGN[g] === '' ? null : <span aria-hidden="true">{GENDER_SIGN[g]}</span>}
              {g === 'all' ? 'All' : g === 'none' ? 'Not recorded' : GENDER_LABEL[g]} <span className="cprof__seg-n">{count(g)}</span>
            </button>
          ))}
        </div>
        <div className="tlib__toggle" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'cards'} className={`tlib__chip${view === 'cards' ? ' is-current' : ''}`} data-testid="characters-view-cards" onClick={() => choose('cards')}>Cards</button>
          <button type="button" aria-pressed={view === 'roster'} className={`tlib__chip${view === 'roster' ? ' is-current' : ''}`} data-testid="characters-view-roster" onClick={() => choose('roster')}>Roster</button>
        </div>
        <button type="button" className="button button--primary button--sm" data-testid="characters-new" onClick={() => setDialog(true)}>+ New Character</button>
      </div>
      {dialog ? (
        <div className="tlib__dialog" role="dialog" aria-label="New character" data-testid="characters-new-dialog">
          <h3 className="tlib__dialog-title">New character</h3>
          <p>Characters come from the script: the parser reads every character cue, so the roster cannot disagree with the screenplay.</p>
          <div className="tlib__dialog-actions">
            <Link className="button button--ghost button--sm" href="/scene">Revise the script in Scene Studio</Link>
            <Link className="button button--ghost button--sm" href="/performers">Add an actor</Link>
            <button type="button" className="button button--ghost button--sm" onClick={() => setDialog(false)}>Close</button>
          </div>
        </div>
      ) : null}
      {shown.length === 0 ? <p className="tlib__empty" data-testid="characters-none">No character matches.</p> : view === 'cards' ? (
        <ul className="cprof__cards" data-testid="roster">
          {shown.map((c) => {
            const p = byId.get(c.id);
            const g = p?.gender ?? null;
            return (
              <li key={c.id}>
                {/* preview36's `char-tile`: the picture with the gender mark and the name over it, the facts, the tags. */}
                <Link href={hrefFor('character', c.id)} className="cprof__card" data-testid="character-card" data-character={c.id}>
                  <div className="cprof__card-photo">
                    {p?.photoUrl == null ? <Monogram name={c.canonicalName} size="fill" /> : <img src={p.photoUrl} alt="" />}
                    {g === null ? null : (
                      <span className={`cprof__card-gender is-${g}`} title={GENDER_LABEL[g]}>
                        <span aria-hidden="true">{GENDER_SIGN[g]}</span><span className="visually-hidden">{GENDER_LABEL[g]}</span>
                      </span>
                    )}
                    <div className="cprof__card-over">
                      <strong>{c.canonicalName}</strong>
                      {p?.roleNote == null ? null : <small>{p.roleNote}</small>}
                    </div>
                  </div>
                  <p className="cprof__card-facts">
                    <span>Scenes <b>{c.sceneCount}</b></span>
                    <span>Costumes <b>{c.costumeCount}</b></span>
                    <span><span aria-hidden="true">{c.hasMeasurements ? '✓ ' : '— '}</span><span data-testid="measure-state">{c.hasMeasurements ? 'measured' : 'not measured'}</span></span>
                  </p>
                  {(p?.tags ?? []).length === 0 ? null : <p className="cprof__card-tags">{(p?.tags ?? []).slice(0, 3).map((t) => <span key={t}>{t}</span>)}</p>}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" className="cprof__card-add" data-testid="characters-add-tile" onClick={() => setDialog(true)}>
              <span className="cprof__card-add-big" aria-hidden="true">+</span>
              <b>Add New Character</b>
              <small>Characters come from the script — add one by revising it in Scene Studio.</small>
            </button>
          </li>
        </ul>
      ) : (
        <div className="roster" data-testid="roster">
          {shown.map((c) => (
            <Link key={c.id} href={hrefFor('character', c.id)} className="roster-card" data-testid="character-card" data-character={c.id}>
              <h3 className="roster-card__name">{c.canonicalName}</h3>
              <dl className="roster-card__facts">
                <div className="roster-card__fact"><dt>Scenes</dt><dd>{c.sceneCount}</dd></div>
                <div className="roster-card__fact"><dt>Speaking</dt><dd>{c.speakingSceneCount}</dd></div>
                <div className="roster-card__fact"><dt>Costumes</dt><dd>{c.costumeCount}</dd></div>
              </dl>
              {c.aliases.length > 1 ? <div className="roster-card__aliases">{c.aliases.map((a) => <span key={a} className="roster-card__alias">{a}</span>)}</div> : null}
              <div className={`roster-card__measure${c.hasMeasurements ? ' is-recorded' : ''}`} data-testid="measure-state">{c.hasMeasurements ? 'measured' : 'not measured'}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── the hero ───────────────────────────────────────────────────────────── */

export function HeroPhoto({ characterId, name, photoUrl }: { characterId: string; name: string; photoUrl: string | null }): React.ReactElement {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (file: File): Promise<void> => {
    setBusy(true);
    try {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { setError(up.error); return; }
      const r = await fetch(`/api/character-profile/${characterId}/profile`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up) });
      if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
      setError(null); toast('Photo saved'); router.refresh();
    } finally { setBusy(false); }
  };
  return (
    <div className="cprof__photo">
      {photoUrl === null ? <Monogram name={name} size="lg" /> : <img src={photoUrl} alt={name} data-testid="profile-photo" />}
      <label className="button button--ghost button--sm">
        {photoUrl === null ? 'Add photo' : 'Change photo'}
        <input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" disabled={busy} data-testid="profile-photo-file"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void save(f); }} />
      </label>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
    </div>
  );
}

export function HeroActions({ characterId }: { characterId: string }): React.ReactElement {
  const share = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(window.location.href); toast('Link copied'); } catch { toast('Copy failed — copy the address bar instead'); }
  };
  return (
    <div className="tlib__actions">
      <button type="button" className="button button--ghost button--sm" data-testid="profile-share" onClick={() => { void share(); }}>Share</button>
      <Link className="button button--ghost button--sm" href={`/designer/measurements/sheet?character=${characterId}`} data-testid="profile-export">Export spec</Link>
    </div>
  );
}

/* ── identity ───────────────────────────────────────────────────────────── */

export function ProfileForm({ characterId, profile }: { characterId: string; profile: Profile | null }): React.ReactElement {
  const router = useRouter();
  const start = { ageText: profile?.ageText ?? '', gender: profile?.gender ?? '', roleNote: profile?.roleNote ?? '', bio: profile?.bio ?? '', tags: (profile?.tags ?? []).join(', ') };
  const [form, setForm] = useState(start);
  const [saved, setSaved] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const save = async (): Promise<void> => {
    const r = await fetch(`/api/character-profile/${characterId}/profile`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ageText: form.ageText, gender: form.gender === '' ? null : form.gender, roleNote: form.roleNote, bio: form.bio,
        tags: form.tags.split(',').map((t) => t.trim()).filter((t) => t !== '') }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setError(null); setSaved(form); toast('Profile saved'); router.refresh();
  };
  const set = (k: keyof typeof start) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <section className="tprof__panel" data-testid="profile-form" data-hydrated={hydrated ? 'true' : 'false'}>
      <h3 className="tprof__panel-title">Identity</h3>
      <div className="dcreate__fields">
        <label className="dcreate__field"><span>Age, as written</span><input className="phx__input" value={form.ageText} maxLength={40} placeholder="e.g. 40s" data-testid="profile-field-age" onChange={set('ageText')} /></label>
        <label className="dcreate__field"><span>Gender</span>
          <select className="pid__select" value={form.gender} data-testid="profile-field-gender" onChange={set('gender')}>
            <option value="">Not recorded</option>
            {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABEL[g]}</option>)}
          </select>
        </label>
        <label className="dcreate__field"><span>Casting note</span><input className="phx__input" value={form.roleNote} maxLength={200} data-testid="profile-field-role" onChange={set('roleNote')} /></label>
      </div>
      <label className="dcreate__field"><span>Bio</span><textarea className="phx__input" rows={4} value={form.bio} maxLength={2000} data-testid="profile-field-bio" onChange={set('bio')} /></label>
      <label className="dcreate__field"><span>Tags, comma-separated</span><input className="phx__input" value={form.tags} data-testid="profile-field-tags" onChange={set('tags')} /></label>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      {profile === null ? null : <p className="tprof__muted">Last saved by {addedBy(profile.updatedBy, profile.updatedAt)}</p>}
      {dirty ? <div className="tlib__dialog-actions"><button type="button" className="button button--primary button--sm" data-testid="profile-save" onClick={() => { void save(); }}>Save profile</button></div> : null}
    </section>
  );
}

export function ActorContact({ actor }: { actor: Actor }): React.ReactElement {
  const [form, setForm] = useState({ phone: actor.phone ?? '', email: actor.email ?? '', agent: actor.agent ?? '' });
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    const r = await fetch(`/api/performers/${actor.id}/contact`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setError(null); toast('Contact saved');
  };
  return (
    <section className="tprof__panel" data-testid="actor-contact" data-actor={actor.id}>
      <h3 className="tprof__panel-title">Actor & contact — {actor.name}</h3>
      <p className="tprof__muted">Seen inside your organisation only. Never printed.</p>
      <div className="dcreate__fields">
        {(['phone', 'email', 'agent'] as const).map((k) => (
          <label key={k} className="dcreate__field"><span>{k === 'agent' ? 'Agent' : k === 'email' ? 'Email' : 'Phone'}</span>
            <input className="phx__input" value={form[k]} data-testid={`actor-${k}`} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <div className="tlib__dialog-actions"><button type="button" className="button button--ghost button--sm" data-testid="actor-save" onClick={() => { void save(); }}>Save contact</button></div>
    </section>
  );
}

/* ── hair & makeup ──────────────────────────────────────────────────────── */

interface HmItem { id: string; title: string; section: string; note: string | null; chosen: boolean; imageUrl: string | null; createdAt: string; createdBy: string }
const FEATURES = ['eyebrows', 'nose', 'jaw', 'lips', 'eyes', 'beard'] as const;
const SECTION_LABEL: Record<string, string> = { hair: 'Hairstyle', eyebrows: 'Eyebrows', nose: 'Nose', jaw: 'Jaw', lips: 'Lips', eyes: 'Eyes', beard: 'Beard' };
/* preview36's five starting points for the hairstyle generator (design 11148–11154), each a label and its words. */
const HAIR_PRESETS = [
  ['Low chignon', 'clean low chignon with pearl pins'],
  ['Braided crown', 'loose braided crown with baby hair'],
  ['Wet bob', 'wet-look bob with deep side part'],
  ['90s blowout', '90s blowout with curtain bangs'],
  ['Half-up regal', 'regal half-up half-down with thin braids'],
] as const;

/*
 * THE AI HAIRSTYLE GENERATOR (preview36 cp-hair; preview36 completion): the
 * image generation the Image workspace uses, within the plan's monthly
 * allowance (apps/api/src/routes/hairstyles.ts). Each picture is kept as one of
 * this character's hairstyle references and labelled as generated — by its
 * bytes, so an uploaded photograph is never labelled so. A refusal (the
 * allowance used up, no image service set up) is the server's sentence, shown
 * as it is.
 */
export function HairMakeup({ characterId }: { characterId: string }): React.ReactElement {
  const [items, setItems] = useState<HmItem[] | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  /** Which references were generated, by item id, with who drew them; null until read. */
  const [generated, setGenerated] = useState<Map<string, string> | null>(null);
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genProblem, setGenProblem] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [r, g] = await Promise.all([
      fetch(`/api/character-profile/${characterId}/hair-makeup`).catch(() => null),
      fetch(`/api/character-profile/${characterId}/hairstyles/generated`).catch(() => null),
    ]);
    if (r === null || !r.ok) { setError('Could not load references.'); return; }
    setItems(((await r.json()) as { items: HmItem[] }).items);
    if (g !== null && g.ok) {
      const body = (await g.json()) as { generated?: { itemId: string; modelLabel: string }[] };
      setGenerated(new Map((body.generated ?? []).map((x) => [x.itemId, x.modelLabel])));
    }
  }, [characterId]);
  const generate = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (generating) return;
    const words = prompt.trim();
    if (words.length < 3) { setGenProblem('Describe the hairstyle first.'); return; }
    setGenerating(true); setGenProblem(null);
    try {
      const r = await fetch(`/api/character-profile/${characterId}/hairstyles/generate`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: words }),
      });
      const body = await r.json().catch(() => null) as { message?: string; error?: string } | null;
      if (!r.ok) { setGenProblem(body?.message ?? body?.error ?? 'The picture was not made. Try again.'); return; }
      setPrompt('');
      toast('Hairstyle generated and kept with the references');
      await load();
    } catch {
      setGenProblem('The studio could not be reached. Try again.');
    } finally {
      setGenerating(false);
    }
  };
  useEffect(() => { void load(); }, [load]);
  const add = async (section: string, file: File): Promise<void> => {
    const title = (titles[section] ?? '').trim();
    if (title === '') { setError(`Give the ${SECTION_LABEL[section]?.toLowerCase()} reference a title first.`); return; }
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { setError(up.error); return; }
    const r = await fetch(`/api/character-profile/${characterId}/hair-makeup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, section, ...up }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setTitles((t) => ({ ...t, [section]: '' })); setError(null); await load();
  };
  const choose = async (id: string): Promise<void> => {
    const r = await fetch(`/api/hair-makeup/${id}/choose`, { method: 'POST' });
    if (!r.ok) { setError(await errorOf(r, 'Not chosen.')); return; }
    toast('Hairstyle chosen'); await load();
  };
  const remove = async (id: string): Promise<void> => { await fetch(`/api/library-items/${id}`, { method: 'DELETE' }); await load(); };
  const adder = (section: string) => (
    <div className="tlib__form-row">
      <input className="phx__input" placeholder="Title" aria-label={`${SECTION_LABEL[section]} reference title`} value={titles[section] ?? ''}
        data-testid={`hm-title-${section}`} onChange={(e) => setTitles((t) => ({ ...t, [section]: e.target.value }))} />
      <label className="button button--ghost button--sm">+ Add
        <input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" data-testid={`hm-file-${section}`}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void add(section, f); }} />
      </label>
    </div>
  );
  const of = (section: string): HmItem[] => (items ?? []).filter((i) => i.section === section);
  return (
    <div className="dhome__stack" data-testid="hair-makeup">
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <section className="tprof__panel" data-testid="hm-hair">
        <div className="tprof__panel-head">
          <h3 className="tprof__panel-title">Hairstyle references</h3>
        </div>
        <form className="hmgen" onSubmit={(e) => { void generate(e); }} data-testid="hm-generator" aria-label="AI hairstyle generator">
          <span className="hmgen__kicker">AI hairstyle generator</span>
          <div className="hmgen__row">
            <input className="phx__input" value={prompt} maxLength={400} placeholder="e.g. period military updo with side-swept curls"
              aria-label="Describe the hairstyle" data-testid="hm-gen-prompt" onChange={(e) => setPrompt(e.target.value)} />
            <button type="submit" className="button button--primary button--sm" disabled={generating} data-testid="hm-generate">
              {generating ? 'Generating…' : 'Generate'}
            </button>
          </div>
          <div className="hmgen__presets">
            {HAIR_PRESETS.map(([label, words]) => (
              <button key={label} type="button" className="hmgen__preset" data-testid="hm-gen-preset" data-preset={label}
                onClick={() => setPrompt(words)}>{label}</button>
            ))}
          </div>
          <p className="hmgen__note">Each picture is generated by an image service, uses one of this month&rsquo;s generations, and is kept below.</p>
          {genProblem === null ? null : <p className="tlib__error" role="alert" data-testid="hm-gen-problem">{genProblem}</p>}
        </form>
        {adder('hair')}
        {items !== null && of('hair').length === 0 ? <p className="tlib__empty">No hairstyle references yet.</p> : null}
        <ul className="dcreate__refs">
          {of('hair').map((i) => {
            const by = generated?.get(i.id);
            return (
            <li key={i.id} data-testid="hm-item" data-item={i.id} data-chosen={String(i.chosen)} data-generated={by === undefined ? 'false' : 'true'}>
              {i.imageUrl === null ? <Monogram name={i.title} /> : <img src={i.imageUrl} alt={by === undefined ? i.title : `${i.title} (generated image)`} />}
              <span>{i.title}{i.chosen ? <span className="tprof__pill"> Chosen</span> : null}
                {by === undefined ? null : <span className="tprof__pill" title={`Generated by ${by}`} data-testid="hm-generated"> Generated</span>}</span>
              <span className="tlib__actions">
                {i.chosen ? null : <button type="button" className="button button--ghost button--sm" data-testid={`hm-choose-${i.id}`} onClick={() => { void choose(i.id); }}>Choose</button>}
                <ConfirmAction label="Delete" confirmLabel="Delete reference" consequence="This reference is deleted." testid={`hm-delete-${i.id}`} onConfirm={() => { void remove(i.id); }} />
              </span>
            </li>
            );
          })}
        </ul>
      </section>
      <div className="cprof__features">
        {FEATURES.map((f) => (
          <section key={f} className="tprof__panel" data-testid={`hm-${f}`}>
            <h3 className="tprof__panel-title">{SECTION_LABEL[f]}</h3>
            <ul className="cprof__pair">
              {of(f).slice(0, 2).map((i) => (
                <li key={i.id} data-testid="hm-item" data-item={i.id}>{i.imageUrl === null ? <Monogram name={i.title} /> : <img src={i.imageUrl} alt={i.title} />}<span className="tprof__muted">{i.title}</span></li>
              ))}
            </ul>
            {of(f).length >= 2 ? null : adder(f)}
          </section>
        ))}
      </div>
    </div>
  );
}

/* ── colour palettes ────────────────────────────────────────────────────── */

interface Palette { id: string; name: string; kind: 'film' | 'scene' | 'beat' | 'personal'; sceneKey: string | null; swatches: { id: string; hex: string }[]; createdBy: string; createdAt: string }
const KIND_LABEL = { film: 'Film', scene: 'Scene', beat: 'Beat', personal: 'Personal' } as const;

export function Palettes({ characterId, scenes }: { characterId: string; scenes: { key: string; label: string }[] }): React.ReactElement {
  const [palettes, setPalettes] = useState<Palette[] | null>(null);
  const [form, setForm] = useState<{ id: string | null; name: string; kind: Palette['kind']; sceneKey: string; swatches: string[]; next: string }>(
    { id: null, name: '', kind: 'personal', sceneKey: '', swatches: [], next: COLOR.accent });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/character-profile/${characterId}/palettes`).catch(() => null);
    if (r === null || !r.ok) { setError('Could not load palettes.'); return; }
    setPalettes(((await r.json()) as { palettes: Palette[] }).palettes);
  }, [characterId]);
  useEffect(() => { void load(); }, [load]);
  const edit = (p: Palette | null): void => {
    setForm(p === null ? { id: null, name: '', kind: 'personal', sceneKey: '', swatches: [], next: COLOR.accent }
      : { id: p.id, name: p.name, kind: p.kind, sceneKey: p.sceneKey ?? '', swatches: p.swatches.map((s) => s.hex), next: COLOR.accent });
    setOpen(true);
  };
  const save = async (): Promise<void> => {
    const body = { name: form.name, kind: form.kind, sceneKey: form.kind === 'scene' && form.sceneKey !== '' ? form.sceneKey : null, swatches: form.swatches };
    const r = await fetch(form.id === null ? `/api/character-profile/${characterId}/palettes` : `/api/character-palettes/${form.id}`,
      { method: form.id === null ? 'POST' : 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setError(null); setOpen(false); toast('Palette saved'); await load();
  };
  const remove = async (id: string): Promise<void> => { await fetch(`/api/character-palettes/${id}`, { method: 'DELETE' }); await load(); };
  const validHex = /^#[0-9a-f]{6}$/.test(form.next.toLowerCase());
  return (
    <div className="dhome__stack" data-testid="palettes">
      <div className="tlib__toolbar">
        <p className="tprof__muted">{palettes === null ? 'Loading…' : `${palettes.length} palette${palettes.length === 1 ? '' : 's'}`}</p>
        <button type="button" className="button button--primary button--sm" data-testid="palette-new" onClick={() => edit(null)}>+ New palette</button>
      </div>
      {open ? (
        <section className="tprof__panel" data-testid="palette-form">
          <div className="dcreate__fields">
            <label className="dcreate__field"><span>Name</span><input className="phx__input" value={form.name} maxLength={80} data-testid="palette-name" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Kind</span>
              <select className="pid__select" value={form.kind} data-testid="palette-kind" onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value as Palette['kind'] }))}>
                {(Object.keys(KIND_LABEL) as Palette['kind'][]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </label>
            {form.kind !== 'scene' ? null : (
              <label className="dcreate__field"><span>Scene</span>
                <select className="pid__select" value={form.sceneKey} data-testid="palette-scene" onChange={(e) => setForm((f) => ({ ...f, sceneKey: e.target.value }))}>
                  <option value="">No scene</option>
                  {scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </label>
            )}
          </div>
          <div className="tlib__chips">
            {form.swatches.map((h) => (
              <button key={h} type="button" className="dcreate__swatch" style={{ background: h }} aria-label={`Remove ${h}`} title={`Remove ${h}`}
                data-testid="palette-form-swatch" onClick={() => setForm((f) => ({ ...f, swatches: f.swatches.filter((x) => x !== h) }))} />
            ))}
          </div>
          <div className="tlib__form-row">
            <input type="color" aria-label="Colour" value={validHex ? form.next.toLowerCase() : COLOR.ink} data-testid="palette-colour" onChange={(e) => setForm((f) => ({ ...f, next: e.target.value }))} />
            <input className="phx__input" aria-label="Hex" value={form.next} maxLength={7} data-testid="palette-hex" onChange={(e) => setForm((f) => ({ ...f, next: e.target.value }))} />
            <button type="button" className="button button--ghost button--sm" disabled={!validHex} data-testid="palette-add-swatch"
              onClick={() => setForm((f) => ({ ...f, swatches: f.swatches.includes(f.next.toLowerCase()) ? f.swatches : [...f.swatches, f.next.toLowerCase()] }))}>Add colour</button>
          </div>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="button button--primary button--sm" data-testid="palette-save" onClick={() => { void save(); }}>Save palette</button>
          </div>
        </section>
      ) : null}
      {palettes !== null && palettes.length === 0 && !open ? <p className="tlib__empty" data-testid="palettes-empty">No palettes yet.</p> : null}
      <ul className="dbrand__grid">
        {(palettes ?? []).map((p) => (
          <li key={p.id} className="dbrand__card" data-testid="palette" data-palette={p.id}>
            <strong>{p.name}</strong>
            <span className="tprof__muted">{KIND_LABEL[p.kind]}{p.sceneKey === null ? '' : ` · ${scenes.find((s) => s.key === p.sceneKey)?.label ?? 'a scene no longer in the script'}`} · {addedBy(p.createdBy, p.createdAt)}</span>
            <div className="tlib__chips">{p.swatches.map((s) => <span key={s.id} className="dcreate__swatch" style={{ background: s.hex }} title={s.hex} data-testid="palette-swatch" />)}</div>
            <div className="tlib__actions">
              <button type="button" className="button button--ghost button--sm" data-testid={`palette-edit-${p.id}`} onClick={() => edit(p)}>Edit</button>
              <ConfirmAction label="Delete" confirmLabel="Delete palette" consequence="This palette and its colours are deleted." testid={`palette-delete-${p.id}`} onConfirm={() => { void remove(p.id); }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── co-stars ───────────────────────────────────────────────────────────── */

export interface CoStar { id: string | null; name: string; shared: { key: string; label: string }[] }

interface SideSheet { measurements: Record<string, number | string | null> | null }

export function CoStarCards({ coStars }: { coStars: CoStar[] }): React.ReactElement {
  const [open, setOpen] = useState<CoStar | null>(null);
  const [sheet, setSheet] = useState<SideSheet | null | undefined>(undefined);
  const [actors, setActors] = useState<Actor[]>([]);
  useEffect(() => {
    if (open?.id == null) return;
    setSheet(undefined); setActors([]);
    void fetch(`/api/measurement-sheet?character=${open.id}`).then(async (r) => setSheet(r.ok ? ((await r.json()) as { sheet: SideSheet }).sheet : null));
    void fetch(`/api/character-profile/${open.id}/profile`).then(async (r) => { if (r.ok) setActors(((await r.json()) as { actors: Actor[] }).actors); });
  }, [open]);
  if (coStars.length === 0) return <p className="tlib__empty" data-testid="costar-cards-empty">No co-stars in the parser&rsquo;s cast lists.</p>;
  return (
    <div className="dcreate__split dcreate__split--wide">
      <ul className="dbrand__grid" data-testid="costar-cards">
        {coStars.map((c) => (
          <li key={c.name} className="dbrand__card" data-testid="costar-card">
            <div className="tlib__heading"><Monogram name={c.name} size="sm" /> <strong>{c.name}</strong></div>
            <span className="tprof__muted">{c.shared.length} shared scene{c.shared.length === 1 ? '' : 's'}</span>
            <button type="button" className="button button--ghost button--sm" disabled={c.id === null} data-testid={`costar-open-${c.name}`} onClick={() => setOpen(c)}>Details</button>
          </li>
        ))}
      </ul>
      {open === null ? null : (
        <aside className="tprof__panel" data-testid="costar-panel">
          <h3 className="tprof__panel-title">{open.name}</h3>
          <p className="dhome__label">Quick measurements</p>
          {sheet === undefined ? <p className="tprof__muted">Loading…</p> : sheet === null || !recordsMeasurement(sheet.measurements) ? <p className="tprof__muted">Never measured.</p> : (
            <dl className="dcreate__grid">
              {MEASUREMENT_FIELDS.filter((f) => ['heightCm', 'chestCm', 'waistCm', 'hipsCm'].includes(f.key)).map((f) => {
                const v = sheet.measurements?.[f.key] as number | null;
                return <div key={f.key}><dt>{f.label}</dt><dd>{v === null ? '—' : `${toDisplay(v, 'cm', f.kind)} ${unitLabel(f.kind, 'cm')}`}</dd></div>;
              })}
            </dl>
          )}
          <p className="dhome__label">Shared scenes</p>
          <ul>{open.shared.map((s) => <li key={s.key}>{s.label}</li>)}</ul>
          {actors.map((a) => <p key={a.id} className="tprof__muted">Played by {a.name}{a.agent === null ? '' : ` · agent ${a.agent}`}{a.phone === null ? '' : ` · ${a.phone}`}</p>)}
          {open.id === null ? null : <Link className="button button--ghost button--sm" href={hrefFor('character', open.id, { view: 'identity' })} data-testid="costar-full">Open full profile</Link>}
        </aside>
      )}
    </div>
  );
}
