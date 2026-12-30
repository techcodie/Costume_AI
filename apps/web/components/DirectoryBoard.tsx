'use client';

/**
 * Client Directory and Vendor Directory: cards, search, a type filter, selection, and a form whose card builds as you
 * type, as sir's prototype draws them. My Contacts is ContactBook. Ratings and "verified" are left out: the app does
 * neither. "Send email" opens the builder (/directory/send).
 */
import { useCallback, useEffect, useState } from 'react';

import {
  CATEGORY_NAME, SEGMENTS, SOCIALS, TYPES, httpsLink, initials, matching, vcard, type Category, type Contact,
} from '../lib/directory';

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One write, and what it refused in the server's own words. */
export async function send(path: string, method: string, body?: unknown): Promise<string | null> {
  try {
    const r = await fetch(`/api/directory${path}`, {
      method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (r.ok) return null;
    return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `The request returned ${r.status}.`;
  } catch { return 'The studio could not be reached.'; }
}

export function useContacts(): { list: Contact[] | null; failed: boolean; load: () => Promise<void> } {
  const [list, setList] = useState<Contact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch('/api/directory');
      if (!r.ok) { setFailed(true); return; }
      setList(((await r.json()) as { items: Contact[] }).items);
      setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { list, failed, load };
}

type Draft = Record<string, string>;
const TEXT_FIELDS = ['name', 'type', 'segment', 'location', 'teamSize', 'description', 'response', 'orderValue', 'email', 'phone', 'company'] as const;

function draftOf(c: Contact | null, category: Category): Draft {
  const d: Draft = {};
  for (const k of TEXT_FIELDS) d[k] = c?.[k] ?? '';
  for (const s of SOCIALS) d[s.key] = c?.[s.key] ?? '';
  d['tags'] = (c?.tags ?? []).join(', ');
  if (c === null) { d['type'] = TYPES[category][0] ?? ''; d['segment'] = SEGMENTS[0]; }
  return d;
}

/** The draft as the API takes it: an emptied field is cleared, a link is made https. */
function bodyOf(d: Draft, category: Category): Record<string, unknown> {
  const body: Record<string, unknown> = { category };
  for (const k of TEXT_FIELDS) body[k] = (d[k] ?? '').trim() === '' ? null : (d[k] ?? '').trim();
  body['name'] = (d['name'] ?? '').trim();
  for (const s of SOCIALS) body[s.key] = httpsLink(d[s.key] ?? '') || null;
  body['tags'] = (d['tags'] ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  return body;
}

export function ContactCard({ c, children, pick, testid = 'dirx-card' }: { c: Contact; children?: React.ReactNode; pick?: React.ReactNode; testid?: string }): React.ReactElement {
  const socials = SOCIALS.filter((s) => c[s.key] !== null && c[s.key] !== '');
  return (
    <article className="dirx__card" data-testid={testid} data-contact={c.id}>
      {pick}
      <header>
        <span className="dirx__av" aria-hidden="true">{initials(c.name)}</span>
        <div>
          <h3>{c.name || 'Company name'}</h3>
          <p className="dirx__chips">{c.type ? <span>{c.type}</span> : null}{c.segment ? <span>{c.segment}</span> : null}</p>
        </div>
      </header>
      <p className="dirx__meta">{[c.location, c.teamSize, c.company].filter(Boolean).join(' · ')}</p>
      {c.description ? <p className="dirx__desc">{c.description}</p> : null}
      {c.tags.length === 0 ? null : <p className="dirx__chips">{c.tags.map((t) => <span key={t}>{t}</span>)}</p>}
      {c.response || c.orderValue ? (
        <dl className="dirx__facts">
          <div><dt>Response</dt><dd>{c.response ?? '-'}</dd></div>
          <div><dt>{c.category === 'vendor' ? 'Min. order' : 'Avg. order'}</dt><dd>{c.orderValue ?? '-'}</dd></div>
        </dl>
      ) : null}
      {socials.length === 0 ? null : (
        <p className="dirx__chips">{socials.map((s) => <a key={s.key} href={c[s.key] ?? ''} target="_blank" rel="noopener noreferrer">{s.label}</a>)}</p>
      )}
      {children}
    </article>
  );
}

export function ContactActions({ c }: { c: Contact }): React.ReactElement {
  const digits = (c.phone ?? '').replace(/[^\d+]/g, '');
  return (
    <p className="dirx__actions">
      {c.email ? <a href={`/directory/send?from=${c.category}&ids=${c.id}`}>Send email</a> : null}
      {digits ? <a href={`tel:${digits}`}>Call</a> : null}
      {digits ? <a href={`https://wa.me/${digits.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
    </p>
  );
}

function Form({ category, editing, done }: { category: Category; editing: Contact | null; done: (saved: boolean) => void }): React.ReactElement {
  const [d, setD] = useState<Draft>(() => draftOf(editing, category));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const noun = category === 'vendor' ? 'vendor' : category === 'client' ? 'client' : 'contact';
  const field = (k: string, label: string, placeholder = '', type = 'text'): React.ReactElement => (
    <label>{label}<input type={type} value={d[k] ?? ''} placeholder={placeholder} data-testid={`dirx-f-${k}`} onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))} /></label>
  );
  const choice = (k: string, label: string, options: readonly string[]): React.ReactElement => (
    <label>{label}<select value={d[k] ?? ''} onChange={(e) => setD((x) => ({ ...x, [k]: e.target.value }))}>
      {[...new Set([...options, d[k] ?? ''])].filter(Boolean).map((o) => <option key={o}>{o}</option>)}
    </select></label>
  );
  const save = async (): Promise<void> => {
    if ((d['name'] ?? '').trim() === '') { setProblem('A name is required.'); return; }
    setBusy(true);
    const refused = await send(editing === null ? '' : `/${editing.id}`, editing === null ? 'POST' : 'PATCH', bodyOf(d, category));
    setBusy(false);
    if (refused === null) done(true); else setProblem(refused);
  };
  const preview = { ...bodyOf(d, category), id: 'preview', saved: false } as unknown as Contact;
  return (
    <div className="dirx">
      <button type="button" className="button button--ghost button--sm" onClick={() => done(false)}>‹ Back to {CATEGORY_NAME[category]}</button>
      <div className="dirx__form">
        <div className="dirx__panel">
          <h2>{editing === null ? 'Add a' : 'Edit'} {noun}</h2>
          <p className="dirx__meta">Fill in the details. The card on the right updates as you type.</p>
          {field('name', category === 'vendor' ? 'Vendor name' : 'Client name', 'e.g. Rajasthan Textile Mills')}
          {choice('type', 'Type', TYPES[category])}
          {field('location', 'Location', 'City, Country')}
          {field('teamSize', 'Team size', 'e.g. 200–500')}
          <label>Description<textarea rows={3} value={d['description'] ?? ''} onChange={(e) => setD((x) => ({ ...x, description: e.target.value }))} /></label>
          {field('tags', 'Tags, separated by commas', 'Block Print Fabrics, Silk Sarees')}
          {field('response', 'Response time', '< 4 hours')}
          {field('orderValue', category === 'vendor' ? 'Min. order value' : 'Avg. order value', '₹50,000')}
          {choice('segment', 'Category', SEGMENTS)}
          {SOCIALS.map((s) => <div key={s.key}>{field(s.key, s.label, `${s.key}.com/...`)}</div>)}
          {field('email', 'Email', 'name@company.com', 'email')}
          {field('phone', 'Phone', '+91 98xxx xxxxx')}
          {problem ? <p className="tprof__error" role="alert">{problem}</p> : null}
          <p className="dirx__actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => done(false)}>Cancel</button>
            <button type="button" className="button button--primary button--sm" data-testid="dirx-save" disabled={busy} onClick={() => { void save(); }}>Save {noun}</button>
          </p>
        </div>
        <ContactCard c={preview} testid="dirx-preview" />
      </div>
    </div>
  );
}

export function DirectoryBoard({ category }: { category: 'client' | 'vendor' }): React.ReactElement {
  const { list, failed, load } = useContacts();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<{ editing: Contact | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const noun = category;

  if (open !== null) return <Form category={category} editing={open.editing} done={(saved) => { setOpen(null); if (saved) void load(); }} />;

  const all = (list ?? []).filter((c) => c.category === category);
  const shown = matching(all, query, type);
  const chosen = all.filter((c) => picked.includes(c.id));
  const addresses = chosen.flatMap((c) => (c.email ? [c.email] : []));
  const remove = async (c: Contact): Promise<void> => {
    if (!window.confirm(`Delete ${c.name}? This cannot be undone.`)) return;
    setProblem(await send(`/${c.id}`, 'DELETE'));
    await load();
  };

  return (
    <div className="dirx" data-testid="directory">
      <div className="dirx__bar">
        <div>
          {list === null ? null : <p className="dirx__chips"><span data-testid="dirx-count">{all.length} {noun}{all.length === 1 ? '' : 's'}</span></p>}
          <p className="dirx__meta">{category === 'client'
            ? 'Buyers and production houses you sell to. Add a client and see its card build live.'
            : 'Manufacturers, suppliers and studios you buy from. Add a vendor and see its card build live.'}</p>
        </div>
        <input type="search" aria-label={`Search ${noun}s`} placeholder={`Search ${noun}s, location, tags...`} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {[...new Set(all.flatMap((c) => (c.type ? [c.type] : [])))].map((t) => <option key={t}>{t}</option>)}
        </select>
        <button type="button" className="button button--primary button--sm" data-testid="dirx-add" onClick={() => setOpen({ editing: null })}>+ Add a {noun}</button>
      </div>
      <div className="dirx__bar dirx__panel">
        <p className="dirx__meta">{chosen.length === 0 ? 'Tick cards to download or email several at once.' : `${chosen.length} selected`}</p>
        <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0} onClick={() => setPicked(shown.map((c) => c.id))}>Select all</button>
        <button type="button" className="button button--ghost button--sm" disabled={chosen.length === 0} onClick={() => setPicked([])}>Clear</button>
        <button type="button" className="button button--ghost button--sm" disabled={chosen.length === 0} onClick={() => download(`${noun}s.vcf`, vcard(chosen), 'text/vcard')}>Download contacts</button>
        {addresses.length === 0 ? null : <a className="button button--ghost button--sm" href={`/directory/send?from=${category}&ids=${chosen.map((c) => c.id).join(',')}`}>Email selected ({addresses.length})</a>}
      </div>
      {failed ? <p className="tprof__error" role="alert">The directory could not be read. This is a failed read, not an empty list.</p> : null}
      {problem ? <p className="tprof__error" role="alert">{problem}</p> : null}
      {list !== null && shown.length === 0 ? <p className="dirx__meta">No {noun}s found. Use &quot;+ Add a {noun}&quot; to create one.</p> : null}
      <div className="dirx__grid">
        {shown.map((c) => (
          <ContactCard key={c.id} c={c} pick={
            <input type="checkbox" className="dirx__pick" aria-label={`Select ${c.name}`} checked={picked.includes(c.id)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
          }>
            <p className="dirx__actions">
              <button type="button" onClick={() => { void send(`/${c.id}`, 'PATCH', { saved: !c.saved }).then((r) => { setProblem(r); return load(); }); }}>{c.saved ? '★ Saved' : '☆ Save'}</button>
              <button type="button" onClick={() => download(`${c.name.replace(/\W+/g, '_')}.vcf`, vcard([c]), 'text/vcard')}>Contact card</button>
              <button type="button" data-testid="dirx-edit" onClick={() => setOpen({ editing: c })}>Edit</button>
              <button type="button" onClick={() => { void remove(c); }}>Delete</button>
            </p>
            <ContactActions c={c} />
          </ContactCard>
        ))}
      </div>
    </div>
  );
}
