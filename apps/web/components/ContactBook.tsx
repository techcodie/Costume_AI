'use client';

/**
 * My Contacts: an imported phone book, where each contact is kept as your own, a client or a vendor. An own contact is
 * private to whoever added it (0260); a client or a vendor is the whole studio's, so moving one there asks first.
 */
import { useState } from 'react';

import { initials, matching, parseContacts, type Category, type Contact, type Imported } from '../lib/directory';
import { ContactActions, download, send, useContacts } from './DirectoryBoard';

const TABS: readonly { key: 'all' | Category; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'own', label: 'Own contacts' }, { key: 'client', label: 'Clients' }, { key: 'vendor', label: 'Vendors' },
];
const MOVE: readonly { key: Category; label: string }[] = [
  { key: 'own', label: 'Own contact' }, { key: 'client', label: 'Client' }, { key: 'vendor', label: 'Vendor' },
];
const IMPORT_MOST = 500;

export function ContactBook(): React.ReactElement {
  const { list, failed, load } = useContacts();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | Category>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [found, setFound] = useState<Imported[] | null>(null);
  const [one, setOne] = useState<Imported | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const all = list ?? [];
  const shown = matching(tab === 'all' ? all : all.filter((c) => c.category === tab), query, '');

  const add = async (rows: readonly Imported[]): Promise<void> => {
    setBusy(true);
    let added = 0;
    let refused: string | null = null;
    for (const row of rows) {
      const r = await send('', 'POST', { category: 'own', ...row });
      if (r === null) added += 1; else refused = r;
      setNote(`Adding ${added} of ${rows.length}...`);
    }
    setNote(`${added} of ${rows.length} contact${rows.length === 1 ? '' : 's'} added.${refused === null ? '' : ` Refused: ${refused}`}`);
    setBusy(false); setFound(null); setOne(null);
    await load();
  };
  const move = async (ids: readonly string[], category: Category): Promise<void> => {
    const shared = category === 'own' ? [] : all.filter((c) => c.category === 'own' && ids.includes(c.id));
    if (shared.length > 0 && !window.confirm(`Share ${shared.length === 1 ? shared[0]?.name : `${shared.length} contacts`} with your studio? Everyone in your studio will be able to see, edit and delete ${shared.length === 1 ? 'this contact' : 'them'} in the ${category === 'client' ? 'Client' : 'Vendor'} Directory.`)) return;
    let refused: string | null = null;
    for (const id of ids) refused = (await send(`/${id}`, 'PATCH', { category })) ?? refused;
    setNote(refused); setPicked([]);
    await load();
  };
  const read = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    const rows = parseContacts(await file.text());
    setNote(rows.length === 0 ? 'No contacts were found. A CSV needs a column called Name.'
      : rows.length > IMPORT_MOST ? `The first ${IMPORT_MOST} of ${rows.length} are taken.` : null);
    setFound(rows.length === 0 ? null : rows.slice(0, IMPORT_MOST));
  };
  const remove = async (c: Contact): Promise<void> => {
    if (!window.confirm(`Delete ${c.name}? This cannot be undone.`)) return;
    setNote(await send(`/${c.id}`, 'DELETE'));
    await load();
  };

  return (
    <div className="dirx" data-testid="contact-book">
      <div className="dirx__bar">
        <div>
          {list === null ? null : <p className="dirx__chips"><span data-testid="dirx-count">{all.length} contact{all.length === 1 ? '' : 's'}</span></p>}
          <p className="dirx__meta">Import your phone book from a CSV or vCard file, then decide for each contact whether it is a client, a vendor or just your own contact.</p>
          <p className="dirx__meta" data-testid="dirx-privacy"><b>Own contacts are private to you.</b> Nobody else in your studio can see them, not even its owner. Moving one to Clients or Vendors shares it with your whole studio.</p>
        </div>
        <input type="search" aria-label="Search contacts" placeholder="Search name, number, email..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="button button--ghost button--sm" data-testid="dirx-add" onClick={() => setOne({ name: '' })}>+ Add contact</button>
      </div>

      <div className="dirx__panel" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void read(e.dataTransfer.files[0]); }}>
        <label className="dirx__drop"><b>Import your phone book</b>
          <span className="dirx__meta">Drop a CSV or VCF file here, or choose one. Columns are matched by name: name, phone, email, company, city.</span>
          <input type="file" accept=".csv,.txt,.vcf" data-testid="dirx-file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <button type="button" className="button button--ghost button--sm" onClick={() => download('sample-contacts.csv', 'name,phone,email,company,city\r\nSample Person,+91 90000 00000,sample@example.com,Sample Co,Mumbai\r\n', 'text/csv')}>Download a sample CSV</button>
        {found === null ? null : (
          <p className="dirx__actions">
            <span>{found.length} contact{found.length === 1 ? '' : 's'} found.</span>
            <button type="button" className="button button--primary button--sm" data-testid="dirx-import" disabled={busy} onClick={() => { void add(found); }}>Add them</button>
            <button type="button" className="button button--ghost button--sm" disabled={busy} onClick={() => setFound(null)}>Cancel</button>
          </p>
        )}
      </div>

      {one === null ? null : (
        <div className="dirx__panel dirx__bar">
          {(['name', 'phone', 'email', 'company'] as const).map((k) => (
            <input key={k} aria-label={k} placeholder={k} value={one[k] ?? ''} data-testid={`dirx-new-${k}`} onChange={(e) => setOne({ ...one, [k]: e.target.value })} />
          ))}
          <button type="button" className="button button--primary button--sm" data-testid="dirx-save" disabled={busy || one.name.trim() === ''}
            onClick={() => { void add([Object.fromEntries(Object.entries(one).filter(([, v]) => String(v).trim() !== '')) as unknown as Imported]); }}>Add contact</button>
          <button type="button" className="button button--ghost button--sm" onClick={() => setOne(null)}>Cancel</button>
        </div>
      )}
      {note ? <p className="dirx__meta" role="status">{note}</p> : null}
      {failed ? <p className="tprof__error" role="alert">Your contacts could not be read. This is a failed read, not an empty list.</p> : null}

      <div className="dirx__bar">
        <div role="group" aria-label="Which contacts" className="dirx__actions">
          {TABS.map((t) => (
            <button key={t.key} type="button" aria-pressed={tab === t.key} onClick={() => { setTab(t.key); setPicked([]); }}>
              {t.label} {list === null ? '' : t.key === 'all' ? all.length : all.filter((c) => c.category === t.key).length}
            </button>
          ))}
        </div>
        <select aria-label="Move selected to" value="" disabled={picked.length === 0} onChange={(e) => { void move(picked, e.target.value as Category); }}>
          <option value="">{picked.length === 0 ? 'Move selected to...' : `Move ${picked.length} selected to...`}</option>
          {MOVE.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </div>

      <div className="dirx__panel dirx__scroll">
        <table className="dirx__table">
          <thead><tr><th><input type="checkbox" aria-label="Select all shown" checked={shown.length > 0 && shown.every((c) => picked.includes(c.id))}
            onChange={(e) => setPicked(e.target.checked ? shown.map((c) => c.id) : [])} /></th><th>Name</th><th>Phone</th><th>Email</th><th>Category</th><th /></tr></thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} data-testid="dirx-row" data-contact={c.id}>
                <td><input type="checkbox" aria-label={`Select ${c.name}`} checked={picked.includes(c.id)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} /></td>
                <td><span className="dirx__av dirx__av--sm" aria-hidden="true">{initials(c.name)}</span> <b>{c.name}</b> <small>{c.company ?? ''}</small></td>
                <td>{c.phone ?? '-'}</td>
                <td>{c.email ?? '-'}</td>
                <td><select aria-label={`Category of ${c.name}`} value={c.category} onChange={(e) => { void move([c.id], e.target.value as Category); }}>
                  {MOVE.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select></td>
                <td><div className="dirx__actions"><ContactActions c={c} /><button type="button" onClick={() => { void remove(c); }}>Delete</button></div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list !== null && shown.length === 0 ? <p className="dirx__meta">No contacts here yet.</p> : null}
      </div>
    </div>
  );
}
