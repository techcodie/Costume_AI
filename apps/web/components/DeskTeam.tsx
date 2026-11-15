'use client';

/**
 * THE DESK'S TEAM (Update 3, Prompt 4b; preview25 `teamHTML`, design line
 * 16474): the workshop's tailors and karigars, each with the notes assigned to
 * them from the Notepad. Removing someone keeps their notes, unassigned.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { deskJson, type TeamMember } from '../lib/desk';
import { Monogram } from './Monogram';

type Phase = 'loading' | 'ready' | 'failed';
const BLANK = { name: '', skill: '', phone: '' };

export function DeskTeam(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await deskJson<{ items: TeamMember[] }>('/team');
    if (!r.ok) { setPhase('failed'); return; }
    setTeam(r.body.items);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  const add = async (): Promise<void> => {
    setError(null);
    if (form.name.trim() === '') { setError('Enter a name.'); return; }
    const t = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
    const r = await deskJson('/team', { method: 'POST', body: JSON.stringify({ name: form.name.trim(), skill: t(form.skill), phone: t(form.phone) }) });
    if (!r.ok) { setError(r.error); return; }
    setForm(BLANK);
    void load();
  };
  const remove = async (id: string): Promise<void> => {
    const r = await deskJson(`/team/${id}`, { method: 'DELETE' });
    if (!r.ok) { setError(r.error); return; }
    void load();
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-team-failed"><p className="tsend__error" role="alert">Your team could not be read. This is a failed request, not an empty list.</p></section>;
  }
  return (
    <section className="tsend" data-testid="desk-team" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Team</h3>
          <p className="tsend__lede">Your tailors and karigars — assign notes to them from the Notepad.</p>
        </div>
      </div>
      <div className="desk__team">
        {team.map((m) => (
          <article key={m.id} className="desk__member" data-testid="desk-member" data-member={m.id}>
            <div className="desk__member-head">
              <Monogram name={m.name} size="md" />
              <button type="button" className="button button--ghost button--sm" disabled={!hydrated} data-testid="desk-member-remove"
                onClick={() => { void remove(m.id); }}>Remove</button>
            </div>
            <b className="desk__member-name">{m.name}</b>
            <small>{[m.skill, m.phone].filter((x): x is string => x !== null).join(' · ') || 'No skill or phone recorded'}</small>
            <p className="desk__member-notes">Notes assigned <b data-testid="desk-member-notes">{m.notesAssigned}</b></p>
            {m.notes.map((n) => <Link key={n.id} href={`/tailor/notes?note=${n.id}`} className="desk__member-note">{n.title}</Link>)}
          </article>
        ))}
        <div className="desk__member is-add" data-testid="desk-member-form">
          <b className="desk__member-name">+ Add team member</b>
          <input className="phx__input" value={form.name} maxLength={120} placeholder="Name" aria-label="Name" data-testid="desk-member-name"
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <input className="phx__input" value={form.skill} maxLength={120} placeholder="Skill — cutting, embroidery…" aria-label="Skill" data-testid="desk-member-skill"
            onChange={(e) => setForm((f) => ({ ...f, skill: e.target.value }))} />
          <input className="phx__input" value={form.phone} maxLength={40} placeholder="Phone" aria-label="Phone" data-testid="desk-member-phone"
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          <button type="button" className="button" disabled={!hydrated} data-testid="desk-member-add" onClick={() => { void add(); }}>Add</button>
        </div>
      </div>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-team-error">{error}</p>}
    </section>
  );
}
