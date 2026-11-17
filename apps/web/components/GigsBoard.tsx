'use client';

/**
 * FREELANCE GIGS (preview36 layer 34 `renderLeads`, layer 36's gig page): the
 * board — search, categories, the gigs, "Post a gig" — and one gig's page —
 * the brief, what is needed, deliverables, reference pictures, who to
 * contact, and similar gigs.
 *
 * NOT SHARED YET (D15). The board holds the gigs posted in this browser, and
 * says that nobody else sees them and nobody can apply yet. The design's eight
 * sample gigs, their applicant counts, and the contacts and requirements it
 * made up for each are not copied: a gig here says what its poster wrote.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { GIG_CATEGORIES, GIGS_COLLECTION, linesOf, postedAgo, type Gig } from '../lib/gigs';
import { deleteFile, newId, orgKey, putFile } from '../lib/preview-store';
import { mailtoLink, telLink } from '../lib/project-preview';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { PreviewImage, PreviewNote } from './Preview';

const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

function NotShared(): React.ReactElement {
  return (
    <p className="gig__notice" data-testid="gigs-not-shared">
      <b>Not shared yet.</b> Freelancers, tailors and studios will see this board once gigs are shared across
      organisations. Until then the gigs you post are kept in this browser, nobody else sees them, and nobody can apply.
    </p>
  );
}

export function GigsBoard({ orgId, me }: { orgId: string; me: { name: string; email: string } }): React.ReactElement {
  const { state, value: gigs, save } = usePreviewDoc<Gig[]>(orgKey(orgId, GIGS_COLLECTION), []);
  const [category, setCategory] = useState('All');
  const [q, setQ] = useState('');
  const [posting, setPosting] = useState(false);
  const needle = q.trim().toLowerCase();
  const shown = gigs
    .filter((g) => category === 'All' || g.category === category)
    .filter((g) => needle === '' || `${g.title} ${g.brief} ${g.place} ${g.category}`.toLowerCase().includes(needle));
  const now = Date.now();
  return (
    <div className="gig" data-testid="gigs">
      <PreviewNote state={state} what="The gigs you post" />
      <NotShared />
      <div className="know__bar">
        <input className="phx__input know__search" aria-label="Search gigs" placeholder="Search gigs: a craft, a city, a word in the brief…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="gigs-search" />
        <button type="button" className="button button--primary button--sm" disabled={state !== 'ready'} onClick={() => setPosting(!posting)} data-testid="gigs-post">
          Post a gig
        </button>
      </div>
      {posting ? <PostForm me={me} onCancel={() => setPosting(false)} onPost={(g) => { void save([g, ...gigs]); setPosting(false); }} /> : null}
      <div className="know__chips" role="group" aria-label="Looking for">
        {['All', ...GIG_CATEGORIES].map((c) => {
          const n = c === 'All' ? gigs.length : gigs.filter((g) => g.category === c).length;
          return (
            <button key={c} type="button" className={`know__chip${category === c ? ' is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)} data-testid="gigs-category" data-category={c}>
              {c} <span className="know__chip-n">{n}</span>
            </button>
          );
        })}
      </div>
      {state !== 'ready' ? null : gigs.length === 0 ? (
        <p className="prj__empty" data-testid="gigs-empty">No gigs posted yet. Post what you need: a poster, a pattern, a stylist for two days.</p>
      ) : shown.length === 0 ? <p className="know__hint">No gig matches.</p> : (
        <ul className="gig__grid">
          {shown.map((g) => (
            <li key={g.id} className="gig__card" data-testid="gig" data-gig={g.id}>
              <div className="gig__top"><span className="know__badge">{g.category}</span><small>{postedAgo(g.postedAt, now)}</small></div>
              <h3 className="gig__title"><Link href={`/gigs/${g.id}`} data-testid="gig-open">{g.title}</Link></h3>
              <p className="gig__brief">{g.brief === '' ? 'No brief written.' : g.brief}</p>
              <p className="gig__meta">
                <span>{g.budget === '' ? 'Budget open' : g.budget}</span>
                <span>{g.neededBy === '' ? 'Date flexible' : `By ${g.neededBy}`}</span>
                <span>{g.place === '' ? 'Remote' : g.place}</span>
              </p>
              <div className="know__acts">
                <Link className="button button--ghost button--sm" href={`/gigs/${g.id}`}>Open</Link>
                <button
                  type="button"
                  className="button button--ghost button--sm"
                  onClick={() => { for (const f of g.refs) void deleteFile(f); void save(gigs.filter((x) => x.id !== g.id)); }}
                  data-testid="gig-remove"
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PostForm({ me, onCancel, onPost }: { me: { name: string; email: string }; onCancel: () => void; onPost: (g: Gig) => void }): React.ReactElement {
  const [f, setF] = useState({
    title: '', category: GIG_CATEGORIES[0] as string, budget: '', neededBy: '', place: '', brief: '', needs: '', deliverables: '',
    contactName: me.name, contactRole: '', contactEmail: me.email, contactPhone: '',
  });
  const [refs, setRefs] = useState<{ id: string; name: string }[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const field = (k: keyof typeof f, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}): React.ReactElement => (
    <label className="gig__field"><span>{label}</span>
      <input className="phx__input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`gig-form-${k}`} {...extra} /></label>
  );
  return (
    <section className="gig__form" aria-label="Post a gig" data-testid="gig-form">
      <div className="gig__fields">
        {field('title', 'Title', { placeholder: 'e.g. Poster design for a period drama' })}
        <label className="gig__field"><span>Looking for</span>
          <select className="phx__input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} data-testid="gig-form-category">
            {GIG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
        {field('budget', 'Budget', { placeholder: '₹25,000, or ₹6,500 a day' })}
        {field('neededBy', 'Needed by', { type: 'date' })}
        {field('place', 'City, or Remote', { placeholder: 'Mumbai, or Remote' })}
        <label className="gig__field gig__field--wide"><span>The brief</span>
          <textarea className="phx__input" rows={3} value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} data-testid="gig-form-brief" /></label>
        <label className="gig__field gig__field--wide"><span>What you need from them, one a line</span>
          <textarea className="phx__input" rows={3} placeholder={'A portfolio with three relevant pieces\nSource files on delivery'} value={f.needs} onChange={(e) => setF({ ...f, needs: e.target.value })} data-testid="gig-form-needs" /></label>
        <label className="gig__field gig__field--wide"><span>Deliverables, one a line</span>
          <textarea className="phx__input" rows={2} value={f.deliverables} onChange={(e) => setF({ ...f, deliverables: e.target.value })} data-testid="gig-form-deliverables" /></label>
        {field('contactName', 'Who to contact')}
        {field('contactRole', 'Their role', { placeholder: 'e.g. Costume supervisor' })}
        {field('contactEmail', 'Email', { type: 'email' })}
        {field('contactPhone', 'Phone', { type: 'tel' })}
      </div>
      <label className="button button--ghost button--sm know__upload">
        + Add a reference picture
        <input
          type="file"
          accept="image/*"
          className="visually-hidden"
          data-testid="gig-form-ref"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file === undefined) return;
            if (file.size > MAX_PICTURE_BYTES) { setProblem('That picture is over 10 MB; this browser keeps pictures up to 10 MB.'); return; }
            void putFile(file).then((id) => { if (id === null) setProblem('This browser could not keep the picture.'); else setRefs((r) => [...r, { id, name: file.name }]); });
          }}
        />
      </label>
      {refs.length === 0 ? null : <p className="know__hint" data-testid="gig-form-refs">{refs.length} picture{refs.length === 1 ? '' : 's'}: {refs.map((r) => r.name).join(', ')}</p>}
      <div className="know__acts">
        <button
          type="button"
          className="button button--primary button--sm"
          onClick={() => {
            if (f.title.trim() === '') { setProblem('Give the gig a title.'); return; }
            onPost({
              id: newId(), title: f.title.trim(), category: f.category, budget: f.budget.trim(), neededBy: f.neededBy, place: f.place.trim(),
              brief: f.brief.trim(), needs: linesOf(f.needs), deliverables: linesOf(f.deliverables), refs: refs.map((r) => r.id),
              contact: { name: f.contactName.trim(), role: f.contactRole.trim(), email: f.contactEmail.trim(), phone: f.contactPhone.trim() },
              postedAt: new Date().toISOString(),
            });
          }}
          data-testid="gig-form-save"
        >
          Post the gig
        </button>
        <button type="button" className="button button--ghost button--sm" onClick={() => { for (const r of refs) void deleteFile(r.id); onCancel(); }}>Cancel</button>
      </div>
      {problem === null ? null : <p className="prj__note" role="alert" data-testid="gig-form-problem">{problem}</p>}
    </section>
  );
}

export function GigPage({ orgId, gigId }: { orgId: string; gigId: string }): React.ReactElement {
  const router = useRouter();
  const { state, value: gigs, save } = usePreviewDoc<Gig[]>(orgKey(orgId, GIGS_COLLECTION), []);
  if (state === 'loading') return <p className="know__hint" aria-live="polite">Reading what this browser keeps…</p>;
  const g = gigs.find((x) => x.id === gigId);
  if (g === undefined) {
    return (
      <div className="gig">
        <PreviewNote state={state} what="The gigs you post" />
        <p className="prj__note" data-testid="gig-missing">This gig is not kept in this browser. <Link href="/gigs">Every gig</Link></p>
      </div>
    );
  }
  const similar = gigs.filter((x) => x.id !== g.id && x.category === g.category);
  const mail = g.contact.email === '' ? null : mailtoLink(g.contact.email);
  const tel = g.contact.phone === '' ? null : telLink(g.contact.phone);
  return (
    <div className="gig" data-testid="gig-page" data-gig={g.id}>
      <PreviewNote state={state} what="The gigs you post" />
      <NotShared />
      <section className="gig__hero">
        <div>
          <span className="know__badge">{g.category}</span>
          <h2 className="gig__page-title">{g.title}</h2>
          <p className="gig__meta">
            <span>{g.budget === '' ? 'Budget open' : g.budget}</span>
            <span>{g.neededBy === '' ? 'Date flexible' : `Needed by ${g.neededBy}`}</span>
            <span>{g.place === '' ? 'Remote' : g.place}</span>
            <span>Posted {postedAgo(g.postedAt, Date.now())}</span>
          </p>
        </div>
        <button
          type="button"
          className="button button--ghost button--sm"
          onClick={() => { for (const f of g.refs) void deleteFile(f); void save(gigs.filter((x) => x.id !== g.id)); router.push('/gigs'); }}
          data-testid="gig-page-remove"
        >
          Remove this gig
        </button>
      </section>
      <div className="gig__body">
        <div className="gig__main">
          <section className="know__panel" aria-label="Brief">
            <h3 className="know__h">Brief</h3>
            <p className="know__text">{g.brief === '' ? 'No brief written.' : g.brief}</p>
            {g.needs.length === 0 ? null : <><h3 className="know__h">What we need</h3><ul className="gig__list" data-testid="gig-needs">{g.needs.map((n, i) => <li key={`${i}:${n}`}>{n}</li>)}</ul></>}
            {g.deliverables.length === 0 ? null : <><h3 className="know__h">Deliverables</h3><ul className="know__tags" data-testid="gig-deliverables">{g.deliverables.map((d, i) => <li key={`${i}:${d}`}>{d}</li>)}</ul></>}
          </section>
          <section className="know__panel" aria-label="Reference pictures">
            <h3 className="know__h">Reference pictures</h3>
            {g.refs.length === 0 ? <p className="know__hint">None added.</p> : (
              <ul className="know__pictures" data-testid="gig-refs">
                {g.refs.map((id) => <li key={id}><PreviewImage fileId={id} alt={`A reference for ${g.title}`} className="know__picture" /></li>)}
              </ul>
            )}
          </section>
          <section className="know__panel" aria-label="Applications">
            <h3 className="know__h">Applications</h3>
            <p className="know__hint" data-testid="gig-applications">Nobody can apply yet: the board is not shared. When it is, applications with each person&rsquo;s profile and portfolio arrive here.</p>
          </section>
        </div>
        <aside className="gig__side">
          <section className="know__panel" aria-label="Who to contact" data-testid="gig-contact">
            <h3 className="know__h">Who to contact</h3>
            <p className="gig__who"><b>{g.contact.name === '' ? 'Not named' : g.contact.name}</b>{g.contact.role === '' ? null : <small>{g.contact.role}</small>}</p>
            <div className="know__acts">
              {mail === null ? null : <a className="button button--ghost button--sm" href={mail}>Email {g.contact.email}</a>}
              {tel === null ? null : <a className="button button--ghost button--sm" href={tel}>Call {g.contact.phone}</a>}
            </div>
          </section>
          <section className="know__panel" aria-label="Similar gigs">
            <h3 className="know__h">Similar gigs</h3>
            {similar.length === 0 ? <p className="know__hint">None in {g.category} yet.</p> : (
              <ul className="gig__list">
                {similar.map((s) => <li key={s.id}><Link href={`/gigs/${s.id}`} data-testid="gig-similar" data-gig={s.id}>{s.title}</Link> <small>{s.budget}</small></li>)}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
