'use client';

/**
 * THE DESK'S CLIENTELE (Update 3, Prompt 4b; preview25 `clienteleHTML`, design
 * line 16456): characters from the productions that sent this workshop
 * requests, and the workshop's own private clients — two lists that never mix.
 *
 * Two of the design's sentences are not carried, because nothing here makes
 * them true: "Measurements sync from the costume team" (the desk shows no
 * measurements) and "never shared unless you tag it" (there is no tagging; a
 * private client is behind a policy no production's member can pass, 0116).
 * What the page says instead is what the database enforces.
 */
import { useCallback, useEffect, useState } from 'react';

import { deskJson, type Clientele, type Production, type ProductionBreakdown } from '../lib/desk';
import { money } from '../lib/money';
import { Monogram } from './Monogram';

type Phase = 'loading' | 'ready' | 'failed';

function LinkCharacter({ onDone }: { onDone: () => void }): React.ReactElement {
  const [productions, setProductions] = useState<Production[] | null>(null);
  const [projectId, setProjectId] = useState('');
  const [cast, setCast] = useState<ProductionBreakdown['characters']>([]);
  const [characterId, setCharacterId] = useState('');
  const [error, setError] = useState<string | null>(null);
  // A list that could not be read says so; an empty select would look like a production with no one in it.
  const [unreadable, setUnreadable] = useState<string | null>(null);
  useEffect(() => {
    void deskJson<{ productions: Production[] }>('/productions').then((r) => {
      if (r.ok) setProductions(r.body.productions); else setUnreadable('The productions you work with could not be read. Try again in a moment.');
    });
  }, []);
  useEffect(() => {
    setCast([]); setCharacterId('');
    if (projectId === '') return;
    void deskJson<ProductionBreakdown>(`/productions/${projectId}/breakdown`).then((r) => {
      if (r.ok) { setCast(r.body.characters); setUnreadable(null); } else setUnreadable('That production’s characters could not be read. Try again in a moment.');
    });
  }, [projectId]);
  const link = async (): Promise<void> => {
    setError(null);
    if (projectId === '' || characterId === '') { setError('Choose a production and a character.'); return; }
    const r = await deskJson('/clientele/link', { method: 'POST', body: JSON.stringify({ projectId, characterId }) });
    if (!r.ok) { setError(r.error); return; }
    onDone();
  };
  return (
    <div className="tsend tsend__form" data-testid="desk-link-form">
      <h3 className="tsend__title">Link a character</h3>
      <div className="tsend__grid">
        <label className="tsend__field"><span className="tsend__label">Production</span>
          <select className="phx__input" value={projectId} data-testid="desk-link-project" onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Choose…</option>
            {(productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></label>
        <label className="tsend__field"><span className="tsend__label">Character</span>
          <select className="phx__input" value={characterId} disabled={cast.length === 0} data-testid="desk-link-character" onChange={(e) => setCharacterId(e.target.value)}>
            <option value="">Choose…</option>
            {cast.map((c) => <option key={c.id} value={c.id}>{c.name}{c.performer === null ? '' : ` · ${c.performer}`}</option>)}
          </select></label>
      </div>
      {unreadable === null ? null : <p className="tsend__error" role="alert" data-testid="desk-link-unreadable">{unreadable}</p>}
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-link-error">{error}</p>}
      <div className="tsend__foot"><button type="button" className="button" data-testid="desk-link-save" onClick={() => { void link(); }}>Link</button></div>
    </div>
  );
}

const BLANK = { name: '', kind: '', phone: '', city: '' };

export function DeskClientele(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<Clientele | null>(null);
  const [sub, setSub] = useState<'ai' | 'private'>('ai');
  const [linking, setLinking] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await deskJson<Clientele>('/clientele');
    if (!r.ok) { setPhase('failed'); return; }
    setData(r.body);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  const addPrivate = async (): Promise<void> => {
    setError(null);
    if (form.name.trim() === '') { setError('Enter a name.'); return; }
    const t = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
    const r = await deskJson('/private-clients', {
      method: 'POST', body: JSON.stringify({ name: form.name.trim(), kind: t(form.kind), phone: t(form.phone), city: t(form.city) }),
    });
    if (!r.ok) { setError(r.error); return; }
    setForm(BLANK);
    void load();
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-clientele-failed"><p className="tsend__error" role="alert">Your clientele could not be read. This is a failed request, not an empty list.</p></section>;
  }
  const ai = data?.fromCostumeAI ?? [];
  const priv = data?.private ?? [];
  return (
    <section className="tsend" data-testid="desk-clientele" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Clientele database</h3>
          <p className="tsend__lede">Characters from the productions that sent you requests, and your own private clients — kept separate.</p>
        </div>
        {sub === 'ai' ? (
          <button type="button" className="button" disabled={!hydrated} aria-expanded={linking} data-testid="desk-link-open"
            onClick={() => setLinking((v) => !v)}>+ Link character</button>
        ) : null}
      </div>
      <div className="tsend__subtabs" role="tablist" aria-label="Clientele">
        <button type="button" role="tab" aria-selected={sub === 'ai'} className={`tsend__subtab${sub === 'ai' ? ' is-on' : ''}`}
          data-testid="desk-clientele-tab-ai" onClick={() => setSub('ai')}>
          From CostumeAI {phase === 'ready' ? <span className="tsend__n">{ai.length}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={sub === 'private'} className={`tsend__subtab${sub === 'private' ? ' is-on' : ''}`}
          data-testid="desk-clientele-tab-private" onClick={() => setSub('private')}>
          Private clientele {phase === 'ready' ? <span className="tsend__n">{priv.length}</span> : null}
        </button>
      </div>
      {sub === 'ai' ? (
        <>
          {linking ? <LinkCharacter onDone={() => { setLinking(false); void load(); }} /> : null}
          <p className="tsend__hint">From the requests productions sent you, and characters you linked yourself. The value is their budget lines.</p>
          {phase === 'ready' && ai.length === 0 ? <p className="tsend__empty" data-testid="desk-clientele-empty">No CostumeAI clients yet.</p> : (
            <div className="desk__clients">
              {ai.map((c) => (
                <article key={`${c.projectId}:${c.characterId}`} className="desk__client" data-testid="desk-client" data-character={c.characterId}>
                  <Monogram name={c.name} size="md" />
                  <div className="desk__client-main">
                    <b>{c.name}</b>
                    <small>{c.production}{c.performer === null ? '' : ` · ${c.performer}`}</small>
                    <span className="desk__client-tag">CostumeAI</span>
                  </div>
                  <div className="desk__client-value">
                    <small>{c.requests === 0 ? 'Linked by you' : `${c.requests} request${c.requests === 1 ? '' : 's'}`}</small>
                    {c.value === null ? null : <b data-testid="desk-client-value">{money(c.value.minor, c.value.currency)}</b>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="tsend__hint">Your own clients outside CostumeAI. They are on your desk only — no production can see them.</p>
          {phase === 'ready' && priv.length === 0 ? <p className="tsend__empty" data-testid="desk-private-empty">No private clients yet.</p> : (
            <div className="desk__clients">
              {priv.map((c) => (
                <article key={c.id} className="desk__client" data-testid="desk-private-client" data-client={c.id}>
                  <Monogram name={c.name} size="md" />
                  <div className="desk__client-main">
                    <b>{c.name}</b>
                    <small>{[c.kind ?? 'Client', c.city].filter((x): x is string => x !== null).join(' · ')}</small>
                    <span className="desk__client-tag is-private">Private</span>
                  </div>
                  <div className="desk__client-value">
                    <small>{c.orders} order{c.orders === 1 ? '' : 's'}</small>
                    {c.value === null ? null : <b>{money(c.value.minor, c.value.currency)}</b>}
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="tsend tsend__form" data-testid="desk-private-form">
            <h4 className="tsend__title">+ Add private client</h4>
            <div className="tsend__grid is-four">
              <input className="phx__input" value={form.name} maxLength={120} placeholder="Name" aria-label="Name" data-testid="desk-private-name"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              <input className="phx__input" value={form.kind} maxLength={80} placeholder="Type — wedding, bespoke, festival…" aria-label="Type" data-testid="desk-private-kind"
                onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))} />
              <input className="phx__input" value={form.phone} maxLength={40} placeholder="Phone" aria-label="Phone" data-testid="desk-private-phone"
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              <input className="phx__input" value={form.city} maxLength={80} placeholder="City" aria-label="City" data-testid="desk-private-city"
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
            </div>
            {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-private-error">{error}</p>}
            <div className="tsend__foot"><button type="button" className="button" disabled={!hydrated} data-testid="desk-private-add" onClick={() => { void addPrivate(); }}>Add</button></div>
          </div>
        </>
      )}
    </section>
  );
}
