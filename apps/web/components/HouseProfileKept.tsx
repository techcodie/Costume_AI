'use client';

/**
 * A PRODUCTION HOUSE'S PROFILE, THE PARTS READ ON THE CLIENT (preview36 layer
 * 20 `houseProfile`): its About tab, and the people its productions keep.
 *
 * ABOUT. The city and the year it was founded are the house's own columns
 * and are saved for the team through the API, as the directory's cards save
 * them. A description, a contact, a website and the formats it works in are
 * the house's profile (Update 5, Prompt 5: `house_profiles`). A format is one
 * of the content types' own words.
 *
 * PEOPLE. Directors are the productions' own column, read on the server.
 * Producers and the costume team are each production's own saved records,
 * read on the server production by production.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { recordUrl } from '../lib/use-record';
import { PROJECT_COLLECTIONS, mailtoLink, telLink, type ProjectDetails, type TeamMember } from '../lib/project-preview';
import { orgKey } from '../lib/import-bridge';
import { asLink } from '../lib/knowledge';
import { useKeptCollection } from '../lib/use-kept-collection';
import { KeptImports } from './KeptImports';
import { RecordNote } from './RecordNote';

export interface HouseKept {
  about: string;
  contact: string;
  contactRole: string;
  email: string;
  phone: string;
  website: string;
  formats: string[];
}
const EMPTY: HouseKept = { about: '', contact: '', contactRole: '', email: '', phone: '', website: '', formats: [] };

export function houseKeptKey(orgId: string, houseId: string): string {
  return orgKey(orgId, `house:${houseId}`);
}

export function HouseAbout({ orgId, houseId, place, formats }: {
  orgId: string;
  houseId: string;
  /** The house's own columns; null when they could not be read. */
  place: { city: string | null; foundedYear: number | null } | null;
  /** The content types' labels, to say which formats the house works in. */
  formats: string[];
}): React.ReactElement {
  const router = useRouter();
  const { state, value: kept, save, error, reload } = useKeptCollection<HouseKept>('house', houseId, EMPTY, true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HouseKept>(EMPTY);
  const [city, setCity] = useState(place?.city ?? '');
  const [year, setYear] = useState(place?.foundedYear === null || place === null ? '' : String(place.foundedYear));
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const site = kept.website === '' ? null : asLink(kept.website);
  const mail = kept.email === '' ? null : mailtoLink(kept.email);
  const tel = kept.phone === '' ? null : telLink(kept.phone);

  const finish = async (): Promise<void> => {
    setSaving(true);
    setProblem(null);
    try {
      const placeChanged = place !== null && (city.trim() !== (place.city ?? '') || year.trim() !== (place.foundedYear === null ? '' : String(place.foundedYear)));
      if (placeChanged) {
        const y = year.trim();
        if (y !== '' && !/^\d{4}$/.test(y)) { setProblem('The year it was founded is four digits.'); return; }
        const r = await fetch(`/api/house-place/${houseId}/place`, {
          method: 'PATCH', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ city: city.trim(), foundedYear: y === '' ? null : Number(y) }),
        });
        if (!r.ok) {
          const body = (await r.json().catch(() => ({}))) as { error?: string };
          setProblem(`The city and year were not saved: ${body.error ?? `the server answered ${r.status}`}.`);
          return;
        }
      }
      // A site typed without its scheme is kept as the https:// link it opens as.
      const website = draft.website.trim() === '' ? '' : (asLink(draft.website) ?? draft.website.trim());
      if (!(await save({ ...draft, about: draft.about.trim(), website }))) { setProblem('The description, contact, website and formats were not saved; the reason is below.'); return; }
      setEditing(false);
      if (placeChanged) router.refresh();
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <section className="hpf__panel" aria-label="Edit the profile" data-testid="house-edit">
        <RecordNote state={state} what="The description, contact, website and formats" />
        {error === null ? null : <p className="prj__note" role="alert" data-testid="house-save-error">Not saved: {error}</p>}
        <div className="hpf__grid">
          <label className="hpf__field"><span>City (saved for your team)</span>
            <input className="phx__input" value={city} onChange={(e) => setCity(e.target.value)} disabled={place === null} data-testid="house-edit-city" /></label>
          <label className="hpf__field"><span>Founded (saved for your team)</span>
            <input className="phx__input" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} disabled={place === null} data-testid="house-edit-year" /></label>
          <label className="hpf__field"><span>Contact person</span>
            <input className="phx__input" value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} data-testid="house-edit-contact" /></label>
          <label className="hpf__field"><span>Their role</span>
            <input className="phx__input" placeholder="e.g. Line producer" value={draft.contactRole} onChange={(e) => setDraft({ ...draft, contactRole: e.target.value })} /></label>
          <label className="hpf__field"><span>Email</span>
            <input className="phx__input" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} data-testid="house-edit-email" /></label>
          <label className="hpf__field"><span>Phone</span>
            <input className="phx__input" type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></label>
          <label className="hpf__field"><span>Website</span>
            <input className="phx__input" value={draft.website} onChange={(e) => setDraft({ ...draft, website: e.target.value })} data-testid="house-edit-website" /></label>
          <label className="hpf__field hpf__field--wide"><span>About</span>
            <textarea className="phx__input" rows={3} placeholder="What they produce, and how they like to work" value={draft.about} onChange={(e) => setDraft({ ...draft, about: e.target.value })} data-testid="house-edit-about" /></label>
        </div>
        <fieldset className="hpf__formats">
          <legend>Formats</legend>
          {formats.length === 0 ? <p className="know__hint">The formats could not be read.</p> : formats.map((f) => (
            <label key={f} className="hpf__format">
              <input type="checkbox" checked={draft.formats.includes(f)} onChange={(e) => setDraft({ ...draft, formats: e.target.checked ? [...draft.formats, f] : draft.formats.filter((x) => x !== f) })} data-testid="house-edit-format" data-format={f} />
              {f}
            </label>
          ))}
        </fieldset>
        <div className="know__acts">
          <button type="button" className="button button--primary button--sm" disabled={saving} onClick={() => { void finish(); }} data-testid="house-edit-save">{saving ? 'Saving…' : 'Save the profile'}</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => setEditing(false)}>Cancel</button>
        </div>
        {problem === null ? null : <p className="prj__note" role="alert" data-testid="house-edit-problem">{problem}</p>}
      </section>
    );
  }

  return (
    <div className="hpf__about" data-testid="house-about">
      <section className="hpf__panel" aria-label="About">
        <RecordNote state={state} what="The description, contact, website and formats" />
        <KeptImports orgId={orgId} collection="house" ownerId={houseId} onMoved={reload} />
        <p className="hpf__text" data-testid="house-about-text">{state !== 'ready' ? '' : kept.about === '' ? 'No description yet.' : kept.about}</p>
        <dl className="hpf__facts">
          <div><dt>City</dt><dd data-testid="house-about-city">{place === null ? 'Could not be read' : place.city ?? 'Not recorded'}</dd></div>
          <div><dt>Founded</dt><dd>{place === null ? 'Could not be read' : place.foundedYear === null ? 'Not recorded' : place.foundedYear}</dd></div>
          <div><dt>Formats</dt><dd data-testid="house-about-formats">{kept.formats.length === 0 ? 'Not said' : kept.formats.join(', ')}</dd></div>
        </dl>
        <button
          type="button"
          className="button button--ghost button--sm hpf__edit"
          disabled={state !== 'ready'}
          onClick={() => { setDraft(kept); setCity(place?.city ?? ''); setYear(place?.foundedYear === null || place === null ? '' : String(place.foundedYear)); setEditing(true); }}
          data-testid="house-edit-open"
        >
          Edit the profile
        </button>
      </section>
      <section className="hpf__panel" aria-label="Contact">
        <h3 className="know__h">Contact</h3>
        <dl className="hpf__facts hpf__facts--column" data-testid="house-contact">
          <div><dt>Contact person</dt><dd>{kept.contact === '' ? 'Not recorded' : `${kept.contact}${kept.contactRole === '' ? '' : ` · ${kept.contactRole}`}`}</dd></div>
          <div><dt>Email</dt><dd>{mail === null ? (kept.email === '' ? 'Not recorded' : kept.email) : <a href={mail}>{kept.email}</a>}</dd></div>
          <div><dt>Phone</dt><dd>{tel === null ? (kept.phone === '' ? 'Not recorded' : kept.phone) : <a href={tel}>{kept.phone}</a>}</dd></div>
          <div><dt>Website</dt><dd>{site === null ? (kept.website === '' ? 'Not recorded' : kept.website) : <a href={site} target="_blank" rel="noopener noreferrer" data-testid="house-website">{kept.website}</a>}</dd></div>
        </dl>
      </section>
    </div>
  );
}

type KeptPeople = { producer: string | null; costume: TeamMember[] } | 'unread';

/** Each production's details and team, read from the server once for the page. */
function useKeptAcross(projectIds: string[]): Map<string, KeptPeople> | null {
  const [read, setRead] = useState<Map<string, KeptPeople> | null>(null);
  const ids = projectIds.join(',');
  useEffect(() => {
    let live = true;
    void Promise.all((ids === '' ? [] : ids.split(',')).map(async (id): Promise<[string, KeptPeople]> => {
      try {
        const [dr, tr] = await Promise.all([
          fetch(recordUrl(id, PROJECT_COLLECTIONS.details), { cache: 'no-store' }),
          fetch(recordUrl(id, PROJECT_COLLECTIONS.team), { cache: 'no-store' }),
        ]);
        if (!dr.ok || !tr.ok) return [id, 'unread'];
        const details = await dr.json() as ProjectDetails;
        const team = (await tr.json() as { items?: TeamMember[] }).items ?? [];
        const producer = details.producer?.trim() ?? '';
        return [id, { producer: producer === '' ? null : producer, costume: team.filter((m) => m.department === 'Costume') }];
      } catch {
        return [id, 'unread'];
      }
    })).then((entries) => { if (live) setRead(new Map(entries)); });
    return () => { live = false; };
  }, [ids]);
  return read;
}

export function HousePeople({ productions, workshops }: {
  productions: { id: string; title: string; director: string | null }[];
  workshops: { id: string; name: string; requests: number; productions: { id: string; title: string }[] }[] | null;
}): React.ReactElement {
  const kept = useKeptAcross(productions.map((p) => p.id));
  const directors = productions.filter((p) => p.director !== null && p.director.trim() !== '');
  return (
    <div className="hpf__people" data-testid="house-people">
      <section className="hpf__panel" aria-label="Producers and directors">
        <h3 className="know__h">Producers and directors</h3>
        {directors.length === 0 && (kept === null || [...kept.values()].every((k) => k === 'unread' || k.producer === null)) ? (
          <p className="know__hint">No director or producer recorded on these productions yet.</p>
        ) : (
          <ul className="hpf__list">
            {directors.map((p) => <li key={`d:${p.id}`} data-testid="house-person" data-role="director"><b>{p.director}</b><small>Director · {p.title}</small></li>)}
            {kept === null ? null : productions.map((p) => {
              const k = kept.get(p.id);
              return k === undefined || k === 'unread' || k.producer === null ? null : (
                <li key={`p:${p.id}`} data-testid="house-person" data-role="producer"><b>{k.producer}</b><small>Producer · {p.title}</small></li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="hpf__panel" aria-label="Costume team">
        <h3 className="know__h">Costume team</h3>
        {kept === null ? null : (
          <ul className="hpf__list">
            {productions.flatMap((p) => {
              const k = kept.get(p.id);
              if (k === undefined) return [];
              if (k === 'unread') return [<li key={`u:${p.id}`} className="know__hint">{p.title}: its team could not be read.</li>];
              return k.costume.map((m) => (
                <li key={`${p.id}:${m.id}`} data-testid="house-costume-member" data-member={m.id}><b>{m.name || 'Unnamed'}</b><small>{m.role || 'Costume'} · {p.title}</small></li>
              ));
            })}
          </ul>
        )}
      </section>
      <section className="hpf__panel" aria-label="Tailors used">
        <h3 className="know__h">Tailors used</h3>
        {workshops === null ? <p className="prj__note" role="alert">The workshops could not be read for every production.</p>
          : workshops.length === 0 ? <p className="know__hint">No work sent to a workshop for these productions yet.</p> : (
            <ul className="hpf__list">
              {workshops.map((w) => (
                <li key={w.id} data-testid="house-workshop" data-vendor={w.id}><b>{w.name}</b><small>{w.requests} request{w.requests === 1 ? '' : 's'} · {w.productions.map((p) => p.title).join(', ')}</small></li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
