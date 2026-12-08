'use client';

/**
 * GENERAL — sir's Profile and Appearance cards (7 December 2026).
 *
 * Profile, every field a setting the app keeps:
 *   Full name               the account's name (PATCH /api/account/me)
 *   What should we call you? 0181's short name, used by the greetings (PUT /api/me/place)
 *   Studio or house name    the studio's name, printed on its sheets (PATCH /api/settings/org)
 *   Role                    the account's role, with the account's own answers and every role beside it
 *   Mobile (WhatsApp), City the person's own phone and place (PUT /api/me/place, 0165),
 *                           with the state and country the platform team's Users page also reads
 * One "Save changes" sends what changed, in that order, and stops at the first refusal with its sentence.
 *
 * Appearance: his three tones are his top bar's dots (lib/studio-prefs.ts), and Reduce motion stops
 * his animations; both live in this browser. The interface is in English and the dates are India's,
 * so those two rows state it rather than offering a choice that changes nothing.
 *
 * A student's school and programme follow (the Students workspace's hero shows them), and for owners and
 * admins the control room's Branding (the printed name).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { CITIES, OTHER_CITY, cityChoice, cityToSave } from '../../lib/settings-studio';
import { TONES, chooseReducedMotion, chooseStudioTone, onStudioPrefs, readStudioPrefs, type StudioPrefs } from '../../lib/studio-prefs';
import { Card, Pill, Row, Said, Switch, Unread, send, useLoad } from './parts';

interface Place { phone: string | null; country: string | null; state: string | null; city: string | null; callName?: string | null }

export function General({ name: initialName, studio: initialStudio, roleLabel, controls, student }: {
  name: string; studio: string; roleLabel: string | null; controls: boolean; student: boolean;
}): React.ReactElement {
  const [place] = useLoad<Place>('/api/me/place');
  const [name, setName] = useState(initialName);
  const [savedName, setSavedName] = useState(initialName);
  const [studio, setStudio] = useState(initialStudio);
  const [savedStudio, setSavedStudio] = useState(initialStudio);
  const [callName, setCallName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [otherCity, setOtherCity] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [prefs, setPrefs] = useState<StudioPrefs | null>(null);

  useEffect(() => {
    if (place.state !== 'ok') return;
    const p = place.value;
    setCallName(p.callName ?? '');
    setPhone(p.phone ?? '');
    const c = cityChoice(p.city);
    setCity(c.choice);
    setOtherCity(c.other);
    setState(p.state ?? '');
    setCountry(p.country ?? '');
  }, [place]);

  useEffect(() => {
    setPrefs(readStudioPrefs());
    return onStudioPrefs(setPrefs);
  }, []);

  const save = async (): Promise<void> => {
    setBusy(true);
    setSaid(null);
    try {
      if (name.trim() !== savedName.trim()) {
        const r = await send('/api/account/me', 'PATCH', { name });
        if (!r.ok) { setSaid({ ok: false, text: `Full name: ${r.error ?? 'not saved.'}` }); return; }
        setSavedName(name);
      }
      if (studio.trim() !== savedStudio.trim()) {
        const r = await send('/api/settings/org', 'PATCH', { name: studio });
        if (!r.ok) {
          const detail = typeof r.body?.['detail'] === 'string' ? ` ${r.body['detail']}` : '';
          setSaid({ ok: false, text: `Studio or house name: ${r.error ?? 'not saved.'}${detail}` });
          return;
        }
        setSavedStudio(studio.trim());
        setStudio(studio.trim());
      }
      const r = await send('/api/me/place', 'PUT', { phone, city: cityToSave(city, otherCity), state, country, callName });
      if (!r.ok) { setSaid({ ok: false, text: r.error ?? 'Not saved.' }); return; }
      setSaid({ ok: true, text: 'Saved. The greetings use your name from the next page you open.' });
    } finally {
      setBusy(false);
    }
  };

  const ready = place.state === 'ok';
  return (
    <div data-testid="s7set-general">
      <Card title="Profile" extra={(
        <div className="sv-st-sv s7set-sv">
          <Said said={said} testid="s7set-saved" />
          <button type="button" className="sv-btn" disabled={busy || !ready} onClick={() => { void save(); }} data-testid="s7set-save">{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      )}>
        <Row label="Full name" desc="As it appears to your team and on documents">
          <input className="sv-st-in" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setSaid(null); }} aria-label="Full name" data-testid="s7set-name" />
        </Row>
        <Row label="What should we call you?" desc="Used in greetings">
          <input className="sv-st-in" value={callName} maxLength={60} disabled={!ready} onChange={(e) => { setCallName(e.target.value); setSaid(null); }} aria-label="What should we call you?" data-testid="s7set-call-name" />
        </Row>
        <Row label="Studio or house name" desc="Shown on letterheads and approvals">
          <input className="sv-st-in" value={studio} maxLength={200} onChange={(e) => { setStudio(e.target.value); setSaid(null); }} aria-label="Studio or house name" data-testid="s7set-house" />
        </Row>
        <Row label="Role" desc="Your workspace view is built around this" testid="s7set-role">
          <Pill testid="s7set-role-name">{roleLabel ?? 'No role yet'}</Pill>
          <Link className="sv-st-a" href="/account" data-testid="settings-account-link">Your answers</Link>
          <Link className="sv-st-a" href="/roles" data-testid="settings-roles-link">Every role</Link>
        </Row>
        <Row label="Mobile (WhatsApp)" desc="For approvals and call confirmations">
          <input className="sv-st-in" type="tel" value={phone} disabled={!ready} placeholder="+91 …" onChange={(e) => { setPhone(e.target.value); setSaid(null); }} aria-label="Mobile (WhatsApp)" data-testid="s7set-phone" />
        </Row>
        <Row label="City">
          {city === OTHER_CITY ? (
            <input className="sv-st-in sv-sm s7set-other" value={otherCity} maxLength={80} placeholder="Your city" onChange={(e) => { setOtherCity(e.target.value); setSaid(null); }} aria-label="Your city" data-testid="s7set-city-other" />
          ) : null}
          <select className="sv-st-in" value={city} disabled={!ready} onChange={(e) => { setCity(e.target.value); setSaid(null); }} aria-label="City" data-testid="s7set-city">
            {city === '' ? <option value="">Choose…</option> : null}
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value={OTHER_CITY}>{OTHER_CITY}</option>
          </select>
        </Row>
        <Row label="State or region">
          <input className="sv-st-in" value={state} maxLength={80} disabled={!ready} onChange={(e) => { setState(e.target.value); setSaid(null); }} aria-label="State or region" data-testid="s7set-state" />
        </Row>
        <Row label="Country">
          <input className="sv-st-in" value={country} maxLength={80} disabled={!ready} onChange={(e) => { setCountry(e.target.value); setSaid(null); }} aria-label="Country" data-testid="s7set-country" />
        </Row>
      </Card>
      {place.state === 'refused' ? <Unread load={place} testid="s7set-place-refused" /> : null}

      <Card title="Appearance">
        <Row label="Colour theme" desc="Choose how the studio looks">
          <div className="sv-st-seg" role="group" aria-label="Colour theme">
            {TONES.map((t) => (
              <button key={t.key} type="button" className={prefs?.tone === t.key ? 'sv-on' : ''} aria-pressed={prefs?.tone === t.key}
                disabled={prefs === null} onClick={() => chooseStudioTone(t.key)} data-testid={`s7set-tone-${t.key}`}>{t.name}</button>
            ))}
          </div>
        </Row>
        <Row label="Language" desc="Interface language">
          <Pill testid="s7set-language">English</Pill>
        </Row>
        <Row label="Time zone" desc="Used for calls and deadlines">
          <Pill>India Standard Time (IST)</Pill>
        </Row>
        <Row label="Reduce motion" desc="Turn off the animated graphics and typing effects">
          <Switch on={prefs?.reduceMotion === true} label="Reduce motion" disabled={prefs === null} onChange={chooseReducedMotion} testid="s7set-motion" />
        </Row>
      </Card>

      <School student={student} />
      {controls ? <Branding studio={savedStudio} /> : null}
    </div>
  );
}

/** The control room's Branding (Update 5, Prompt 16a): the name to print, which the printed pages do not use yet. */
function Branding({ studio }: { studio: string }): React.ReactElement {
  const [load] = useLoad<{ printedName: string | null; logoFileId: string | null }>('/api/org/branding');
  const [name, setName] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (load.state === 'ok') setName(load.value.printedName ?? ''); }, [load]);
  return (
    <div data-testid="ops-branding">
      <Card title="Branding">
        <Row label="Printed name" desc={`For sheets, fit cards, proposals and invoices. The printed pages do not use it yet: they print the studio’s name, “${studio}”.`}>
          {load.state !== 'ok' ? <Unread load={load} /> : (
            <>
              <input className="sv-st-in" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setSaid(null); }} aria-label="Printed name" data-testid="ops-printed-name" />
              <button type="button" className="sv-btn sv-sm" data-testid="ops-branding-save" onClick={() => {
                void send('/api/org/branding', 'PUT', { printedName: name.trim() === '' ? null : name, logoFileId: load.value.logoFileId })
                  .then((r) => setSaid(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.error ?? 'Not saved.' }));
              }}>Save</button>
            </>
          )}
        </Row>
      </Card>
      <Said said={said} testid="ops-branding-saved" />
    </div>
  );
}

/** The Students workspace's school and programme (PUT /api/me/profile): a student's, or anyone's who already gave them. */
function School({ student }: { student: boolean }): React.ReactElement | null {
  const [load] = useLoad<{ school: string | null; programme: string | null }>('/api/students/overview');
  const [school, setSchool] = useState('');
  const [programme, setProgramme] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (load.state === 'ok') { setSchool(load.value.school ?? ''); setProgramme(load.value.programme ?? ''); } }, [load]);
  if (load.state !== 'ok') return null;
  if (!student && (load.value.school ?? '') === '' && (load.value.programme ?? '') === '') return null;
  return (
    <div data-testid="settings-school">
      <Card title="Students workspace" extra={(
        <div className="sv-st-sv s7set-sv">
          <Said said={said} testid="settings-school-said" />
          <button type="button" className="sv-btn sv-sm" data-testid="settings-school-save" onClick={() => {
            void send('/api/me/profile', 'PUT', { school, programme }).then((r) => setSaid(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.error ?? 'Not saved.' }));
          }}>Save school</button>
        </div>
      )}>
        <Row label="School" desc="Shown on your Students workspace">
          <input className="sv-st-in" maxLength={120} value={school} aria-label="School" onChange={(e) => { setSchool(e.target.value); setSaid(null); }} data-testid="settings-school-name" />
        </Row>
        <Row label="Programme">
          <input className="sv-st-in" maxLength={120} value={programme} aria-label="Programme" onChange={(e) => { setProgramme(e.target.value); setSaid(null); }} data-testid="settings-programme" />
        </Row>
      </Card>
    </div>
  );
}
