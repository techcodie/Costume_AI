'use client';

/**
 * THE COSTUME GLOSSARY (preview36 layer 29 `knGL`): a starter set of terms —
 * fabrics, silhouettes, embroidery, prints, period wear and the rest — and the
 * designer's own, filtered by category and letter and searched. A term opens
 * on its own address (`&term=<key>`), with what it is, what it means on screen
 * and on set, your notes and your reference pictures.
 *
 * The starter terms are the design's reference text, served by the API since
 * Update 5, Prompt 10 (`lib/use-starter-terms.ts`), and are labelled as
 * starter definitions to check. Your terms, notes and
 * pictures are saved for the team (`lib/use-knowledge.ts`). A term's key is
 * `s:<key>` for a starter term and `o:<id>` for one of yours; notes and
 * pictures are held against that key, never the word.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { EMPTY_GLOSSARY, KNOWLEDGE_COLLECTIONS, letterOf, type GlossaryDoc } from '../lib/knowledge';
import { uploadFile } from '../lib/files';
import { newId } from '../lib/preview-store';
import { useKnowledge } from '../lib/use-knowledge';
import { useStarterTerms, type StarterGlossary } from '../lib/use-starter-terms';
import { KnowledgeImports } from './KnowledgeImports';
import { RecordNote } from './RecordNote';
import { ServerImage } from './ServerMedia';

const BASE = '/designer/articles?tab=glossary';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

interface Entry { key: string; term: string; category: string; definition: string; onSet: string; detail: string; mine: boolean }

function entriesOf(doc: GlossaryDoc, starter: StarterGlossary): Entry[] {
  return [
    ...starter.terms.map((t): Entry => ({ key: `s:${t.key}`, term: t.term, category: t.category, definition: t.definition, onSet: t.onSet, detail: t.detail, mine: false })),
    ...doc.own.map((t): Entry => ({ key: `o:${t.id}`, term: t.term, category: t.category || 'No category', definition: t.definition, onSet: t.onSet, detail: '', mine: true })),
  ].sort((a, b) => a.term.localeCompare(b.term));
}

export function CostumeGlossary({ orgId, termKey }: { orgId: string; termKey: string | null }): React.ReactElement {
  const { state, value: doc, save, error, reload } = useKnowledge<GlossaryDoc>(KNOWLEDGE_COLLECTIONS.glossary, EMPTY_GLOSSARY);
  const starter = useStarterTerms();
  const write = (next: GlossaryDoc): void => { void save(next); };
  const all = entriesOf(doc, starter);
  const note = (
    <>
      <RecordNote state={state} what="Your terms, notes and pictures" />
      {starter.state === 'unavailable'
        ? <p className="prj__note" role="alert" data-testid="glossary-starter-unread">The starter terms could not be read, so only your own terms are listed. Refresh to try again.</p>
        : null}
      {error === null ? null : <p className="prj__note" role="alert" data-testid="glossary-save-error">Not saved: {error}</p>}
      <KnowledgeImports orgId={orgId} collection={KNOWLEDGE_COLLECTIONS.glossary} onMoved={reload} />
    </>
  );
  if (state === 'loading' || starter.state === 'loading') {
    return <div className="know" data-testid="costume-glossary"><p className="know__hint" aria-live="polite">Reading the glossary…</p></div>;
  }
  if (termKey !== null) {
    const entry = all.find((e) => e.key === termKey);
    return (
      <div className="know" data-testid="costume-glossary">
        {note}
        <nav className="know__crumbs" aria-label="Where you are"><Link href={BASE}>Glossary</Link>{entry === undefined ? null : <> › <b>{entry.term}</b></>}</nav>
        {entry === undefined ? (
          <p className="prj__note" data-testid="glossary-missing">No term here has that address. <Link href={BASE}>Every term</Link></p>
        ) : <TermView key={entry.key} entry={entry} all={all} doc={doc} write={write} />}
      </div>
    );
  }
  return <div className="know" data-testid="costume-glossary">{note}<TermList all={all} doc={doc} write={write} ready={state === 'ready'} starter={starter} /></div>;
}

function TermList({ all, doc, write, ready, starter }: {
  all: Entry[]; doc: GlossaryDoc; write: (next: GlossaryDoc) => void; ready: boolean; starter: StarterGlossary;
}): React.ReactElement {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [letter, setLetter] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ term: '', category: '', definition: '', onSet: '' });
  const [error, setError] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const categories = ['All', ...new Set([...starter.categories, ...all.map((e) => e.category)])];
  const shown = all
    .filter((e) => category === 'All' || e.category === category)
    .filter((e) => letter === '' || letterOf(e.term) === letter)
    .filter((e) => needle === '' || `${e.term} ${e.definition} ${e.category}`.toLowerCase().includes(needle));
  const have = new Set(all.map((e) => letterOf(e.term)));
  return (
    <>
      <div className="know__bar">
        <input className="phx__input know__search" aria-label="Search the glossary" placeholder="Search a term: prints, embroidery, bridal, couture…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="glossary-search" />
        <button type="button" className="button button--primary button--sm" onClick={() => setAdding(!adding)} disabled={!ready} data-testid="glossary-add">+ Add term</button>
      </div>
      <p className="know__hint">
        {starter.terms.length} starter terms, with definitions to check against your own practice
        {doc.own.length === 0 ? '' : `, and ${doc.own.length} of your own`}.
      </p>
      {adding ? (
        <div className="know__form know__form--article" data-testid="glossary-form">
          <input className="phx__input" aria-label="Term" placeholder="Term, e.g. Kantha" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} data-testid="glossary-form-term" />
          <select className="phx__input" aria-label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} data-testid="glossary-form-category">
            <option value="">No category</option>
            {starter.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <textarea className="phx__input" aria-label="Definition" placeholder="What it is" value={form.definition} onChange={(e) => setForm({ ...form, definition: e.target.value })} data-testid="glossary-form-definition" />
          <textarea className="phx__input" aria-label="On screen and on set" placeholder="What it means on screen and on set" value={form.onSet} onChange={(e) => setForm({ ...form, onSet: e.target.value })} />
          <button
            type="button"
            className="button button--primary button--sm"
            onClick={() => {
              if (form.term.trim() === '' || form.definition.trim() === '') { setError('Add the term and what it is.'); return; }
              write({ ...doc, own: [...doc.own, { id: newId(), term: form.term.trim(), category: form.category, definition: form.definition.trim(), onSet: form.onSet.trim() }] });
              setForm({ term: '', category: '', definition: '', onSet: '' }); setAdding(false); setError(null);
            }}
            data-testid="glossary-form-save"
          >
            Save term
          </button>
          {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
        </div>
      ) : null}
      <div className="know__chips" role="group" aria-label="Categories">
        {categories.map((c) => {
          const n = c === 'All' ? all.length : all.filter((e) => e.category === c).length;
          return (
            <button key={c} type="button" className={`know__chip${category === c ? ' is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)} data-testid="glossary-category" data-category={c}>
              {c} <span className="know__chip-n">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="know__letters" role="group" aria-label="Filter by first letter">
        <button type="button" className={`know__letter${letter === '' ? ' is-on' : ''}`} aria-pressed={letter === ''} onClick={() => setLetter('')}>All</button>
        {LETTERS.map((l) => (
          <button key={l} type="button" className={`know__letter${letter === l ? ' is-on' : ''}`} aria-pressed={letter === l} disabled={!have.has(l)} onClick={() => setLetter(l)}>{l}</button>
        ))}
      </div>
      {shown.length === 0 ? <p className="know__hint">No term matches.</p> : (
        <ul className="know__grid">
          {shown.map((e) => (
            <li key={e.key}>
              <Link className="know__card" href={`${BASE}&term=${encodeURIComponent(e.key)}`} data-testid="costume-term" data-term={e.key}>
                <span className="know__badge">{e.category}{e.mine ? ' · yours' : ''}</span>
                <b>{e.term}</b>
                <small>{e.definition.length > 80 ? `${e.definition.slice(0, 80)}…` : e.definition}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function TermView({ entry, all, doc, write }: { entry: Entry; all: Entry[]; doc: GlossaryDoc; write: (next: GlossaryDoc) => void }): React.ReactElement {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const pictures = doc.pictures[entry.key] ?? [];
  const related = all.filter((e) => e.category === entry.category && e.key !== entry.key);
  return (
    <div className="know__term">
      <section className="know__panel" aria-label={entry.term} data-testid="glossary-term-view" data-term={entry.key}>
        <h2 className="know__article-title">{entry.term}</h2>
        <span className="know__badge">{entry.category}</span>
        <p className="know__hint">{entry.mine ? 'Your term, saved for your team.' : 'A starter definition: check it against your own practice.'}</p>
        <h3 className="know__h">What it is</h3>
        <p className="know__text">{entry.definition}</p>
        {entry.onSet === '' ? null : <><h3 className="know__h">On screen and on set</h3><p className="know__text">{entry.onSet}</p></>}
        {entry.detail === '' ? null : <><h3 className="know__h">More detail</h3><p className="know__text">{entry.detail}</p></>}
        <h3 className="know__h">Your notes</h3>
        <textarea
          className="phx__input know__body-input"
          aria-label={`Your notes on ${entry.term}`}
          placeholder="What you know: suppliers, rates, how you used it…"
          value={doc.notes[entry.key] ?? ''}
          onChange={(e) => write({ ...doc, notes: { ...doc.notes, [entry.key]: e.target.value } })}
          data-testid="glossary-notes"
        />
        {entry.mine ? (
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={() => {
              const without = <T,>(rec: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(rec).filter(([k]) => k !== entry.key));
              // The server removes the term's notes and pictures, and their files, with it.
              write({ ...doc, own: doc.own.filter((t) => `o:${t.id}` !== entry.key), notes: without(doc.notes), pictures: without(doc.pictures) });
              router.push(BASE);
            }}
            data-testid="glossary-delete"
          >
            Delete this term
          </button>
        ) : null}
      </section>
      <aside className="know__side">
        <section className="know__panel" aria-label="Reference pictures">
          <h3 className="know__h">Reference pictures</h3>
          {pictures.length === 0 ? <p className="know__hint">None yet.</p> : (
            <ul className="know__pictures">
              {pictures.map((id) => (
                <li key={id} data-testid="glossary-picture" data-picture={id}>
                  <ServerImage fileId={id} alt={`Reference for ${entry.term}`} className="know__picture" />
                  <button
                    type="button"
                    className="know__remove"
                    aria-label={`Remove this picture of ${entry.term}`}
                    onClick={() => {
                      write({ ...doc, pictures: { ...doc.pictures, [entry.key]: pictures.filter((p) => p !== id) } });
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="button button--ghost button--sm know__upload">
            + Add a picture
            <input
              type="file"
              accept="image/*"
              className="visually-hidden"
              data-testid="glossary-picture-add"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f === undefined) return;
                if (f.size > MAX_PICTURE_BYTES) { setProblem('That picture is over 10 MB; pictures are kept up to 10 MB.'); return; }
                setProblem(null);
                void uploadFile(f, { kind: 'picture' }).then((up) => {
                  if (!up.ok) { setProblem(`The picture was not uploaded: ${up.error}`); return; }
                  write({ ...doc, pictures: { ...doc.pictures, [entry.key]: [...pictures, up.file.id] } });
                });
              }}
            />
          </label>
          {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
        </section>
        <section className="know__panel" aria-label={`More in ${entry.category}`}>
          <h3 className="know__h">More in {entry.category}</h3>
          {related.length === 0 ? <p className="know__hint">Nothing else yet.</p> : (
            <ul className="know__chips">
              {related.map((r) => <li key={r.key}><Link className="know__chip" href={`${BASE}&term=${encodeURIComponent(r.key)}`}>{r.term}</Link></li>)}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
