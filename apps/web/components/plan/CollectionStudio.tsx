'use client';

/**
 * PLAN A COLLECTION FOR A MOVIE — the teacher's 7 December page (his `top()`, `stats()`, `home()`, `lookCard()`,
 * `savedStrip()`, the Save collection dialog and the gallery), redrawn in his new markup, on the API's rows: the plan
 * and its looks (0160), what Scene Studio passed over (GET /api/collection-plan/<production>/studio) and the saved
 * collections (0178).
 *
 * What is real, and where it differs from his file:
 *   - His seven figures: scenes and locations are the production's newest script's; characters are its
 *     characters; "changes in the script" is the costume changes the app derives from that script; garments, cost,
 *     budget left and ready are the API's totals. With no script, the figures say so rather than show a zero.
 *   - A look card's portrait is the character's photo from its profile, or an illustrated portrait with its initials.
 *     His "Look 1" is not printed: a look has no stored number, and a number counted from the list's order would
 *     change when a look is removed.
 *   - His look workspace (scenes by story day, palette, lookbook) is the app's Characters and Mood board pages; a
 *     look opens here as a dialog to change it, share it or save it to My Library.
 *   - The gallery is the portraits the production has; looks carry no pictures yet.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { ENSEMBLE, LOOK_STATUS, budgetFill, inr, lookWho, minorToRupees, planCsv, rupeesToMinor, type LookStatus, type PlanAnswer, type PlanLook, type PlanTotals } from '../../lib/collection-plan';
import { SaveDialog, ShareDialog, ShareGlyph, say, type SaveTarget, type ShareTarget } from '../commerce/Dialogs';
import { Glyph } from '../commerce/glyphs';
import { StudioIcon } from '../studio/StudioIcon';
import { plural } from '../../lib/sizes';

interface Studio { scriptCount: number; scenes: number; locations: number; characters: { id: string; name: string; photoUrl: string | null; scenes: number }[]; costumeChanges: number }
interface Version { id: string; name: string; budgetMinor: number | null; looks: { character: string | null; description: string | null }[]; savedAt: string | null; savedBy: string }
type Saved = { ok: true; body: unknown } | { ok: false; error: string };

async function call(url: string, method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<Saved> {
  const r = await fetch(url, { method, cache: 'no-store', headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).catch(() => null);
  if (r === null) return { ok: false, error: 'the studio could not be reached' };
  const json = r.status === 204 ? {} : await r.json().catch(() => null) as { error?: string } | null;
  if (!r.ok) return { ok: false, error: json?.error ?? `the studio answered ${r.status}` };
  return { ok: true, body: json };
}

/** His illustrated portrait (`portrait(k)`) when a character has no photo: a tint and the initials. */
function Portrait({ name, url }: { name: string; url: string | null }): React.ReactElement {
  if (url !== null) {
    // eslint-disable-next-line @next/next/no-img-element -- a presigned character photo
    return <img src={url} alt="" />;
  }
  let h = 7;
  for (const c of name) h = (h * 33 + c.charCodeAt(0)) % 360;
  const ini = name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase();
  return (
    <svg viewBox="0 0 400 500" role="img" aria-label={name}>
      <defs><linearGradient id={`pg${h}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={`hsl(${h} 45% 62%)`} /><stop offset="1" stopColor={`hsl(${(h + 40) % 360} 40% 42%)`} /></linearGradient></defs>
      <rect width="400" height="500" fill={`url(#pg${h})`} />
      <circle cx="200" cy="190" r="74" fill="#fff" fillOpacity=".25" /><path d="M60 500c0-92 62-150 140-150s140 58 140 150z" fill="#fff" fillOpacity=".2" />
      <text x="200" y="452" textAnchor="middle" fontFamily="Inter,Arial,sans-serif" fontSize="46" fontWeight="800" fill="#fff" fillOpacity=".85" letterSpacing="6">{ini}</text>
    </svg>
  );
}

export function CollectionStudio({ projects, projectId, projectTitle, initial, canWrite }: {
  projects: { id: string; title: string }[]; projectId: string; projectTitle: string; initial: PlanAnswer; canWrite: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [plan, setPlan] = useState(initial.plan);
  const [looks, setLooks] = useState<PlanLook[]>(initial.looks);
  const [totals, setTotals] = useState<PlanTotals>(initial.totals);
  const [studio, setStudio] = useState<Studio | null | 'unread'>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<PlanLook | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [share, setShare] = useState<ShareTarget | null>(null);
  const [save, setSave] = useState<SaveTarget | null>(null);
  const pid = encodeURIComponent(projectId);
  const base = `/api/collection-plan/${pid}`;

  const loadSide = useCallback(async () => {
    const [s, v] = await Promise.all([call(`${base}/studio`, 'GET'), call(`${base}/versions`, 'GET')]);
    setStudio(s.ok ? s.body as Studio : 'unread');
    setVersions(v.ok ? (v.body as { versions: Version[] }).versions : null);
  }, [base]);
  useEffect(() => { void loadSide(); }, [loadSide]);

  const failed = (what: string, error: string): void => setNote({ bad: true, text: `${what} was not saved: ${error}.` });
  async function savePlan(patch: Partial<{ budgetMinor: number | null; shootStarts: string | null; notes: string | null }>, what: string): Promise<void> {
    const r = await call(base, 'PUT', patch);
    if (!r.ok) { failed(what, r.error); return; }
    const body = r.body as PlanAnswer;
    setPlan(body.plan); setTotals(body.totals);
    setNote({ bad: false, text: `${what} saved.` });
  }
  function download(): void {
    const blob = new Blob([planCsv(projectTitle, plan.budgetMinor, looks)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Collection_${projectTitle.replace(/\W+/g, '_')}.csv`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  const st = studio === null || studio === 'unread' ? null : studio;
  const photoOf = (characterId: string | null): string | null => (characterId === null || st === null ? null : st.characters.find((c) => c.id === characterId)?.photoUrl ?? null);
  const fill = budgetFill(totals.plannedMinor, totals.budgetMinor);
  const over = totals.leftMinor !== null && totals.leftMinor < 0;
  const pct = totals.budgetMinor === null || totals.budgetMinor <= 0 ? null : Math.round((totals.plannedMinor / totals.budgetMinor) * 100);
  const noScript = st !== null && st.scriptCount === 0;
  const portraits = st === null ? [] : st.characters.filter((c) => c.photoUrl !== null);

  return (
    <div className="sv-pcw" data-testid="pcol">
      <div className="sv-pc-top">
        <label>Movie / project
          <select value={projectId} onChange={(e) => router.push(`/collection-plan?project=${encodeURIComponent(e.target.value)}`)} data-testid="pcol-project">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <label>Collection budget (₹)
          <input type="number" min={0} step={10000} inputMode="decimal" defaultValue={minorToRupees(plan.budgetMinor)} disabled={!canWrite} data-testid="pcol-budget"
            onBlur={(e) => {
              const minor = rupeesToMinor(e.currentTarget.value);
              if (minor === undefined) { failed('The budget', 'write it in rupees, like 1800000'); return; }
              if (minor !== plan.budgetMinor) void savePlan({ budgetMinor: minor }, 'The budget');
            }} />
        </label>
        <label>Shoot starts
          <input type="date" defaultValue={plan.shootStarts ?? ''} disabled={!canWrite} data-testid="pcol-shoot"
            onChange={(e) => { void savePlan({ shootStarts: e.currentTarget.value === '' ? null : e.currentTarget.value }, 'The shoot date'); }} />
        </label>
        <span style={{ flex: 1 }} />
        <button type="button" className="sv-mmb" disabled={looks.length === 0 || !canWrite} onClick={() => setSaving(true)} data-testid="pcol-save"><Glyph n="doc" s={13} /> Save collection</button>
        <button type="button" className="sv-mmb" onClick={() => setGallery(true)} data-testid="pcol-gallery"><StudioIcon n="layers" s={13} sw={2} /> Gallery view{portraits.length > 0 ? <em className="sv-pc-bdg">{portraits.length}</em> : null}</button>
        <button type="button" className="sv-mmb" onClick={download} disabled={looks.length === 0} data-testid="pcol-download"><Glyph n="download" s={13} /> Download plan</button>
      </div>

      <div className="sv-pc-st" data-testid="pcol-totals">
        <Link className="sv-pc-t" href={`/scene?project=${pid}`}><b data-testid="pcol-scenes">{st === null ? '…' : noScript ? '—' : st.scenes}</b><span>scenes from Scene Studio</span><em>{st === null ? '' : noScript ? 'no script yet' : `${st.locations} location${st.locations === 1 ? '' : 's'}`}</em></Link>
        <Link className="sv-pc-t" href="/characters"><b data-testid="pcol-characters">{st === null ? '…' : st.characters.length}</b><span>characters</span><em>Open profiles</em></Link>
        <button type="button" className="sv-pc-t"><b data-testid="pcol-looks">{totals.looks}{st === null || noScript ? null : <small>/{st.costumeChanges}</small>}</b><span>looks planned</span>
          <em>{st === null ? '' : noScript ? 'no script yet' : `${st.costumeChanges} change${st.costumeChanges === 1 ? '' : 's'} in the script`}</em></button>
        <button type="button" className="sv-pc-t"><b data-testid="pcol-garments">{totals.garments}</b><span>garments</span><em>across {totals.looks} look{totals.looks === 1 ? '' : 's'}</em></button>
        <button type="button" className="sv-pc-t"><b data-testid="pcol-planned">{inr(totals.plannedMinor)}</b><span>planned cost</span><em>{pct === null ? 'no budget set' : `${pct}% of budget`}</em></button>
        {totals.leftMinor === null
          ? <button type="button" className="sv-pc-t"><b data-testid="pcol-left">—</b><span>budget left</span><em>no budget set</em></button>
          : <button type="button" className={`sv-pc-t ${over ? 'sv-bad' : 'sv-ok'}`}><b data-testid="pcol-left">{inr(Math.abs(totals.leftMinor))}</b><span>{over ? 'over budget' : 'budget left'}</span><em>of {inr(totals.budgetMinor ?? 0)}</em></button>}
        <button type="button" className="sv-pc-t"><b data-testid="pcol-ready">{totals.ready}<small>/{totals.looks}</small></b><span>ready</span><em>{totals.looks - totals.ready} in progress</em></button>
      </div>
      <div className="sv-pc-bar" role="img" aria-label={totals.budgetMinor === null ? 'No budget set' : `${fill}% of the budget planned`}><i style={{ width: `${fill}%` }} className={over ? 'sv-bad' : undefined} /></div>

      {studio === 'unread' ? <p className="sv-pcol-msg sv-bad" role="alert">What Scene Studio passed over could not be read just now.</p> : null}
      <div className="sv-pc-imp" data-testid="pcol-imported">
        <span><StudioIcon n="layers" s={14} sw={2} /></span>
        {noScript || st === null ? (
          <div><b>Nothing passed over from Scene Studio yet</b><small>Upload this film&rsquo;s script in Scene Studio: its scenes and characters arrive here, so each look begins with real context.</small></div>
        ) : (
          <div><b>Imported from Scene Studio</b><small>{plural(st.scenes, 'scene')} · {plural(st.characters.length, 'character')} · {plural(st.costumeChanges, 'costume change')}. Pick a character to read their scenes and plan their looks.</small></div>
        )}
        {noScript ? <Link className="sv-mmb sv-dk" href={`/scene?project=${pid}`}>Open Scene Studio</Link> : <Link className="sv-mmb sv-dk" href="/characters">Open characters</Link>}
      </div>

      <div className="sv-pc-tb">
        <h3>Looks in this collection</h3>
        {canWrite ? <button type="button" className="sv-mmb sv-dk" onClick={() => setEditing('new')} data-testid="pcol-add"><StudioIcon n="plus" s={13} sw={2.4} /> Plan a look</button> : null}
      </div>
      {looks.length > 0 ? (
        <div className="sv-pc-lks" data-testid="pcol-list">
          {looks.map((l) => {
            const step = LOOK_STATUS.findIndex((s) => s.key === l.status);
            return (
              <button key={l.id} type="button" className="sv-pc-lk" data-look={l.id} data-testid="pcol-look" onClick={() => setEditing(l)}>
                <Portrait name={lookWho(l)} url={photoOf(l.characterId)} />
                <div>
                  <small>{lookWho(l)}</small>
                  <b>{l.description ?? 'Untitled look'}</b>
                  <span>{l.scene ?? 'No scenes yet'} · {l.garments} garment{l.garments === 1 ? '' : 's'} · {inr(l.costMinor)}</span>
                </div>
                <em className={`sv-pst sv-s${step}`}>{LOOK_STATUS[step]?.label ?? l.status}</em>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="sv-mm-e" data-testid="pcol-empty">
          <b>No looks yet.</b>
          <span>Start from a character. Their scenes, locations and co-stars come from Scene Studio, so each look begins with real context.</span>
          {canWrite ? <button type="button" className="sv-mmb sv-dk" onClick={() => setEditing('new')}>Plan the first look</button> : null}
        </div>
      )}

      {versions === null || versions.length === 0 ? null : (
        <>
          <div className="sv-pc-tb"><h3>Saved collections <span className="sv-pc-mu">{versions.length}</span></h3></div>
          <div className="sv-pc-sv" data-testid="pcol-versions">
            {versions.map((v) => (
              <div className="sv-pc-svc" key={v.id} data-version={v.id}>
                <div className="sv-th"><span>{v.looks.length} look{v.looks.length === 1 ? '' : 's'}</span></div>
                <b>{v.name}</b>
                <small>{v.savedAt === null ? '' : new Date(v.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {v.savedBy}</small>
                <div className="sv-ac">
                  <button type="button" className="sv-mmb" onClick={() => setSave({ kind: 'collection_version', refId: v.id, area: 'plan', name: v.name, what: projectTitle })}>Save to My Library</button>
                  <button type="button" className="sv-mmb" onClick={() => setShare({ title: v.name, subtitle: `${projectTitle} · ${plural(v.looks.length, 'look')}`, kind: 'Plan a collection', link: `/collection-plan?project=${pid}` })}><ShareGlyph s={13} /> Share</button>
                  {canWrite ? <button type="button" className="sv-mmb sv-ghost" aria-label={`Delete ${v.name}`} onClick={() => {
                    void call(`/api/collection-versions/${encodeURIComponent(v.id)}`, 'DELETE').then(async (r) => { if (!r.ok) { failed('Deleting the saved collection', r.error); return; } await loadSide(); });
                  }}><Glyph n="trash" s={13} /></button> : null}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="sv-pc-n">
        <label>Collection notes
          <textarea rows={3} defaultValue={plan.notes ?? ''} disabled={!canWrite} placeholder="Palette, era, fabrics, what ties the collection together…" data-testid="pcol-notes" maxLength={4000}
            onBlur={(e) => {
              const typed = e.currentTarget.value.trim() === '' ? null : e.currentTarget.value;
              if ((typed ?? '') !== (plan.notes ?? '')) void savePlan({ notes: typed }, 'The notes');
            }} />
        </label>
      </div>
      {canWrite ? null : <p className="sv-pcol-ro" data-testid="pcol-read-only">You can read this plan; only the studio’s team changes it.</p>}
      <p role="status" aria-live="polite" className={note?.bad ? 'sv-pcol-msg sv-bad' : 'sv-pcol-msg'} data-testid="pcol-status">{note?.text ?? ''}</p>

      {editing === null ? null : (
        <LookDialog look={editing === 'new' ? null : editing} characters={initial.characters} canWrite={canWrite} base={base} projectTitle={projectTitle}
          onClose={() => setEditing(null)}
          onSaved={(look, t) => { setLooks((ls) => (ls.some((x) => x.id === look.id) ? ls.map((x) => (x.id === look.id ? look : x)) : [...ls, look])); setTotals(t); setNote({ bad: false, text: 'The look was saved.' }); }}
          onRemoved={(id, t) => { setLooks((ls) => ls.filter((x) => x.id !== id)); setTotals(t); setNote({ bad: false, text: 'The look was removed.' }); }}
          onShare={(l) => setShare({ title: l.description ?? 'Untitled look', subtitle: `${lookWho(l)} · ${projectTitle}`, kind: 'Plan a collection', link: `/collection-plan?project=${pid}` })}
          onSaveToLibrary={(l) => setSave({ kind: 'collection_look', refId: l.id, area: 'plan', name: `${lookWho(l)} · ${l.description ?? 'Untitled look'}`, what: projectTitle })} />
      )}
      {saving ? (
        <SaveCollection projectTitle={projectTitle} base={base} onClose={() => setSaving(false)} onSaved={async () => { setSaving(false); await loadSide(); say('Collection saved'); }} />
      ) : null}
      {gallery ? (
        <div className="sv-pc-mo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setGallery(false); }}>
          <div className="sv-pc-mc" role="dialog" aria-label="Gallery" data-testid="pcol-gallery-view">
            <div className="sv-pc-mh"><h3>Gallery · {projectTitle}</h3></div>
            <div className="sv-pc-mb2">
              {portraits.length === 0 ? (
                <div className="sv-mm-e"><b>No images yet.</b><span>Add character photos on their profiles. They collect here as one gallery.</span><Link className="sv-mmb sv-dk" href="/characters">Open characters</Link></div>
              ) : (
                <div className="sv-pc-ms">{portraits.map((c) => (
                  // eslint-disable-next-line @next/next/no-img-element -- a presigned character photo
                  <figure key={c.id} data-character={c.id}><img src={c.photoUrl ?? ''} alt={c.name} loading="lazy" /><figcaption>{c.name}</figcaption></figure>
                ))}</div>
              )}
            </div>
            <div className="sv-pc-ma"><button type="button" className="sv-mmb" onClick={() => setGallery(false)}>Close</button></div>
          </div>
        </div>
      ) : null}
      {share === null ? null : <ShareDialog target={share} onClose={() => setShare(null)} />}
      {save === null ? null : <SaveDialog target={save} onClose={() => setSave(null)} onSaved={() => undefined} />}
    </div>
  );
}

/** His "Save this collection": a named copy of every look as it is now. */
function SaveCollection({ projectTitle, base, onClose, onSaved }: { projectTitle: string; base: string; onClose: () => void; onSaved: () => Promise<void> }): React.ReactElement {
  const [name, setName] = useState(`${projectTitle} · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="sv-pc-mo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-pc-mc sv-sm" role="dialog" aria-label="Save this collection" data-testid="pcol-save-dialog">
        <div className="sv-pc-mh"><h3>Save this collection</h3></div>
        <div className="sv-pc-mb2">
          <p className="sv-pc-mu">A copy of every look as it is now. Keep planning afterwards, then save again as a new version.</p>
          <label className="sv-pc-f">Collection name<input value={name} maxLength={120} onChange={(e) => setName(e.currentTarget.value)} data-testid="pcol-save-name" /></label>
          {error === null ? null : <p className="sv-pcol-msg sv-bad" role="alert">{error}</p>}
        </div>
        <div className="sv-pc-ma">
          <button type="button" className="sv-mmb" onClick={onClose}>Cancel</button>
          <button type="button" className="sv-mmb sv-dk" data-testid="pcol-save-confirm" onClick={() => {
            void call(`${base}/versions`, 'POST', { name }).then(async (r) => { if (!r.ok) { setError(r.error); return; } await onSaved(); });
          }}>Save collection</button>
        </div>
      </div>
    </div>
  );
}

/** A look: his card's fields, changed in one dialog, with Share and Save to My Library. */
function LookDialog({ look, characters, canWrite, base, projectTitle, onClose, onSaved, onRemoved, onShare, onSaveToLibrary }: {
  look: PlanLook | null; characters: { id: string; name: string }[]; canWrite: boolean; base: string; projectTitle: string; onClose: () => void;
  onSaved: (look: PlanLook, totals: PlanTotals) => void; onRemoved: (id: string, totals: PlanTotals) => void; onShare: (l: PlanLook) => void; onSaveToLibrary: (l: PlanLook) => void;
}): React.ReactElement {
  const [f, setF] = useState({
    characterId: look === null ? characters[0]?.id ?? '' : look.characterId ?? '', scene: look?.scene ?? '', description: look?.description ?? '',
    garments: String(look?.garments ?? 1), cost: look === null ? '' : minorToRupees(look.costMinor), status: (look?.status ?? 'idea') as LookStatus,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (): Promise<void> => {
    const garments = Number(f.garments);
    if (!Number.isInteger(garments) || garments < 0) { setError('Write the garments as a whole number.'); return; }
    const cost = rupeesToMinor(f.cost);
    if (cost === undefined) { setError('Write the cost in rupees, like 86000.'); return; }
    const body = { characterId: f.characterId === '' ? null : f.characterId, scene: f.scene.trim() === '' ? null : f.scene, description: f.description.trim() === '' ? null : f.description,
      garments, costMinor: cost ?? 0, status: f.status };
    setBusy(true);
    const r = look === null ? await call(`${base}/looks`, 'POST', body) : await call(`/api/collection-looks/${encodeURIComponent(look.id)}`, 'PATCH', body);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    const out = r.body as { look: PlanLook; totals: PlanTotals };
    onSaved(out.look, out.totals);
    onClose();
  };
  const remove = async (): Promise<void> => {
    if (look === null) return;
    const r = await call(`/api/collection-looks/${encodeURIComponent(look.id)}`, 'DELETE');
    if (!r.ok) { setError(r.error); return; }
    onRemoved(look.id, (r.body as { totals: PlanTotals }).totals);
    onClose();
  };
  return (
    <div className="sv-pc-mo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-pc-mc" role="dialog" aria-label={look === null ? 'Plan a look' : 'Look'} data-testid="pcol-look-dialog">
        <div className="sv-pc-mh"><h3>{look === null ? 'Plan a look' : look.description ?? 'Untitled look'}</h3><small className="sv-pc-mu">{projectTitle}</small></div>
        <div className="sv-pc-mb2 sv-pc-fm">
          <label className="sv-pc-f">Character
            <select value={f.characterId} disabled={!canWrite} onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, characterId: v })); }} data-testid="pcol-look-character">
              {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="">{ENSEMBLE}</option>
            </select>
          </label>
          <label className="sv-pc-f">Look name · garment name
            <input value={f.description} maxLength={300} disabled={!canWrite} placeholder="e.g. Officer greatcoat, frozen lake" onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, description: v })); }} data-testid="pcol-look-description" />
          </label>
          <label className="sv-pc-f">Scenes <small>as the team writes them</small>
            <input value={f.scene} maxLength={60} disabled={!canWrite} placeholder="e.g. Sc 1, Sc 3" onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, scene: v })); }} data-testid="pcol-look-scene" />
          </label>
          <div className="sv-pc-fm2">
            <label className="sv-pc-f">Garments<input type="number" min={0} max={500} value={f.garments} disabled={!canWrite} onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, garments: v })); }} data-testid="pcol-look-garments" /></label>
            <label className="sv-pc-f">Cost (₹)<input type="number" min={0} step={1000} value={f.cost} disabled={!canWrite} onChange={(e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, cost: v })); }} data-testid="pcol-look-cost" /></label>
            <label className="sv-pc-f">Status
              <select value={f.status} disabled={!canWrite} onChange={(e) => { const v = e.currentTarget.value as LookStatus; setF((x) => ({ ...x, status: v })); }} data-testid="pcol-look-status">
                {LOOK_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>
          {error === null ? null : <p className="sv-pcol-msg sv-bad" role="alert" data-testid="pcol-look-error">{error}</p>}
        </div>
        <div className="sv-pc-ma">
          {look !== null && canWrite ? <button type="button" className="sv-mmb sv-ghost" onClick={() => { void remove(); }} data-testid="pcol-delete"><Glyph n="trash" s={13} /> Delete</button> : null}
          {look === null ? null : <button type="button" className="sv-mmb" onClick={() => onSaveToLibrary(look)} data-testid="pcol-look-library"><StudioIcon n="bookmark" s={13} sw={2} /> Save to My Library</button>}
          {look === null ? null : <button type="button" className="sv-mmb" onClick={() => onShare(look)} data-testid="pcol-look-share"><ShareGlyph s={13} /> Share to team</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="sv-mmb" onClick={onClose}>Cancel</button>
          {canWrite ? <button type="button" className="sv-mmb sv-dk" disabled={busy} onClick={() => { void submit(); }} data-testid="pcol-look-save">{look === null ? 'Add the look' : 'Save the look'}</button> : null}
        </div>
      </div>
    </div>
  );
}
