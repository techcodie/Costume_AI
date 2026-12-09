'use client';

/**
 * THE TEACHER'S NEW PROJECT ("CostumeAI · Projects, Characters & Scene
 * Studio", 2 December 2026): seven steps down the left, one question card in
 * the middle, and on the right the production brief, filling in as you
 * answer. "Download brief (PDF)" prints that brief; "Create project" saves it.
 *
 * ── WHAT CREATE SAVES, IN ORDER ──
 *
 *   1  the production house: one already in the directory, matched by its
 *      name, or a new one with its city;
 *   2  the production: title, kind of work, house, then its director;
 *   3  its brief (the details record, 0148);
 *   4  the team members, each filed under the department of his role;
 *   5  the star cast as planned — never a character: characters are what the
 *      parser reads off the script;
 *   6  the wardrobe target, as the budget's own target;
 *   7  and it becomes the production you are in, as + New Project always did.
 *
 * The first refusal stops the rest, and the message names what is already
 * saved, so nothing is left half-done without a word.
 *
 * ── WHAT IS NOT INVENTED ──
 *
 * His sourcing sliders open at his weights. They are saved only once you
 * move one; until then the brief says the mix is not chosen. His brief number
 * counts his sample projects; a draft brief here says DRAFT, and has no number
 * until there is a production to number it by.
 */
import { useMemo, useState } from 'react';

import {
  PC_ABOUT, PC_ABOUT_DEFAULT, PC_BILLINGS, PC_MIX, PC_ROLES, PC_STEPS, PC_SUBS, PC_TYPES, inr, type Billing,
} from '../../lib/pc';
import { saveRecord } from '../../lib/use-record';
import { blankDraft, detailsFrom, wardrobeRupees, type Draft } from '../../lib/pc-brief';
import { newId } from '../../lib/new-id';
import { hrefFor } from '../../lib/entities';
import { plural } from '../../lib/sizes';

export interface WizardHouse { id: string; name: string; city: string | null }

const num = (v: string): number => (v.trim() === '' || !Number.isFinite(Number(v)) ? 0 : Number(v));
const wardrobe = wardrobeRupees;
const typeName = (key: string): string => PC_TYPES.find((t) => t.key === key)?.label ?? '';
const mixSum = (d: Draft): number => PC_MIX.reduce((a, m) => a + d.mix[m.key], 0) || 1;

async function said(r: Response, what: string): Promise<string> {
  const b = await r.json().catch(() => null) as { error?: string; detail?: string } | null;
  return `${what} was refused: ${b?.detail ?? b?.error ?? `the server answered ${r.status}`}.`;
}

/* ── the brief, as his docHTML draws it ──────────────────────────────────── */

export function BriefDoc({ d, today, print = false }: { d: Draft; today: string; print?: boolean }): React.ReactElement {
  const w = wardrobe(d);
  const pb = num(d.pbud);
  const sum = mixSum(d);
  const answers: [string, string][] = ([
    ['Type', typeName(d.type)], ['Title', d.title], ['Genre', d.genre], ['Language', d.lang], ['Era or setting', d.era],
    ['Production house', d.house], ['City', d.city], ['Director', d.director], ['Costume lead', d.lead], ['Email', d.email],
    ['Phone', d.phone], ['WhatsApp', d.wa], ['First fitting', d.fitting], ['Shoot starts', d.shoot],
  ] as [string, string][]).filter((x) => x[1].trim() !== '');
  const nums: [string, string][] = ([
    ['Team', d.team || (d.members.length > 0 ? String(d.members.length) : '')], ['Star cast', d.cast.length > 0 ? String(d.cast.length) : d.castN],
    ['Scripts', d.scripts], ['Scenes', d.scenes], ['Shoot days', d.days], ['Locations', d.locs],
  ] as [string, string][]).filter((x) => x[1].trim() !== '');
  const contact = [d.email, d.phone, d.wa === '' ? '' : `WhatsApp ${d.wa}`].filter((x) => x !== '');
  return (
    <div className={`pc-dk${print ? ' pc-print-brief' : ''}`} data-testid="pc-brief">
      <div className="pc-dkh">
        <div><div className="pc-dkb">{d.house || 'Your production house'}</div>
          <div className="pc-dks">{d.city === '' ? '' : `${d.city.toUpperCase()} · `}COSTUME DEPARTMENT · PRODUCTION BRIEF</div></div>
        <div className="pc-dkr"><b>DRAFT BRIEF</b>{today}</div>
      </div>
      <div className="pc-dkc">{contact.length > 0 ? contact.join('   ·   ') : 'Contact details appear here as you type them'}</div>
      <div className="pc-dkbd">
        <div className="pc-dkt">{d.title || 'Untitled project'}</div><span className="pc-dkty">{typeName(d.type) || 'Type not chosen'}</span>
        {nums.length > 0 ? <div className="pc-dkn">{nums.map((n) => <div key={n[0]}><b>{n[1]}</b><span>{n[0]}</span></div>)}</div> : null}
        {d.sub !== '' ? <><div className="pc-dks2" style={{ marginTop: 0 }}>Category</div><div className="pc-dkp"><span><b>{typeName(d.type)}</b> · {d.sub}</span></div></> : null}
        {d.about.trim() !== '' ? <><div className="pc-dks2">Overall</div><div style={{ whiteSpace: 'pre-wrap' }}>{d.about}</div></> : null}
        <div className="pc-dks2">Answers · {answers.length}</div>
        <div className="pc-dka">{answers.length > 0 ? answers.map((a) => <div key={a[0]} className="pc-dkx"><small>{a[0]}</small><b>{a[1]}</b></div>)
          : <span className="pc-mut">Nothing answered yet.</span>}</div>
        {d.members.length > 0 || d.cast.length > 0 ? <>
          <div className="pc-dks2">Team and star cast</div>
          {d.members.length > 0 ? <div className="pc-dkp" style={{ marginBottom: 8 }}>{d.members.map((m) => <span key={m.id}><b>{m.n}</b> · {m.r}</span>)}</div> : null}
          {d.cast.length > 0 ? <div className="pc-dkp">{d.cast.map((m) => <span key={m.id}><b>{m.a}</b> as {m.c}{m.t === '' ? '' : ` · ${m.t}`}</span>)}</div> : null}
        </> : null}
        <div className="pc-dks2">Budget and sourcing</div>
        <div className="pc-dka" style={{ marginBottom: 12 }}>
          <div className="pc-dkx"><small>Movie budget · optional</small><b>{pb > 0 ? inr(pb) : 'Not shared'}</b></div>
          <div className="pc-dkx"><small>Costume budget</small><b>{w > 0 ? inr(w) : 'Not set'}
            {d.wmode === 'pct' && pb > 0 ? ` · ${d.pct}% of movie` : pb > 0 && w > 0 ? ` · ${((w / pb) * 100).toFixed(1)}% of movie` : ''}</b></div>
        </div>
        {d.mixTouched ? <>
          <div className="pc-dkm">{PC_MIX.map((m) => <i key={m.key} style={{ width: `${(d.mix[m.key] / sum) * 100}%`, background: m.colour }} />)}</div>
          <div className="pc-dkl">{PC_MIX.map((m) => <span key={m.key}><span style={{ color: m.colour }}>●</span> {m.label} {Math.round((d.mix[m.key] / sum) * 100)}%{w > 0 ? ` · ${inr((w * d.mix[m.key]) / sum)}` : ''}</span>)}</div>
        </> : <div className="pc-mut" style={{ fontSize: 12.5 }} data-testid="pc-brief-mix-unset">Sourcing mix not chosen yet.</div>}
        {d.remarks.trim() !== '' ? <><div className="pc-dks2">Remarks</div><div style={{ whiteSpace: 'pre-wrap' }}>{d.remarks}</div></> : null}
      </div>
      <div className="pc-dkf"><span>Prepared with CostumeAI</span><span>{d.house}{d.phone === '' ? '' : ` · ${d.phone}`}</span><span>Page 1 of 1</span></div>
    </div>
  );
}

/* ── the wizard ───────────────────────────────────────────────────────────── */

/** "Edit the brief": the production and what it already keeps, so a save changes only what the wizard asks. */
export interface WizardEdit {
  projectId: string; initial: Draft; houseId: string | null; contentType: string | null; title: string; director: string | null;
  details: Record<string, unknown>; targetMinor: number | null;
}

export function NewProjectWizard({ houses, initialType, initialHouseId, today, edit = null }: {
  houses: WizardHouse[] | null; initialType: string | null; initialHouseId: string | null; today: string; edit?: WizardEdit | null;
}): React.ReactElement {
  const preset = houses?.find((h) => h.id === initialHouseId) ?? null;
  const [d, setD] = useState<Draft>(() => edit?.initial ?? blankDraft(initialType ?? '', preset));
  const [step, setStep] = useState(0);
  const [max, setMax] = useState(edit === null ? 0 : PC_STEPS.length - 1);
  const [member, setMember] = useState({ n: '', r: PC_ROLES[0]?.role ?? 'Director' });
  const [star, setStar] = useState<{ a: string; c: string; t: Billing }>({ a: '', c: '', t: 'Lead' });
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]): void => setD((x) => ({ ...x, [k]: v }));
  /* A new production needs its kind of work and a title; an existing one may never have had a kind chosen, and
     editing its brief must not be blocked by that. */
  const need = (i: number): boolean => (i === 0 ? (edit !== null || d.type !== '') && d.title.trim() !== '' : true);
  const go = (i: number): void => {
    if (i <= max || need(step)) { setStep(i); setMax((m) => Math.max(m, i)); }
  };
  const next = (): void => {
    if (!need(step)) return;
    setStep(step + 1); setMax((m) => Math.max(m, step + 1));
    window.scrollTo({ top: 0 });
  };
  const matched = useMemo(() => houses?.find((h) => h.name.trim().toLowerCase() === d.house.trim().toLowerCase()) ?? null, [houses, d.house]);

  /* His step summaries under each step's name. */
  const stepSum = (i: number): string => [
    d.type !== '' && d.title !== '' ? `${typeName(d.type)} · ${d.title}` : '',
    d.house !== '' ? d.house + (d.director !== '' ? ` · ${d.director}` : '') : '',
    d.members.length > 0 || d.team !== '' ? `${d.team || d.members.length} people` : '',
    d.cast.length > 0 ? `${d.cast.length} cast added` : '',
    d.scenes !== '' || d.scripts !== '' ? `${d.scenes || '?'} scenes · ${d.scripts || '?'} scripts` : '',
    wardrobe(d) > 0 ? `${inr(wardrobe(d))} wardrobe` : '',
    '',
  ][i] ?? '';

  const F = ({ label, k, ph, type, hint, testid }: { label: string; k: keyof Draft; ph?: string; type?: string; hint?: string; testid?: string }): React.ReactElement => (
    <div className="pc-fld">
      <label htmlFor={`pcw-${String(k)}`}>{label}</label>
      <input id={`pcw-${String(k)}`} value={String(d[k])} placeholder={ph ?? ''} type={type ?? 'text'} min={type === 'number' ? 0 : undefined}
        onChange={(e) => set(k, e.target.value as never)} data-testid={testid ?? `pcw-${String(k)}`} />
      {hint === undefined || hint === '' ? null : <small>{hint}</small>}
    </div>
  );

  const create = async (): Promise<void> => {
    if (!need(0)) { setStep(0); setError(edit === null ? 'Choose what you are working on and give it a title first.' : 'Give the production a title first.'); return; }
    setSaving(true); setError(null);
    const saved: string[] = [];
    const stop = (m: string): void => { setError(saved.length === 0 ? m : `${m} Already saved: ${saved.join(', ')}.`); setSaving(false); };
    const json = { 'content-type': 'application/json' };
    try {
      /* 1 · the house: one in the directory by its name, or a new one with its city */
      let houseId: string | null = matched?.id ?? null;
      if (houseId === null && d.house.trim() !== '') {
        const r = await fetch('/api/production-houses', { method: 'POST', headers: json, body: JSON.stringify({ name: d.house.trim() }) });
        if (!r.ok) { stop(await said(r, 'Adding the production house')); return; }
        houseId = ((await r.json().catch(() => null)) as { house?: { id: string } } | null)?.house?.id ?? null;
        if (houseId === null) { stop('Adding the production house gave no id back.'); return; }
        saved.push('the production house');
        if (d.city.trim() !== '') {
          const c = await fetch(`/api/house-place/${houseId}/place`, { method: 'PATCH', headers: json, body: JSON.stringify({ city: d.city.trim() }) });
          if (!c.ok) { stop(await said(c, 'Saving the house’s city')); return; }
        }
      }
      /* 2 · the production: created, or only what changed */
      let id: string;
      if (edit === null) {
        const r = await fetch('/api/projects', { method: 'POST', headers: json, body: JSON.stringify({ title: d.title.trim(), productionHouseId: houseId, contentType: d.type }) });
        if (!r.ok) { stop(await said(r, 'Creating the production')); return; }
        const made = (await r.json().catch(() => null)) as { project?: { id: string }; id?: string } | null;
        const madeId = made?.project?.id ?? made?.id ?? null;
        if (madeId === null) { stop('Creating the production gave no id back.'); return; }
        id = madeId;
        saved.push('the production');
      } else {
        id = edit.projectId;
        const patch: Record<string, unknown> = {};
        if (d.title.trim() !== edit.title) patch['title'] = d.title.trim();
        if (d.type !== '' && d.type !== (edit.contentType ?? '')) patch['contentType'] = d.type;
        if (houseId !== edit.houseId) patch['productionHouseId'] = houseId;
        if (Object.keys(patch).length > 0) {
          const r = await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify(patch) });
          if (!r.ok) { stop(await said(r, 'Saving the production')); return; }
          saved.push('the production');
        }
      }
      if (d.director.trim() !== (edit?.director ?? '')) {
        const p = await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ director: d.director.trim() === '' ? null : d.director.trim() }) });
        if (!p.ok) { stop(await said(p, 'Saving the director')); return; }
        saved.push('the director');
      }
      /* 3 · the brief — what the record already keeps (fees, season, banner…) is sent back as it was */
      const b = await saveRecord(id, 'details', { ...(edit?.details ?? {}), ...detailsFrom(d) }, edit?.details ?? {});
      if (!b.ok) { stop(`Saving the brief was refused: ${b.error}`); return; }
      saved.push('the brief');
      /* 4 · the team: new members added, removed ones removed, everyone else's row untouched */
      const before = edit?.initial.members ?? [];
      const team = d.members.map((m) => m.raw ?? {
        id: m.id, name: m.n, role: m.r, department: PC_ROLES.find((x) => x.role === m.r)?.department ?? 'Other',
        mobile: '', city: '', from: '', to: '', reportsToId: '',
      });
      if (team.length > 0 || before.length > 0) {
        const t = await saveRecord(id, 'team', team, before.map((m) => ({ id: m.id })));
        if (!t.ok) { stop(`Saving the team was refused: ${t.error}`); return; }
        saved.push('the team');
      }
      /* 5 · the star cast as planned — never a character */
      const stars = edit?.initial.cast ?? [];
      if (d.cast.length > 0 || stars.length > 0) {
        const c = await saveRecord(id, 'star-cast', d.cast.map((x) => ({ id: x.id, actor: x.a, character: x.c, billing: x.t })), stars.map((x) => ({ id: x.id })));
        if (!c.ok) { stop(`Saving the star cast was refused: ${c.error}`); return; }
        saved.push('the star cast');
      }
      /* 6 · the wardrobe target, as the budget's own — only when it is set and has changed */
      const w = wardrobe(d);
      const minor = Math.round(w * 100);
      if (w > 0 && minor !== (edit?.targetMinor ?? null)) {
        const t = await fetch(`/api/projects/${id}/budget/target`, { method: 'PUT', headers: json, body: JSON.stringify({ targetMinor: minor, currency: 'INR' }) });
        if (!t.ok) { stop(await said(t, 'Saving the wardrobe target')); return; }
        saved.push('the wardrobe target');
      }
      /* 7 · a new production becomes the one you are in */
      if (edit === null) {
        const s2 = await fetch('/api/projects/switch', { method: 'POST', headers: json, body: JSON.stringify({ projectId: id }) });
        if (!s2.ok) setNote('Created — but the switch to it was refused; pick it from Manage productions.');
      }
      window.location.assign(hrefFor('production', id));
    } catch {
      stop('The connection dropped before everything was saved.');
    }
  };

  const nav = (
    <div className="pc-nav">
      {step === 0 ? <a className="pc-btn pc-ghost pc-a" href={edit === null ? '/projects' : hrefFor('production', edit.projectId)} data-testid="pcw-cancel">Cancel</a>
        : <button type="button" className="pc-ghost" onClick={() => setStep(step - 1)} data-testid="pcw-back">← Back</button>}
      <span className="pc-sp" />
      {step < 6 ? <button type="button" className="pc-pri" onClick={next} disabled={!need(step)} data-testid="pcw-next">Continue →</button>
        : <button type="button" className="pc-pri" onClick={() => { void create(); }} disabled={saving} data-testid="pcw-create">{saving ? 'Saving…' : edit === null ? 'Create project' : 'Save the brief'}</button>}
    </div>
  );

  const sub = PC_SUBS[d.type];
  const w = wardrobe(d);
  const pb = num(d.pbud);
  const sum = mixSum(d);
  let body: React.ReactElement | null = null;
  if (step === 0) {
    body = <>
      <div className="pc-q">What are you working on today?</div><p className="pc-qs">This decides the questions we ask next.</p>
      <div className="pc-types" role="radiogroup" aria-label="Kind of work">
        {PC_TYPES.map((t) => (
          <button key={t.key} type="button" role="radio" aria-checked={d.type === t.key} className={`pc-ty${d.type === t.key ? ' pc-on' : ''}`}
            onClick={() => setD((x) => ({ ...x, type: t.key, sub: '' }))} data-testid="pcw-type" data-type={t.key}>
            <span aria-hidden="true">{t.icon}</span><b>{t.label}</b>
          </button>
        ))}
      </div>
      {sub === undefined ? null : (
        <div className="pc-subq"><div className="pc-lab">{sub.q}</div>
          <div className="pc-pills">{sub.options.map((o) => <button key={o} type="button" className={`pc-pill${d.sub === o ? ' pc-on' : ''}`} onClick={() => set('sub', o)} data-testid="pcw-sub">{o}</button>)}</div></div>
      )}
      <div className="pc-f2">{F({ label: 'Title', k: 'title', ph: 'e.g. The Long Winter' })}{F({ label: 'Genre or style', k: 'genre', ph: 'Period drama, thriller…' })}</div>
      <div className="pc-f2">{F({ label: 'Language', k: 'lang', ph: 'Hindi, English…' })}{F({ label: 'Era or setting', k: 'era', ph: '1962, present day, fantasy…' })}</div>
      <div className="pc-fld"><label htmlFor="pcw-about">What is it overall?</label>
        <textarea id="pcw-about" className="pc-ab" value={d.about} placeholder={PC_ABOUT[d.type] ?? PC_ABOUT_DEFAULT} onChange={(e) => set('about', e.target.value)} data-testid="pcw-about" />
        <small>A short summary. It prints on the brief.</small></div>
    </>;
  } else if (step === 1) {
    body = <>
      <div className="pc-q">Who is producing it?</div><p className="pc-qs">The house name appears on every call sheet and spec.</p>
      <div className="pc-f2">
        <div className="pc-fld"><label htmlFor="pcw-house">Production house</label>
          <input id="pcw-house" list="pcw-houses" value={d.house} placeholder="Studio Pravah" data-testid="pcw-house"
            onChange={(e) => { const v = e.target.value; const h = houses?.find((x) => x.name.trim().toLowerCase() === v.trim().toLowerCase()); setD((x) => ({ ...x, house: v, city: h?.city ?? x.city })); }} />
          <datalist id="pcw-houses">{(houses ?? []).map((h) => <option key={h.id} value={h.name} />)}</datalist>
          <small data-testid="pcw-house-note">{d.house.trim() === '' ? 'Optional. Pick one from your directory, or type a new one.' : matched !== null ? 'Already in your directory.' : 'New — it is added to your directory.'}</small></div>
        {F({ label: 'City', k: 'city', ph: 'Mumbai', hint: matched !== null ? 'The house’s own city, from the directory.' : '' })}
      </div>
      <div className="pc-f2">{F({ label: 'Director', k: 'director' })}{F({ label: 'Lead costume designer', k: 'lead', hint: 'Leave blank if it is you.' })}</div>
      <div className="pc-f3">{F({ label: 'Production email', k: 'email', type: 'email' })}{F({ label: 'Phone', k: 'phone', ph: '+91' })}{F({ label: 'WhatsApp', k: 'wa', ph: '+91' })}</div>
    </>;
  } else if (step === 2) {
    body = <>
      <div className="pc-q">How big is the production team?</div><p className="pc-qs">Add the people who will see and approve costume work.</p>
      <div className="pc-f2">{F({ label: 'People in the production team', k: 'team', type: 'number', ph: '0' })}</div>
      <div className="pc-lab" style={{ marginBottom: 6 }}>Add members</div>
      <div className="pc-lst">{d.members.map((m) => (
        <div key={m.id} className="pc-li" data-testid="pcw-member"><span><b>{m.n}</b> <span className="pc-mut">· {m.r}</span></span>
          <button type="button" className="pc-ghost" aria-label={`Remove ${m.n}`} onClick={() => set('members', d.members.filter((x) => x.id !== m.id))}>✕</button></div>
      ))}</div>
      <div className="pc-addr">
        <input className="pc-s" placeholder="Name" aria-label="Member's name" value={member.n} onChange={(e) => setMember({ ...member, n: e.target.value })} data-testid="pcw-member-name" />
        <select className="pc-s" aria-label="Member's role" value={member.r} onChange={(e) => setMember({ ...member, r: e.target.value })} data-testid="pcw-member-role">
          {PC_ROLES.map((r) => <option key={r.role}>{r.role}</option>)}</select>
        <button type="button" className="pc-pri" data-testid="pcw-member-add" onClick={() => {
          if (member.n.trim() === '') return;
          set('members', [...d.members, { id: newId(), n: member.n.trim(), r: member.r }]); setMember({ ...member, n: '' });
        }}>Add</button>
      </div>
    </>;
  } else if (step === 3) {
    body = <>
      <div className="pc-q">Who is in the star cast?</div>
      <p className="pc-qs">Each one is kept with the production. Their characters get profiles once the script is in Scene Studio.</p>
      <div className="pc-f2">{F({ label: 'How many star cast', k: 'castN', type: 'number', ph: '0' })}</div>
      <div className="pc-lab" style={{ marginBottom: 6 }}>Add star cast</div>
      <div className="pc-lst">{d.cast.map((m) => (
        <div key={m.id} className="pc-li" data-testid="pcw-star"><span><b>{m.a}</b> <span className="pc-mut">plays {m.c}{m.t === '' ? '' : ` · ${m.t}`}</span></span>
          <button type="button" className="pc-ghost" aria-label={`Remove ${m.a}`} onClick={() => set('cast', d.cast.filter((x) => x.id !== m.id))}>✕</button></div>
      ))}</div>
      <div className="pc-addr pc-c4">
        <input className="pc-s" placeholder="Actor" aria-label="Actor" value={star.a} onChange={(e) => setStar({ ...star, a: e.target.value })} data-testid="pcw-star-actor" />
        <input className="pc-s" placeholder="Character" aria-label="Character" value={star.c} onChange={(e) => setStar({ ...star, c: e.target.value })} data-testid="pcw-star-character" />
        <select className="pc-s" aria-label="Billing" value={star.t} onChange={(e) => setStar({ ...star, t: e.target.value as Billing })} data-testid="pcw-star-billing">
          {PC_BILLINGS.map((b) => <option key={b}>{b}</option>)}</select>
        <button type="button" className="pc-pri" data-testid="pcw-star-add" onClick={() => {
          if (star.a.trim() === '' || star.c.trim() === '') { setNote('Add the actor and the character'); return; }
          setNote(null); set('cast', [...d.cast, { id: newId(), a: star.a.trim(), c: star.c.trim(), t: star.t }]); setStar({ ...star, a: '', c: '' });
        }}>Add</button>
      </div>
    </>;
  } else if (step === 4) {
    body = <>
      <div className="pc-q">How big is the script?</div><p className="pc-qs">Rough numbers are fine. Scene Studio will count the real ones once you upload.</p>
      <div className="pc-f3">{F({ label: 'Number of scripts or drafts', k: 'scripts', type: 'number' })}{F({ label: 'Estimated scenes', k: 'scenes', type: 'number' })}{F({ label: 'Shoot days', k: 'days', type: 'number' })}</div>
      <div className="pc-f3">{F({ label: 'Locations', k: 'locs', type: 'number' })}</div>
    </>;
  } else if (step === 5) {
    body = <>
      <div className="pc-q">Budget and sourcing</div><p className="pc-qs">Targets, not commitments. The movie budget is optional.</p>
      <div className="pc-f2">
        {F({ label: 'Total movie budget (₹) · optional', k: 'pbud', type: 'number', hint: 'Skip it if it is not shared with you.' })}
        <div className="pc-fld"><label>Costume budget</label>
          <div className="pc-seg" role="group" aria-label="Costume budget as">
            <button type="button" className={d.wmode !== 'pct' ? 'pc-on' : ''} aria-pressed={d.wmode !== 'pct'} onClick={() => set('wmode', 'amt')} data-testid="pcw-wmode-amt">Amount in ₹</button>
            <button type="button" className={d.wmode === 'pct' ? 'pc-on' : ''} aria-pressed={d.wmode === 'pct'} onClick={() => set('wmode', 'pct')} data-testid="pcw-wmode-pct">% of movie budget</button>
          </div></div>
      </div>
      {d.wmode === 'pct' ? (
        <div className="pc-fld"><label htmlFor="pcw-pct">Share of the movie budget</label>
          <div className="pc-row">{['5', '10', '15'].map((v) => <button key={v} type="button" className={`pc-pill${d.pct === v ? ' pc-on' : ''}`} onClick={() => set('pct', v)}>{v}%</button>)}
            <input id="pcw-pct" type="number" min={0} max={100} step={0.5} value={d.pct} onChange={(e) => set('pct', e.target.value)} style={{ width: 90 }} data-testid="pcw-pct" />
            <span className="pc-mono" style={{ fontSize: 13 }} data-testid="pcw-wcalc">{pb > 0 ? `= ${inr(w)}` : 'add the movie budget above'}</span></div></div>
      ) : (
        <div className="pc-f2">{F({ label: 'Targeted costume budget (₹)', k: 'wbud', type: 'number', hint: pb > 0 && num(d.wbud) > 0 ? `That is ${((num(d.wbud) / pb) * 100).toFixed(1)}% of the movie budget.` : '' })}</div>
      )}
      <div className="pc-lab" style={{ margin: '6px 0 10px' }}>Sourcing mix · drag to set the weights</div>
      {PC_MIX.map((m) => (
        <div key={m.key} className="pc-mix"><span>{m.label}</span>
          <input type="range" min={0} max={100} value={d.mix[m.key]} aria-label={`${m.label} weight`} data-testid="pcw-mix" data-mix={m.key}
            onChange={(e) => setD((x) => ({ ...x, mixTouched: true, mix: { ...x.mix, [m.key]: Number(e.target.value) } }))} />
          <span className="pc-mono">{d.mixTouched ? `${Math.round((d.mix[m.key] / sum) * 100)}% · ${inr((w * d.mix[m.key]) / sum)}` : '—'}</span></div>
      ))}
      {d.mixTouched ? null : <p className="pc-mut" style={{ fontSize: 12 }}>The sliders start at a common mix. Move one to make it yours; until then no mix is saved.</p>}
      <div className="pc-f2" style={{ marginTop: 14 }}>{F({ label: 'First fitting', k: 'fitting', type: 'date' })}{F({ label: 'Shoot starts', k: 'shoot', type: 'date' })}</div>
    </>;
  }

  const timeline = (
    <div className="pc-card">
      <div className="pc-lab" style={{ marginBottom: 10 }}>New project</div>
      <div className="pc-tl" role="list" aria-label="Steps">
        <div className="pc-fill" style={{ height: `${Math.min(step, PC_STEPS.length - 1) * 58}px` }} />
        {PC_STEPS.map((x, i) => (
          <div key={x[0]} role="listitem" className={`pc-ts${i === step ? ' pc-on' : i < step || (i < max && need(i)) ? ' pc-dn' : ''}`}
            data-testid="pcw-step" data-step={i} aria-current={i === step ? 'step' : undefined}>
            <i aria-hidden="true">{i < step ? '✓' : i + 1}</i>
            <div role="button" tabIndex={0} onClick={() => go(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i); } }}>
              <b>{x[0]}</b><small>{stepSum(i) || x[1]}</small></div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className={`pc-wiz${step === 6 ? ' pc-w6' : ''}`} data-testid="pc-wizard" data-step={step}>
      {timeline}
      {step === 6 ? (
        <div>
          <div className="pc-card" style={{ marginBottom: 14 }}>
            <div className="pc-q">{edit === null ? `Ready to create ${d.title || 'your project'}?` : `Save the brief for ${d.title || 'this project'}?`}</div>
            <p className="pc-qs">We will set up the project with its brief, its team and its star cast. Characters get their profiles from the script.</p>
            {error === null ? null : <p role="alert" className="pc-mut" style={{ color: 'var(--pc-rd)' }} data-testid="pcw-error">{error}</p>}
          </div>
          <BriefDoc d={d} today={today} print />
        </div>
      ) : (
        <div className="pc-card">{body}{note === null ? null : <p role="status" className="pc-mut" style={{ fontSize: 12.5 }} data-testid="pcw-note">{note}</p>}
          {error === null ? null : <p role="alert" className="pc-mut" style={{ color: 'var(--pc-rd)' }} data-testid="pcw-error">{error}</p>}{nav}</div>
      )}
      {step === 6 ? (
        <div className="pc-card pc-wsd">
          <div className="pc-lab">Remarks</div>
          <p className="pc-mut" style={{ fontSize: 12.5, margin: '4px 0 10px' }}>Anything the team should know. It prints on the brief.</p>
          <div className="pc-fld"><textarea aria-label="Remarks" value={d.remarks} onChange={(e) => set('remarks', e.target.value)} data-testid="pcw-remarks"
            placeholder="e.g. Period accuracy matters more than budget. Lead actor is travelling until January." /></div>
          <div className="pc-mono pc-mut" style={{ fontSize: 12, margin: '6px 0 14px' }}>
            {plural([d.type, d.title, d.genre, d.lang, d.era, d.house, d.city, d.director, d.lead, d.email, d.phone, d.wa, d.fitting, d.shoot].filter((x) => x !== '').length, 'answer')} · {plural(d.members.length, 'member')} · {d.cast.length} cast</div>
          <button type="button" className="pc-pri" style={{ width: '100%', marginBottom: 8 }} onClick={() => { void create(); }} disabled={saving} data-testid="pcw-create">{saving ? 'Saving…' : edit === null ? 'Create project' : 'Save the brief'}</button>
          <button type="button" style={{ width: '100%', marginBottom: 8 }} onClick={() => window.print()} data-testid="pcw-brief-pdf">⬇ Download brief (PDF)</button>
          <button type="button" className="pc-ghost" style={{ width: '100%' }} onClick={() => setStep(5)}>← Back</button>
        </div>
      ) : (
        <div className="pc-card pc-sum" data-testid="pcw-summary"><BriefDoc d={d} today={today} /></div>
      )}
    </div>
  );
}
