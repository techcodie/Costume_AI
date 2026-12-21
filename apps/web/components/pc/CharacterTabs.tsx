'use client';

/**
 * THE TEACHER'S PROFILE TABS ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026), on the studio's own rows.
 *
 * Every field saves when you leave it (or press Enter), through the API, and
 * the screen shows what the API answered: a refusal is said in its words, and
 * a field is never shown as saved before the server has it. A text field's
 * draft is held under the row's own id, never under what is being typed, so
 * typing more than one character never loses focus.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState } from 'react';

import type { CharacterMeasurements } from '../../lib/api';
import type { Actor } from '../../lib/character-types';
import { PC_COLOUR, PC_MEASURE_GROUPS, PC_OTHER, inr, inrMinor } from '../../lib/pc';
import type { PcLook, PcMarker, PcPhoto, PcReference } from '../../lib/pc-character';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import { hrefFor } from '../../lib/entities';
import { specCsv } from './CharacterActions';
import { shirtSizeFromChest } from '../../lib/quick-size';
import type { BodyNumberField } from '../../lib/body-figure';
import { numbersOf, type RecordedGender } from '../../lib/body-view';
import { CharacterBodyCard } from '../body/CharacterBodyCard';

const JSON_HEADERS = { 'content-type': 'application/json' };

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(url, { method, headers: body === undefined ? {} : JSON_HEADERS, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) as Record<string, unknown> };
  } catch {
    return { ok: false, body: { error: 'The studio could not be reached. Nothing was saved.' } };
  }
}
const why = (b: Record<string, unknown>): string => (typeof b['error'] === 'string' ? b['error'] : 'It was not saved. Try again.');

function useNote(): [string | null, (m: string | null) => void] {
  const [m, setM] = useState<string | null>(null);
  return [m, setM];
}
const Note = ({ m, testid }: { m: string | null; testid?: string }): React.ReactElement | null =>
  m === null ? null : <p role="status" className="pc-mut" style={{ fontSize: 12.5, margin: '8px 0 0' }} data-testid={testid ?? 'pc-note'}>{m}</p>;

/** An input that saves its value when left or on Enter, keeping its own draft. */
function Field({ label, value, onSave, placeholder = '—', type = 'text', testid, cls = 'pc-ifl', disabled = false }: {
  label: string; value: string | null; onSave: (v: string) => Promise<boolean>; placeholder?: string; type?: string; testid?: string; cls?: string; disabled?: boolean;
}): React.ReactElement {
  const [draft, setDraft] = useState(value ?? '');
  const last = useRef(value ?? '');
  const id = useId();
  const commit = async (): Promise<void> => {
    if (draft === last.current) return;
    const ok = await onSave(draft);
    if (ok) last.current = draft; else setDraft(last.current);
  };
  /* His markup: the label beside the input, not around it — his label styles are not the input's. */
  return (
    <div className={cls}>
      {label === '' ? null : <label htmlFor={id}>{label}</label>}
      <input id={id} value={draft} placeholder={placeholder} type={type} disabled={disabled} data-testid={testid} aria-label={label === '' ? placeholder : undefined}
        onChange={(e) => setDraft(e.target.value)} onBlur={() => { void commit(); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
    </div>
  );
}

/* ── Overview ─────────────────────────────────────────────────────────────── */

export function OverviewTab({ characterId, projectId, name, checks, actors, plan, archived }: {
  characterId: string; projectId: string; name: string; checks: { label: string; done: boolean; tab: string; note?: string }[];
  actors: Actor[]; plan: { plannedMinor: number; costumes: number; unpriced: number } | null; archived: boolean;
}): React.ReactElement {
  const router = useRouter();
  const pct = Math.round((checks.filter((c) => c.done).length / checks.length) * 100);
  const linked = actors[0] ?? null;
  const [actor, setActor] = useState(linked?.name ?? '');
  const [email, setEmail] = useState(linked?.email ?? '');
  const [note, say] = useNote();
  const [busy, setBusy] = useState(false);

  const saveActor = async (): Promise<string | null> => {
    const wanted = actor.trim();
    if (wanted === '') return 'Type the actor’s name first.';
    let performerId = linked !== null && linked.name.toLowerCase() === wanted.toLowerCase() ? linked.id : null;
    if (performerId === null) {
      const all = await send('/api/performers', 'GET');
      const list = (all.body['performers'] as { id: string; name: string }[] | undefined) ?? [];
      performerId = list.find((p) => p.name.trim().toLowerCase() === wanted.toLowerCase())?.id ?? null;
      if (performerId === null) {
        const made = await send('/api/performers', 'POST', { name: wanted });
        if (!made.ok) return why(made.body);
        performerId = ((made.body['performer'] as { id?: string } | undefined)?.id) ?? null;
        if (performerId === null) return 'The actor was not added. Try again.';
      }
      const link = await send(`/api/characters/${characterId}/performer`, 'PUT', { performerId });
      if (!link.ok) return why(link.body);
    }
    if (email.trim() !== (linked?.email ?? '')) {
      const c = await send(`/api/performers/${performerId}/contact`, 'PATCH', { email: email.trim() });
      if (!c.ok) return why(c.body);
    }
    return null;
  };

  const save = async (): Promise<void> => {
    setBusy(true); say(null);
    const problem = await saveActor();
    setBusy(false);
    if (problem !== null) { say(problem); return; }
    say(`${actor.trim()} plays ${name}.`);
    router.refresh();
  };
  const invite = async (): Promise<void> => {
    if (email.trim() === '') { say('Add the actor’s email first'); return; }
    setBusy(true); say(null);
    const problem = await saveActor();
    if (problem !== null) { setBusy(false); say(problem); return; }
    const r = await send(`/api/project-records/${projectId}/invitations`, 'POST', { email: email.trim(), persona: 'cast', projectRole: 'cast', characterId });
    setBusy(false);
    say(r.ok ? `Invitation mailed to ${email.trim()}. They sign up from the link as ${name}’s actor.` : why(r.body));
  };

  return (
    <>
      <div className="pc-card" data-testid="pc-overview">
        <div className="pc-row">
          <div className="pc-ring" style={{ background: `conic-gradient(var(--pc-ac) ${pct}%, var(--pc-soft2) 0)` }} data-testid="pc-completeness" data-pct={pct}><span>{pct}%</span></div>
          <div><h3 style={{ fontSize: 24 }}>Profile completeness</h3><div className="pc-mono pc-mut" style={{ fontSize: 12 }}>Empty fields stay empty. They are not zero.</div></div>
        </div>
        {checks.map((c) => (
          <Link key={c.label} href={hrefFor('character', characterId, c.tab === 'overview' ? {} : { view: c.tab })} className={`pc-chk pc-a${c.done ? ' pc-d' : ''}`} data-testid="pc-check" data-done={c.done ? 'true' : 'false'}>
            <i aria-hidden="true">✓</i><span>{c.label}</span><small>{c.note ?? (c.done ? 'done' : 'to do')}</small>
          </Link>
        ))}
      </div>
      <div className="pc-card" style={{ marginTop: 14 }}>
        <h3 style={{ fontSize: 24 }}>Who plays {name}?</h3>
        <p className="pc-mut" style={{ margin: '4px 0 14px', fontSize: 13 }}>Link an actor to copy their saved sizes here, or keep these measurements for the next production they are in.</p>
        <div className="pc-f2">
          <div className="pc-fld"><label htmlFor="pc-actor">Actor</label><input id="pc-actor" value={actor} placeholder="Actor's name" onChange={(e) => setActor(e.target.value)} disabled={archived} data-testid="pc-actor" /></div>
          <div className="pc-fld"><label htmlFor="pc-actor-email">Actor&rsquo;s email</label><input id="pc-actor-email" type="email" value={email} placeholder="name@email.com" onChange={(e) => setEmail(e.target.value)} disabled={archived} data-testid="pc-actor-email" /></div>
        </div>
        <button type="button" onClick={() => { void save(); }} disabled={busy || archived} data-testid="pc-actor-save">Save</button>{' '}
        <button type="button" className="pc-pri" onClick={() => { void invite(); }} disabled={busy || archived} data-testid="pc-invite">Invite to cast portal</button>{' '}
        <span className="pc-mut" style={{ fontSize: 12 }}>They see this production&rsquo;s looks and can share their own size chart.</span>
        <Note m={note} testid="pc-actor-note" />
      </div>
      <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-character-budget-card">
        <h3 style={{ fontSize: 24 }}>Wardrobe budget</h3>
        <p className="pc-mut" style={{ margin: '4px 0 6px', fontSize: 13 }}>What this character&rsquo;s costumes are planned to cost, from the budget plan.</p>
        {plan === null ? <p className="pc-mut" style={{ fontSize: 13 }}>The budget could not be read just now.</p> : (
          <div className="pc-bgr">
            <div style={{ flex: 1 }}>
              <b className="pc-mono" data-testid="pc-character-planned">{plan.plannedMinor > 0 ? inrMinor(plan.plannedMinor) : 'No budget yet'}</b>
              <small className="pc-mono pc-mut" style={{ display: 'block' }}>
                {plan.costumes - plan.unpriced} costume{plan.costumes - plan.unpriced === 1 ? '' : 's'} priced{plan.unpriced > 0 ? ` · ${plan.unpriced} not priced yet` : ''}
              </small>
            </div>
            <Link className="pc-btn pc-a" href={`/budget?project=${projectId}`}>Plan it in Budgeting →</Link>
          </div>
        )}
      </div>
    </>
  );
}

/* ── Identity & Contact ───────────────────────────────────────────────────── */

const QS: readonly { key: string; q: string; options: readonly string[] | null }[] = [
  { key: 'qSkin', q: 'Any fabric or finish that irritates the skin?', options: null },
  { key: 'qLayers', q: 'Comfortable in a corset, wig or heavy period layers?', options: ['Yes', 'With breaks', 'No'] },
  { key: 'qAction', q: 'Will they dance, fight or run in costume?', options: ['Yes', 'Maybe', 'No'] },
  { key: 'qColours', q: 'Colours they love or refuse', options: null },
  { key: 'qOwnPieces', q: 'Do they bring their own pieces (jewellery, watch, shoes)?', options: ['Yes', 'No'] },
  { key: 'qHand', q: 'Dominant hand', options: null },
];

export function IdentityTab({ characterId, identity, ageText, archived }: {
  characterId: string; identity: Record<string, string | null>; ageText: string | null; archived: boolean;
}): React.ReactElement {
  const [values, setValues] = useState<Record<string, string | null>>(identity);
  const [note, say] = useNote();
  const put = async (key: string, v: string): Promise<boolean> => {
    const r = await send(`/api/character-profile/${characterId}/identity`, 'PUT', { [key]: v });
    if (!r.ok) { say(why(r.body)); return false; }
    setValues(r.body as Record<string, string | null>); say(null);
    return true;
  };
  const saveAge = async (v: string): Promise<boolean> => {
    const r = await send(`/api/character-profile/${characterId}/profile`, 'PUT', { ageText: v });
    if (!r.ok) { say(why(r.body)); return false; }
    return true;
  };
  const F = (label: string, key: string): React.ReactElement =>
    <Field key={key} label={label} value={values[key] ?? null} onSave={(v) => put(key, v)} testid={`pc-id-${key}`} disabled={archived} />;
  const answered = QS.filter((q) => (values[q.key] ?? null) !== null).length;
  return (
    <div className="pc-two pc-two-id" data-testid="pc-identity">
      <div className="pc-card">
        <h3 style={{ fontSize: 26 }}>Contact</h3>
        <div className="pc-grp2">Who</div>
        <div className="pc-f2">{F('Full name', 'fullName')}<Field label="Age or range" value={ageText} onSave={saveAge} testid="pc-id-age" disabled={archived} /></div>
        <div className="pc-grp2">Reach them</div>
        <div className="pc-f2">{F('Phone', 'phone')}{F('WhatsApp', 'whatsapp')}{F('Email', 'email')}{F('Agent or manager', 'agent')}</div>
        <div className="pc-grp2">Where</div>
        <div className="pc-f2">{F('City', 'city')}{F('Emergency contact', 'emergencyContact')}</div>
        {F('Shipping address for fittings', 'shippingAddress')}
        <Note m={note} testid="pc-identity-note" />
      </div>
      <div className="pc-card">
        <div className="pc-row"><h3 style={{ fontSize: 26 }}>Costume questions</h3><span className="pc-sp" />
          <span className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-qa-count">{answered} of {QS.length} answered</span></div>
        <div className="pc-bar" style={{ margin: '10px 0 4px' }}><i style={{ width: `${(answered / QS.length) * 100}%` }} /></div>
        <p className="pc-mut" style={{ fontSize: 12.5, margin: '6px 0 4px' }}>Ask at the first meeting, or send the actor the portal link. Write the blanks, or tap an answer.</p>
        {QS.map((q, i) => {
          const v = values[q.key] ?? null;
          return (
            <div key={q.key} className={`pc-qc${v !== null ? ' pc-a' : ''}`} data-testid="pc-question" data-question={q.key}>
              <span className="pc-qn">{v !== null ? '✓' : i + 1}</span>
              <div className="pc-qb"><b>{q.q}</b>
                {q.options === null ? (
                  <FillInput value={v} onSave={(x) => put(q.key, x)} testid={`pc-qa-${q.key}`} disabled={archived} />
                ) : (
                  <div className="pc-seg" role="group" aria-label={q.q}>
                    {q.options.map((o) => <button key={o} type="button" className={v === o ? 'pc-on' : ''} aria-pressed={v === o} disabled={archived}
                      onClick={() => { void put(q.key, v === o ? '' : o); }} data-testid={`pc-qa-${q.key}`} data-answer={o}>{o}</button>)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FillInput({ value, onSave, testid, disabled }: { value: string | null; onSave: (v: string) => Promise<boolean>; testid: string; disabled: boolean }): React.ReactElement {
  const [draft, setDraft] = useState(value ?? '');
  const last = useRef(value ?? '');
  return (
    <input className="pc-fill" value={draft} placeholder="write here…" disabled={disabled} data-testid={testid} aria-label="Answer"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== last.current) void onSave(draft).then((ok) => { if (ok) last.current = draft; else setDraft(last.current); }); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/* ── Gallery ──────────────────────────────────────────────────────────────── */

export function GalleryTab({ characterId, photos: initial, archived }: { characterId: string; photos: PcPhoto[]; archived: boolean }): React.ReactElement {
  const router = useRouter();
  const [photos, setPhotos] = useState(initial);
  const [note, say] = useNote();
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null): Promise<void> => {
    if (files === null || files.length === 0) return;
    setBusy(true); say(null);
    for (const file of [...files]) {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { say(up.error); break; }
      const r = await send(`/api/character-profile/${characterId}/gallery`, 'POST', up);
      if (!r.ok) { say(why(r.body)); break; }
      setPhotos((r.body['photos'] as PcPhoto[] | undefined) ?? []);
    }
    setBusy(false);
  };
  const caption = async (id: string, v: string): Promise<boolean> => {
    const r = await send(`/api/character-gallery/${id}`, 'PATCH', { caption: v });
    if (!r.ok) { say(why(r.body)); return false; }
    return true;
  };
  const remove = async (id: string): Promise<void> => {
    const r = await send(`/api/character-gallery/${id}`, 'DELETE');
    if (!r.ok) { say(why(r.body)); return; }
    setPhotos((r.body['photos'] as PcPhoto[] | undefined) ?? []);
  };
  const asProfile = async (id: string): Promise<void> => {
    const r = await send(`/api/character-gallery/${id}/profile-photo`, 'POST');
    if (!r.ok) { say(why(r.body)); return; }
    say('Profile photo changed.');
    router.refresh();
  };
  return (
    <div className="pc-card" data-testid="pc-gallery">
      <div className="pc-row">
        <div><h3 style={{ fontSize: 26 }}>Gallery</h3>
          <div className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-gallery-count">{photos.length} photo{photos.length === 1 ? '' : 's'}. Use any as the profile photo, or pick one as a hair and makeup look.</div></div>
        <span className="pc-sp" />
        {archived ? null : <label className="pc-btn" style={{ cursor: 'pointer' }}>{busy ? 'Uploading…' : '+ Upload photos'}
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} data-testid="pc-gallery-input" /></label>}
      </div>
      <Note m={note} testid="pc-gallery-note" />
      <div className="pc-gal">
        {photos.length === 0 ? <div className="pc-mut" style={{ padding: '26px 0', fontSize: 13 }}>No photos yet. Upload headshots, test shoots and previous looks.</div>
          : photos.map((g) => (
            <div key={g.id} className="pc-gi" data-testid="pc-gallery-photo" data-photo={g.id}>
              <div className="pc-im" style={{ backgroundImage: g.url === null ? undefined : `url(${g.url})` }} />
              <div className="pc-gb">
                <Field label="" value={g.caption} onSave={(v) => caption(g.id, v)} placeholder="Caption" cls="" testid="pc-gallery-caption" disabled={archived} />
                <div className="pc-row" style={{ gap: 4 }}>
                  <button type="button" className="pc-ghost" onClick={() => { void asProfile(g.id); }} disabled={archived} data-testid="pc-gallery-profile">Use as profile photo</button>
                  <span className="pc-sp" />
                  <button type="button" className="pc-ghost" aria-label="Remove this photo" onClick={() => { void remove(g.id); }} disabled={archived} data-testid="pc-gallery-remove">✕</button>
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

/* ── Measurements ─────────────────────────────────────────────────────────── */

/** His silhouette's lines, by measurement, at his heights. */
const SIL_Y: Record<string, number> = { neck: 52, shoulder: 62, chest: 84, ubust: 78, under: 92, waist: 118, hips: 142, thigh: 172, knee: 208, calf: 232, ankle: 272, head: 22 };
const MEASURE_KEYS = PC_MEASURE_GROUPS.flatMap((g) => g.items);
const ALL_FIELDS = [...MEASURE_KEYS.map((m) => m.field), ...PC_OTHER.map((o) => o.field)];

export function MeasurementsTab({ characterId, name, actor, measurements, archived, gender = null }: {
  characterId: string; name: string; actor: string; measurements: CharacterMeasurements | null; archived: boolean;
  /** The recorded gender, which gives the stand-in a woman's or a man's body until one is chosen. */
  gender?: RecordedGender | null;
}): React.ReactElement {
  const router = useRouter();
  const [m, setM] = useState<Record<string, number | string | null>>(() => {
    const src = (measurements ?? {}) as unknown as Record<string, number | string | null>;
    return Object.fromEntries(ALL_FIELDS.map((f) => [f, src[f] ?? null]));
  });
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const groups = [...PC_MEASURE_GROUPS.map((g) => g.group), 'Other'];
  const [group, setGroup] = useState('Basic');
  const [note, say] = useNote();
  const [copied, setCopied] = useState<string | null>(null);
  const filled = (f: string): boolean => m[f] !== null && m[f] !== '';
  const count = MEASURE_KEYS.filter((x) => filled(x.field)).length;
  const counts = (g: string): [number, number] => {
    if (g === 'Other') return [PC_OTHER.filter((o) => filled(o.field)).length, PC_OTHER.length];
    const items = PC_MEASURE_GROUPS.find((x) => x.group === g)?.items ?? [];
    return [items.filter((x) => filled(x.field)).length, items.length];
  };
  const k = unit === 'in' ? 1 / 2.54 : 1;
  const shown = (v: number | string | null, kg: boolean): string => (v === null || v === '' ? '' : typeof v === 'number' ? String(Math.round(v * (kg ? 1 : k) * 10) / 10) : v);

  /** The measurement route writes the whole row, so every value goes, with the one that changed. */
  const save = async (field: string, raw: string, kind: 'cm' | 'kg' | 'text'): Promise<boolean> => {
    let value: number | string | null = raw.trim() === '' ? null : raw.trim();
    if (value !== null && kind !== 'text') {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) { say('A measurement is a positive number. Leave it empty until it is measured.'); return false; }
      value = kind === 'cm' && unit === 'in' ? Math.round(n * 2.54 * 10) / 10 : Math.round(n * 10) / 10;
    }
    /* The route writes the whole row: start from what is saved NOW (the body view below may have saved since this
       page loaded), so one editor never writes the other's change back over it. */
    const latest = await send(`/api/characters/${characterId}/measurements`, 'GET');
    const saved0 = latest.ok ? ((latest.body['measurements'] ?? latest.body) as Record<string, number | string | null>) : m;
    const base = Object.fromEntries(ALL_FIELDS.map((f) => [f, saved0[f] ?? null]));
    const next = { ...base, [field]: value };
    const r = await send(`/api/characters/${characterId}/measurements`, 'PUT', { ...next, preferredUnit: unit });
    if (!r.ok) { say(why(r.body)); return false; }
    const saved = (r.body['measurements'] ?? {}) as Record<string, number | string | null>;
    setM(Object.fromEntries(ALL_FIELDS.map((f) => [f, saved[f] ?? null])));
    say(null);
    router.refresh();
    return true;
  };
  const chest = typeof m['chestCm'] === 'number' ? m['chestCm'] : null;
  const waist = typeof m['waistCm'] === 'number' ? m['waistCm'] : null;
  const at = groups.indexOf(group);
  return (
    <div className="pc-two pc-two-body" data-testid="pc-measurements">
      <div className="pc-card">
        <div className="pc-row">
          <div><h3 style={{ fontSize: 26 }}>Measurements</h3>
            <div className="pc-mono pc-mut" style={{ fontSize: 12 }}>Nobody is zero. Leave a row empty until it is measured. <span data-testid="pc-measured-count">{count} of {MEASURE_KEYS.length} measured</span></div></div>
          <span className="pc-sp" />
          <div className="pc-seg" role="group" aria-label="Unit">
            {(['cm', 'in'] as const).map((u) => <button key={u} type="button" className={unit === u ? 'pc-on' : ''} aria-pressed={unit === u} onClick={() => setUnit(u)} data-testid={`pc-unit-${u}`}>{u}</button>)}
          </div>
        </div>
        <div className="pc-mtl" role="tablist" aria-label="Sections">
          {groups.map((g) => {
            const [a, b] = counts(g);
            return (
              <div key={g} role="tab" tabIndex={0} aria-selected={g === group} className={`pc-mtn ${a === b ? 'pc-d' : a > 0 ? 'pc-p' : 'pc-e'}${a > 0 ? ' pc-f' : ''}${g === group ? ' pc-on' : ''}`}
                onClick={() => setGroup(g)} onKeyDown={(e) => { if (e.key === 'Enter') setGroup(g); }} data-testid="pc-measure-group" data-group={g}>
                <i>{a === b ? '✓' : a}</i><b>{g}</b><small>{a}/{b}</small>
              </div>
            );
          })}
        </div>
        <table style={{ marginTop: 8 }} className="pc-mt">
          <thead><tr><th>Measure</th><th style={{ textAlign: 'right' }}>Value</th><th /><th>How to measure</th></tr></thead>
          <tbody key={`${group}-${unit}`}>
            {group === 'Other' ? PC_OTHER.map((o) => (
              <tr key={o.field}><td>{o.label}</td>
                <td className="pc-v" colSpan={2}><CellInput value={shown(m[o.field] ?? null, true)} type={o.field === 'measuredOn' ? 'date' : 'text'} placeholder={o.hint || '—'}
                  onSave={(v) => save(o.field, v, 'text')} label={o.label} testid={`pc-m-${o.field}`} disabled={archived} /></td><td /></tr>
            )) : (PC_MEASURE_GROUPS.find((g) => g.group === group)?.items ?? []).map((x) => (
              <tr key={x.field} className="pc-m" data-row={x.key}>
                <td>{x.label}</td>
                <td className="pc-v"><CellInput value={shown(m[x.field] ?? null, x.unit === 'kg')} inputMode="decimal" placeholder="—"
                  onSave={(v) => save(x.field, v, x.unit === 'kg' ? 'kg' : 'cm')} label={`${x.label} in ${x.unit === 'kg' ? 'kg' : unit}`} testid={`pc-m-${x.field}`} disabled={archived} /></td>
                <td className="pc-u">{x.unit === 'kg' ? 'kg' : unit}</td><td className="pc-h">{x.hint}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Note m={note} testid="pc-measure-note" />
        <div className="pc-row" style={{ marginTop: 14 }}>
          <button type="button" disabled={at === 0} onClick={() => setGroup(groups[at - 1] ?? group)}>← Previous section</button>
          <button type="button" className="pc-pri" disabled={at === groups.length - 1} onClick={() => setGroup(groups[at + 1] ?? group)} data-testid="pc-measure-next">Next section →</button>
          <span className="pc-sp" />
          <button type="button" onClick={() => {
            void navigator.clipboard.writeText(specCsv(name, actor, m as unknown as CharacterMeasurements)).then(() => setCopied('Spec copied as CSV'), () => setCopied('Copying is not allowed in this browser'));
          }}>Copy spec (CSV)</button>
          {copied === null ? null : <span role="status" className="pc-mut pc-mono" style={{ fontSize: 11.5 }}>{copied}</span>}
        </div>
      </div>
      <CharacterBodyCard
        characterId={characterId}
        name={name}
        numbers={numbersOf(m as Partial<Record<BodyNumberField, number | null>>)}
        storedBuild={measurements?.build ?? null}
        gender={gender}
        unit={unit}
        archived={archived}
        drawing={(
          <svg className="pc-sil" viewBox="0 0 120 300" aria-label={`${count} measurements marked on the body`}>
            <g fill="none" stroke="var(--pc-soft2)" strokeWidth="1.6"><circle cx="60" cy="22" r="14" />
              <path d="M52 36v14l-26 8-4 70 10 2 8-46M68 36v14l26 8 4 70-10 2-8-46M46 60l-2 60 4 32-6 120h12l8-100 8 100h12l-6-120 4-32-2-60" /></g>
            {Object.entries(SIL_Y).map(([key, y]) => {
              const field = MEASURE_KEYS.find((x) => x.key === key)?.field ?? '';
              return <line key={key} className={`pc-mk${filled(field) ? ' pc-f' : ''}`} x1="12" x2="108" y1={y} y2={y} />;
            })}
          </svg>
        )}
        footer={(
          <div className="pc-mono pc-mut" style={{ fontSize: 11.5, marginTop: 10, textAlign: 'center' }} data-testid="pc-suggestion">
            {chest === null && waist === null ? 'Type a measurement and the body fills in.' : <>
              {[chest === null ? '' : `Shirt: ${shirtSizeFromChest(chest) ?? '—'}`,
                waist === null ? '' : `Trouser waist: ${Math.round(waist / 2.54)}"`].filter((x) => x !== '').join(' · ')}
              <br />Suggested only. Confirm at the fitting.</>}
          </div>
        )}
      />
    </div>
  );
}

function CellInput({ value, onSave, placeholder, type = 'text', inputMode, label, testid, disabled }: {
  value: string; onSave: (v: string) => Promise<boolean>; placeholder: string; type?: string; inputMode?: 'decimal'; label: string; testid: string; disabled: boolean;
}): React.ReactElement {
  const [draft, setDraft] = useState(value);
  const last = useRef(value);
  return (
    <input value={draft} placeholder={placeholder} type={type} inputMode={inputMode} aria-label={label} style={{ textAlign: 'right' }} disabled={disabled} data-testid={testid}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== last.current) void onSave(draft).then((ok) => { if (ok) last.current = draft; else setDraft(last.current); }); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/* ── Moodboard ────────────────────────────────────────────────────────────── */

export function MoodboardTab({ characterId, projectId, name, references: initial, archived }: {
  characterId: string; projectId: string; name: string; references: PcReference[]; archived: boolean;
}): React.ReactElement {
  const [refs, setRefs] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [open, setOpen] = useState<string | null>(null);
  const [note, say] = useNote();
  const [draft, setDraft] = useState<{ file: File | null; preview: string | null; caption: string; price: string; tags: string; scene: string }>({ file: null, preview: null, caption: '', price: '', tags: '', scene: '' });
  const [busy, setBusy] = useState(false);
  const tags = useMemo(() => [...new Set(refs.flatMap((r) => r.tags))], [refs]);
  const shownRefs = refs.filter((r) => filter === 'ALL' || r.tags.includes(filter));
  const total = refs.reduce((a, r) => a + (r.priceMinor ?? 0) + r.markers.reduce((s, k) => s + (k.costMinor ?? 0), 0), 0);
  const reload = async (): Promise<void> => {
    const r = await send(`/api/character-profile/${characterId}/references`, 'GET');
    if (r.ok) setRefs((r.body['references'] as PcReference[] | undefined) ?? []);
  };
  const replace = (next: PcReference | null): void => { if (next !== null) setRefs((all) => all.map((x) => (x.id === next.id ? next : x))); };

  const saveNew = async (): Promise<void> => {
    if (draft.file === null) { say('Choose a photo first'); return; }
    setBusy(true); say(null);
    const board = await send(`/api/character-profile/${characterId}/reference-board`, 'POST');
    if (!board.ok) { setBusy(false); say(why(board.body)); return; }
    const boardId = board.body['boardId'] as string;
    const up = await uploadFile(draft.file, IMAGE_TYPES, MAX_IMAGE_BYTES, projectId);
    if ('error' in up) { setBusy(false); say(up.error); return; }
    const img = await send(`/api/moodboards/${boardId}/images?projectId=${projectId}`, 'POST', up);
    if (!img.ok) { setBusy(false); say(why(img.body)); return; }
    const imageId = ((img.body['image'] as { id?: string } | undefined)?.id) ?? (img.body['id'] as string | undefined) ?? '';
    const d = await send(`/api/moodboard-images/${imageId}/reference`, 'PATCH', { caption: draft.caption, price: draft.price, tags: draft.tags, sceneLabel: draft.scene });
    setBusy(false);
    if (!d.ok) { say(`The photo is saved; its details were refused: ${why(d.body)}`); await reload(); return; }
    setDraft({ file: null, preview: null, caption: '', price: '', tags: '', scene: '' });
    setAdding(false);
    await reload();
  };
  const remove = async (r: PcReference): Promise<void> => {
    const res = await fetch(`/api/moodboards/${r.boardId}/images/${r.id}`, { method: 'DELETE' }).catch(() => null);
    if (res === null || !res.ok) { say('The reference was not removed. Try again.'); return; }
    setRefs((all) => all.filter((x) => x.id !== r.id));
  };

  const current = refs.find((r) => r.id === open) ?? null;
  return (
    <div className="pc-card" data-testid="pc-moodboard">
      <div className="pc-row">
        <div><h3 style={{ fontSize: 26 }}>Moodboard</h3>
          <div className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-mood-summary">{refs.length} reference{refs.length === 1 ? '' : 's'} · about {inr(total / 100)} in total · open one to mark scenes, locations and costs</div></div>
        <span className="pc-sp" />
        {archived ? null : <button type="button" className="pc-pri" onClick={() => setAdding(!adding)} data-testid="pc-mood-add">{adding ? 'Close' : '+ Add reference'}</button>}
      </div>
      {adding ? (
        <div className="pc-madd">
          <label className="pc-mdrop" style={draft.preview === null ? undefined : { backgroundImage: `url(${draft.preview})` }}>
            {draft.preview === null ? <>＋ Add a photo<br /><small className="pc-mut">click to choose</small></> : null}
            <input type="file" accept="image/*" hidden data-testid="pc-mood-file" onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setDraft((d) => ({ ...d, file: f, preview: f === null ? null : URL.createObjectURL(f) }));
            }} />
          </label>
          <div>
            <div className="pc-f2">
              <div className="pc-fld"><label htmlFor="pc-mood-caption">Caption</label><input id="pc-mood-caption" value={draft.caption} placeholder="e.g. Faded naval greatcoat" onChange={(e) => setDraft({ ...draft, caption: e.target.value })} data-testid="pc-mood-caption" /></div>
              <div className="pc-fld"><label htmlFor="pc-mood-price">Approximate price (₹)</label><input id="pc-mood-price" type="number" min={0} value={draft.price} placeholder="0" onChange={(e) => setDraft({ ...draft, price: e.target.value })} data-testid="pc-mood-price" /></div>
            </div>
            <div className="pc-f2">
              <div className="pc-fld"><label htmlFor="pc-mood-tags">Tags</label><input id="pc-mood-tags" value={draft.tags} placeholder="coat, wool, grey (comma separated)" onChange={(e) => setDraft({ ...draft, tags: e.target.value })} data-testid="pc-mood-tags" /></div>
              <div className="pc-fld"><label htmlFor="pc-mood-scene">Scene tag</label><input id="pc-mood-scene" value={draft.scene} placeholder="e.g. 3, 5, 9" onChange={(e) => setDraft({ ...draft, scene: e.target.value })} data-testid="pc-mood-scene" /></div>
            </div>
            <div className="pc-f2"><div className="pc-fld"><label htmlFor="pc-mood-character">Character tag</label><input id="pc-mood-character" value={name} readOnly /></div><div /></div>
            <button type="button" className="pc-pri" onClick={() => { void saveNew(); }} disabled={busy} data-testid="pc-mood-save">{busy ? 'Saving…' : 'Save to moodboard'}</button>{' '}
            <button type="button" className="pc-ghost" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </div>
      ) : null}
      <Note m={note} testid="pc-mood-note" />
      {tags.length > 0 ? (
        <div className="pc-pills" style={{ marginTop: 14 }}>
          {['ALL', ...tags].map((t) => <button key={t} type="button" className={`pc-pill${filter === t ? ' pc-on' : ''}`} onClick={() => setFilter(t)} data-testid="pc-mood-filter">{t === 'ALL' ? 'All' : t}</button>)}
        </div>
      ) : null}
      <div className="pc-mood2">
        {shownRefs.length === 0 ? <div className="pc-mut" style={{ padding: '24px 0', fontSize: 13 }}>Nothing yet. Add a photo with a caption, tags, an approximate price, and the scenes and character it is for.</div>
          : shownRefs.map((r) => {
            const cost = r.markers.reduce((s, k) => s + (k.costMinor ?? 0), 0);
            return (
              <div key={r.id} className="pc-mt2" data-testid="pc-reference" data-reference={r.id} onClick={() => setOpen(r.id)} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') setOpen(r.id); }}>
                <div className="pc-im" style={r.url === null ? undefined : { backgroundImage: `url(${r.url})` }} />
                <div className="pc-bd"><b>{r.caption ?? 'Untitled'}</b>
                  {r.tags.map((t) => <span key={t} className="pc-tg">{t}</span>)}
                  {r.sceneLabel === null ? null : <span className="pc-tg pc-sc">Scene {r.sceneLabel}</span>}
                  <span className="pc-tg pc-ch">{name}</span>
                  {r.markers.length > 0 ? <div className="pc-mk">{r.markers.length} marker{r.markers.length > 1 ? 's' : ''}{r.editedUrl === null ? '' : ' · edited version added'}{cost > 0 ? ` · ${inrMinor(cost)}` : ''}</div> : null}
                  {r.priceMinor === null ? null : <div className="pc-pr">~ {inrMinor(r.priceMinor)}</div>}
                </div>
                {archived ? null : <u role="button" aria-label="Remove this reference" onClick={(e) => { e.stopPropagation(); void remove(r); }}>✕</u>}
              </div>
            );
          })}
      </div>
      {current === null ? null : <ReferenceModal r={current} projectId={projectId} archived={archived} onClose={() => setOpen(null)} onChange={replace} />}
    </div>
  );
}

function ReferenceModal({ r, projectId, archived, onClose, onChange }: {
  r: PcReference; projectId: string; archived: boolean; onClose: () => void; onChange: (next: PcReference | null) => void;
}): React.ReactElement {
  const [note, say] = useNote();
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [pendingNote, setPendingNote] = useState('');
  const total = r.markers.reduce((a, m) => a + (m.costMinor ?? 0), 0);
  const result = (b: Record<string, unknown>): void => onChange((b['reference'] as PcReference | null | undefined) ?? null);
  const drop = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (archived) return;
    const box = e.currentTarget.getBoundingClientRect();
    setPending({ x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)), y: Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) });
    setPendingNote('');
  };
  const savePending = async (): Promise<void> => {
    if (pending === null) return;
    if (pendingNote.trim() === '') { say('Say what the marker marks — the garment or a remark.'); return; }
    const res = await send(`/api/moodboard-images/${r.id}/markers`, 'POST', { x: pending.x, y: pending.y, note: pendingNote });
    if (!res.ok) { say(why(res.body)); return; }
    setPending(null); say(null); result(res.body);
  };
  const patchMarker = async (m: PcMarker, field: string, v: string): Promise<boolean> => {
    const res = await send(`/api/moodboard-markers/${m.id}`, 'PATCH', { [field]: v });
    if (!res.ok) { say(why(res.body)); return false; }
    result(res.body);
    return true;
  };
  const removeMarker = async (m: PcMarker): Promise<void> => {
    const res = await send(`/api/moodboard-markers/${m.id}`, 'DELETE');
    if (res.ok) result(res.body); else say(why(res.body));
  };
  const saveChange = async (v: string): Promise<boolean> => {
    const res = await send(`/api/moodboard-images/${r.id}/reference`, 'PATCH', { changeNote: v });
    if (!res.ok) { say(why(res.body)); return false; }
    result(res.body);
    return true;
  };
  const uploadEdited = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES, projectId);
    if ('error' in up) { say(up.error); return; }
    const res = await send(`/api/moodboard-images/${r.id}/edited`, 'PUT', up);
    if (!res.ok) { say(why(res.body)); return; }
    onChange({ ...r, editedUrl: (res.body['editedUrl'] as string | null) ?? null });
  };
  const removeEdited = async (): Promise<void> => {
    const res = await send(`/api/moodboard-images/${r.id}/edited`, 'DELETE');
    if (res.ok) onChange({ ...r, editedUrl: null }); else say(why(res.body));
  };
  const step2 = r.editedUrl !== null || (r.changeNote ?? '') !== '';
  const step3 = r.markers.length > 0;
  return (
    <div className="pc-mvo" role="dialog" aria-modal="true" aria-label={r.caption ?? 'Reference'} data-testid="pc-reference-modal"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="pc-mvbg" onClick={onClose} />
      <div className="pc-mvb">
        <div className="pc-row">
          <div><h3 style={{ fontSize: 26 }}>{r.caption ?? 'Untitled'}</h3>
            <div className="pc-mono pc-mut" style={{ fontSize: 12 }}>Click the raw image to drop a marker, then note the garment, scene, location and average cost.</div></div>
          <span className="pc-sp" />
          <button type="button" className="pc-pri" onClick={onClose} data-testid="pc-reference-done">Done</button>
        </div>
        <div className="pc-mtl3">
          <div className="pc-mst pc-on"><i>1</i>Raw reference</div><span className="pc-ln" />
          <div className={`pc-mst${step2 ? ' pc-on' : ''}`}><i>2</i>What we change</div><span className="pc-ln" />
          <div className={`pc-mst${step3 ? ' pc-on' : ''}`}><i>3</i>Logged for scenes</div>
        </div>
        <div className="pc-mvg">
          <div>
            <div className="pc-lab" style={{ marginBottom: 6 }}>1 · Raw image</div>
            <div className="pc-pinimg pc-pp" onClick={drop} data-testid="pc-reference-raw">
              {r.url === null ? <div className="pc-noimg" /> : <img src={r.url} alt={r.caption ?? 'Reference'} draggable={false} />}
              {r.markers.map((m, j) => <span key={m.id} className="pc-pin" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}>{j + 1}</span>)}
              {pending === null ? null : <span className="pc-pin" style={{ left: `${pending.x * 100}%`, top: `${pending.y * 100}%` }}>{r.markers.length + 1}</span>}
            </div>
          </div>
          <div>
            <div className="pc-lab" style={{ marginBottom: 6 }}>2 · Our version, after the edit</div>
            {r.editedUrl !== null ? <>
              <div className="pc-pinimg"><img src={r.editedUrl} alt="The edited look" /></div>
              {archived ? null : <button type="button" className="pc-ghost" onClick={() => { void removeEdited(); }} data-testid="pc-edited-remove">Remove edited image</button>}
            </> : archived ? <p className="pc-mut">No edited look yet.</p> : (
              <label className="pc-mdrop2">+ Upload the edited look<input type="file" accept="image/*" hidden onChange={(e) => { void uploadEdited(e.target.files?.[0]); e.target.value = ''; }} data-testid="pc-edited-input" /></label>
            )}
            <div className="pc-fld" style={{ margin: '10px 0 0' }}>
              <ChangeNote value={r.changeNote} onSave={saveChange} disabled={archived} />
            </div>
          </div>
        </div>
        <div className="pc-lab" style={{ margin: '20px 0 6px' }}>3 · Markers · {r.markers.length} · average cost {inrMinor(total)}</div>
        <Note m={note} testid="pc-reference-note" />
        <table data-testid="pc-markers">
          <thead><tr><th>#</th><th>Garment or remark</th><th>Scene</th><th>Location</th><th>Avg cost (₹)</th><th /></tr></thead>
          <tbody>
            {r.markers.map((m, j) => (
              <tr key={m.id} data-testid="pc-marker" data-marker={m.id}>
                <td>{j + 1}</td>
                <td><CellText value={m.note} placeholder="e.g. coat for the war room" onSave={(v) => patchMarker(m, 'note', v)} disabled={archived} testid="pc-marker-note" /></td>
                <td><CellText value={m.sceneLabel ?? ''} placeholder="e.g. 5" onSave={(v) => patchMarker(m, 'sceneLabel', v)} disabled={archived} testid="pc-marker-scene" /></td>
                <td><CellText value={m.location ?? ''} placeholder="e.g. War room" onSave={(v) => patchMarker(m, 'location', v)} disabled={archived} testid="pc-marker-location" /></td>
                <td><CellText value={m.costMinor === null ? '' : String(m.costMinor / 100)} placeholder="0" type="number" onSave={(v) => patchMarker(m, 'cost', v)} disabled={archived} testid="pc-marker-cost" /></td>
                <td>{archived ? null : <button type="button" className="pc-ghost" aria-label={`Remove marker ${j + 1}`} onClick={() => { void removeMarker(m); }}>✕</button>}</td>
              </tr>
            ))}
            {pending === null ? null : (
              <tr data-testid="pc-marker-pending">
                <td>{r.markers.length + 1}</td>
                <td colSpan={4}><input autoFocus value={pendingNote} placeholder="e.g. coat for the war room — then press Enter" aria-label="Garment or remark"
                  onChange={(e) => setPendingNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void savePending(); if (e.key === 'Escape') { e.stopPropagation(); setPending(null); } }}
                  data-testid="pc-marker-new-note" /></td>
                <td><button type="button" className="pc-pri" onClick={() => { void savePending(); }} data-testid="pc-marker-add">Add</button></td>
              </tr>
            )}
            {r.markers.length === 0 && pending === null ? <tr><td colSpan={6} className="pc-mut" style={{ padding: '14px 10px' }}>No markers yet. Click the raw image.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ChangeNote({ value, onSave, disabled }: { value: string | null; onSave: (v: string) => Promise<boolean>; disabled: boolean }): React.ReactElement {
  const [draft, setDraft] = useState(value ?? '');
  const last = useRef(value ?? '');
  return (
    <>
      <label htmlFor="pc-change-note">What needs to change</label>
      <textarea id="pc-change-note" value={draft} placeholder="e.g. Shorten the hem, stand-up collar, desaturate the colour…" disabled={disabled} data-testid="pc-change-note"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== last.current) void onSave(draft).then((ok) => { if (ok) last.current = draft; else setDraft(last.current); }); }} />
    </>
  );
}

function CellText({ value, placeholder, onSave, type = 'text', disabled, testid }: {
  value: string; placeholder: string; onSave: (v: string) => Promise<boolean>; type?: string; disabled: boolean; testid: string;
}): React.ReactElement {
  const [draft, setDraft] = useState(value);
  const last = useRef(value);
  return (
    <input value={draft} placeholder={placeholder} type={type} min={type === 'number' ? 0 : undefined} disabled={disabled} data-testid={testid} aria-label={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { if (draft !== last.current) void onSave(draft).then((ok) => { if (ok) last.current = draft; else setDraft(last.current); }); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/* ── Hair & Makeup ────────────────────────────────────────────────────────── */

type LookTab = 'Scenes' | 'Hair' | 'Makeup' | 'Notes';
const LOOK_TABS: Record<LookTab, readonly [string, string, string][]> = {
  Scenes: [['scenes', 'Scenes this look appears in', 'e.g. 3, 5, 9'], ['when', 'Time of day or story day', 'e.g. Day 2, morning'], ['wornWith', 'Worn with costume', 'e.g. Costume 2']],
  Hair: [['hairStyle', 'Style', 'Slicked back, loose waves…'], ['hairColour', 'Colour', 'Natural, silver grey…'], ['hairLength', 'Length', 'Short, shoulder…'], ['wig', 'Wig or extensions', 'Yes, lace front / No'], ['products', 'Products to use or avoid', '—']],
  Makeup: [['makeupBase', 'Base and skin shade', 'Foundation shade'], ['makeupEyes', 'Eyes', '—'], ['makeupLips', 'Lips', '—'], ['prosthetics', 'Prosthetics, scars, tattoos', '—'], ['makeupNotes', 'Other makeup notes', '—']],
  Notes: [['continuity', 'What must match from scene to scene', 'Continuity notes']],
};

export function HairMakeupTab({ characterId, looks: initial, gallery, identity, archived }: {
  characterId: string; looks: PcLook[]; gallery: PcPhoto[]; identity: Record<string, string | null>; archived: boolean;
}): React.ReactElement {
  const [looks, setLooks] = useState(initial);
  const [at, setAt] = useState<string | null>(initial[0]?.id ?? null);
  const [ltab, setLtab] = useState<keyof typeof LOOK_TABS>('Scenes');
  const [note, say] = useNote();
  const car = useRef<HTMLDivElement>(null);
  const look = looks.find((l) => l.id === at) ?? null;
  const has = (l: PcLook, t: keyof typeof LOOK_TABS): boolean => LOOK_TABS[t].some(([k]) => (l[k] ?? null) !== null);
  const add = async (): Promise<void> => {
    const r = await send(`/api/character-profile/${characterId}/looks`, 'POST', { name: `Look ${looks.length + 1}` });
    if (!r.ok) { say(why(r.body)); return; }
    setLooks((r.body['looks'] as PcLook[] | undefined) ?? []);
    setAt((r.body['id'] as string | undefined) ?? null);
    setLtab('Scenes');
  };
  const patch = async (body: Record<string, unknown>): Promise<boolean> => {
    if (look === null) return false;
    const r = await send(`/api/character-looks/${look.id}`, 'PATCH', body);
    if (!r.ok) { say(why(r.body)); return false; }
    setLooks((r.body['looks'] as PcLook[] | undefined) ?? []); say(null);
    return true;
  };
  const remove = async (): Promise<void> => {
    if (look === null) return;
    const r = await send(`/api/character-looks/${look.id}`, 'DELETE');
    if (!r.ok) { say(why(r.body)); return; }
    const next = (r.body['looks'] as PcLook[] | undefined) ?? [];
    setLooks(next); setAt(next[0]?.id ?? null);
  };
  const person = async (key: string, v: string): Promise<boolean> => {
    const r = await send(`/api/character-profile/${characterId}/identity`, 'PUT', { [key]: v });
    if (!r.ok) { say(why(r.body)); return false; }
    return true;
  };
  return (
    <div className="pc-card" data-testid="pc-hair-makeup">
      <div className="pc-row"><h3 style={{ fontSize: 26 }}>Hair and makeup looks</h3><span className="pc-sp" />
        {archived ? null : <button type="button" className="pc-pri" onClick={() => { void add(); }} data-testid="pc-look-add">+ Add look</button>}</div>
      <div className="pc-lab" style={{ marginTop: 14 }}>Pick a face or look from the gallery</div>
      {gallery.length === 0 ? (
        <div className="pc-mut" style={{ fontSize: 13, margin: '12px 0' }}>Upload photos in the Gallery to pick a look from them. <Link href={hrefFor('character', characterId, { view: 'gallery' })} className="pc-a" style={{ textDecoration: 'underline' }}>Open Gallery</Link></div>
      ) : (
        <div className="pc-carw2">
          <button type="button" className="pc-arw" aria-label="Scroll the gallery back" onClick={() => car.current?.scrollBy({ left: -240, behavior: 'smooth' })}>‹</button>
          <div className="pc-gcar" ref={car}>
            {gallery.map((g, i) => (
              <button key={g.id} type="button" className={`pc-gth${look?.galleryId === g.id ? ' pc-on' : ''}`} style={g.url === null ? undefined : { backgroundImage: `url(${g.url})` }}
                title={g.caption ?? `Photo ${i + 1}`} aria-label={`Use ${g.caption ?? `photo ${i + 1}`} for this look`} disabled={archived || look === null}
                onClick={() => { void patch({ galleryId: g.id }); }} data-testid="pc-look-photo" data-photo={g.id} />
            ))}
          </div>
          <button type="button" className="pc-arw" aria-label="Scroll the gallery on" onClick={() => car.current?.scrollBy({ left: 240, behavior: 'smooth' })}>›</button>
        </div>
      )}
      <div className="pc-lk">
        {looks.length === 0 ? <span className="pc-mut" style={{ fontSize: 13 }}>No looks yet. Tap a photo above, or add a look.</span>
          : looks.map((l) => (
            <button key={l.id} type="button" className={`pc-lkb${l.id === at ? ' pc-on' : ''}`} onClick={() => setAt(l.id)} data-testid="pc-look" data-look={l.id}>
              {l.photoUrl === null ? null : <img src={l.photoUrl} alt="" />}{(l['name'] as string | null) ?? 'Unnamed look'}
            </button>
          ))}
      </div>
      <Note m={note} testid="pc-look-note" />
      {look === null ? null : (
        <div className="pc-row" style={{ alignItems: 'flex-start', gap: 22, marginTop: 14, flexWrap: 'nowrap' }} key={look.id}>
          <div className="pc-lkref" style={look.photoUrl === null ? undefined : { backgroundImage: `url(${look.photoUrl})` }}>{look.photoUrl === null ? <>Tap a gallery photo<br />to attach it</> : null}</div>
          <div style={{ flex: 1 }}>
            <div style={{ maxWidth: 420 }}><Field label="Look name" value={(look['name'] as string | null) ?? null} placeholder="e.g. Day office" onSave={(v) => patch({ name: v })} testid="pc-look-name" disabled={archived} /></div>
            <div className="pc-tabs pc-sm" style={{ margin: '10px 0 14px' }} role="tablist">
              {(Object.keys(LOOK_TABS) as (keyof typeof LOOK_TABS)[]).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={ltab === t} className={`${ltab === t ? 'pc-on' : ''}${has(look, t) ? ' pc-f' : ''}`} onClick={() => setLtab(t)} data-testid="pc-look-tab" data-tab={t}>{t}</button>
              ))}
            </div>
            <div className="pc-f2" key={`${look.id}-${ltab}`}>
              {LOOK_TABS[ltab].map(([k, label, ph]) => <Field key={k} label={label} value={(look[k] as string | null) ?? null} placeholder={ph} onSave={(v) => patch({ [k]: v })} testid={`pc-look-${k}`} disabled={archived} />)}
            </div>
            {archived ? null : <button type="button" className="pc-ghost" onClick={() => { void remove(); }} data-testid="pc-look-delete">Delete this look</button>}
          </div>
        </div>
      )}
      <div className="pc-grp2" style={{ marginTop: 26 }}>About the person</div>
      <div className="pc-f3">
        {([['hairNatural', 'Natural hair colour and length'], ['skinShade', 'Foundation shade or skin tone'], ['productAllergies', 'Allergies to products'], ['hairChanges', 'Colouring, cutting or wig allowed?']] as const).map(([k, label]) => (
          <Field key={k} label={label} value={identity[k] ?? null} onSave={(v) => person(k, v)} testid={`pc-person-${k}`} disabled={archived} />
        ))}
      </div>
    </div>
  );
}

/* ── Colour Palettes ──────────────────────────────────────────────────────── */

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h: string): string => (HEX.test(h) ? `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})` : '');

export function PalettesTab({ characterId, colours, archived }: { characterId: string; colours: { suit: string[]; avoid: string[] }; archived: boolean }): React.ReactElement {
  const [lists, setLists] = useState(colours);
  const [pick, setPick] = useState<{ suit: string; avoid: string }>({ suit: PC_COLOUR.pickStart, avoid: PC_COLOUR.pickStart });
  const [note, say] = useNote();
  const add = async (list: 'suit' | 'avoid'): Promise<void> => {
    if (!HEX.test(pick[list])) { say('A colour code is # and six letters or digits.'); return; }
    const r = await send(`/api/character-profile/${characterId}/colours`, 'POST', { list, hex: pick[list] });
    if (!r.ok) { say(why(r.body)); return; }
    setLists(r.body as { suit: string[]; avoid: string[] }); say(null);
  };
  const remove = async (list: 'suit' | 'avoid', hex: string): Promise<void> => {
    const r = await send(`/api/character-profile/${characterId}/colours/${list}/${hex.replace('#', '')}`, 'DELETE');
    if (!r.ok) { say(why(r.body)); return; }
    setLists(r.body as { suit: string[]; avoid: string[] });
  };
  return (
    <div className="pc-card" data-testid="pc-palettes">
      <h3 style={{ fontSize: 26 }}>Colour palettes</h3>
      <p className="pc-mut" style={{ margin: '4px 0', fontSize: 13 }}>Pick a colour in the viewer, check its code, then add it. Click a swatch to remove it.</p>
      {(['suit', 'avoid'] as const).map((list) => (
        <div key={list} data-testid="pc-colour-list" data-list={list}>
          <div className="pc-lab" style={{ margin: '20px 0 10px' }}>{list === 'suit' ? 'Colours that suit' : 'Colours to avoid'}</div>
          <div className="pc-pal3">
            {lists[list].length === 0 ? <span className="pc-mut" style={{ fontSize: 12.5 }}>None yet</span>
              : lists[list].map((c) => (
                <button key={c} type="button" className="pc-sw3" onClick={() => { if (!archived) void remove(list, c); }} aria-label={`Remove ${c.toUpperCase()}`} data-testid="pc-swatch" data-hex={c}>
                  <i style={{ background: c }} /><span>{c.toUpperCase()}</span>
                </button>
              ))}
          </div>
          {archived ? null : (
            <div className="pc-cpick">
              <input type="color" value={HEX.test(pick[list]) ? pick[list] : PC_COLOUR.pickFallback} aria-label="Pick a colour" onChange={(e) => setPick({ ...pick, [list]: e.target.value })} />
              <input className="pc-hexi" value={pick[list].toUpperCase()} maxLength={7} aria-label="Colour code" onChange={(e) => setPick({ ...pick, [list]: e.target.value })} data-testid={`pc-hex-${list}`} />
              <span className="pc-mono pc-mut" style={{ fontSize: 12, minWidth: 110 }}>{rgb(pick[list])}</span>
              <button type="button" className="pc-pri" onClick={() => { void add(list); }} data-testid={`pc-colour-add-${list}`}>Add colour</button>
            </div>
          )}
        </div>
      ))}
      <Note m={note} testid="pc-palette-note" />
    </div>
  );
}
