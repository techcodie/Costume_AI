'use client';

/**
 * PINTEREST MOOD BOARD — sir's 7 December page (his `build()`, `boardsView()`, `boardPage()`, `sideHTML()`,
 * `lightbox()` and the plan's collage), in his markup, on the studio's reference boards (0141; GET
 * /api/reference-boards) with 0178's remark and plan place on each pin.
 *
 * "Open a board to see every pin, enlarge it, add a remark and push it to your plan":
 *   - a board opens on every pin it holds; a pin opens enlarged (his lightbox), with Previous and Next;
 *   - its remark is kept on the pin (PUT /api/reference-board-items/<id>/remark);
 *   - "Push to Plan your mood board" keeps the remark and gives the pin one of the plan's four places
 *     (POST …/plan, refused with a sentence when four are taken); Plan your mood board shows those pins and
 *     their remarks, and Clear sheet takes them all out.
 *
 * Where it differs from his file: nothing is imported from Pinterest (there is no Pinterest connection), so a pin is
 * an uploaded picture, or a Pinterest link kept with its picture and the creator's consent, as on the reference
 * boards before; his sheet's typed fields, prompt and drawn renders are not built: Generated images are the
 * Image workspace's, counted there. The older reference boards page is at `?tab=reference`.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { uploadFile } from '../../lib/files';
import { ServerImage } from '../ServerMedia';
import { StudioIcon } from '../studio/StudioIcon';
import { say } from './Dialogs';
import { Glyph } from './glyphs';

interface Pin { id: string; kind: 'image' | 'pin'; fileId: string | null; pinUrl: string | null; caption: string | null; category: string; projectLabel: string | null; remark: string | null; planSlot: number | null; createdAt: string }
interface Board { id: string; name: string; projectLabel: string | null; movie: string | null; scene: string | null; items: Pin[] }
type Tab = 'boards' | 'plan' | 'gen';
type Filter = 'all' | 'remark' | 'plan';

const PIN_URL = /^https?:\/\/([a-z0-9-]+\.)*(pinterest\.[a-z.]+|pin\.it)(\/|$)/i;
/** His pins' heights in the masonry (`SHAPES`): a pin's shape comes from its own id, so it does not move. */
const SHAPES = [1.25, 1, 1.4, 1.15, 0.9, 1.3];
const shapeOf = (id: string): number => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return SHAPES[h % SHAPES.length] ?? 1;
};
const titleOf = (p: Pin): string => p.caption ?? (p.kind === 'pin' ? 'Pinterest pin' : 'Picture');

async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: (answer as { error?: string }).error ?? `The studio answered ${r.status}.` };
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}

function PinImage({ pin }: { pin: Pin }): React.ReactElement {
  return pin.fileId === null ? <span className="sv-mbe">No picture yet</span> : <ServerImage fileId={pin.fileId} alt={titleOf(pin)} />;
}

export function PinterestBoards({ productions, startBoard }: { productions: readonly string[]; startBoard: string | null }): React.ReactElement {
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('boards');
  const [cur, setCur] = useState<string | null>(startBoard);
  const [planBoard, setPlanBoard] = useState<string | null>(startBoard);
  const [generated, setGenerated] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    const r = await api<{ boards: Board[] }>('GET', 'reference-boards');
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null);
    setBoards(r.value.boards);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void api<{ total: number }>('GET', 'image-generations').then((r) => setGenerated(r.ok ? r.value.total : null));
  }, []);
  const all = boards ?? [];
  const board = all.find((b) => b.id === cur) ?? null;
  const pb = all.find((b) => b.id === planBoard) ?? all.find((b) => b.items.some((i) => i.planSlot !== null)) ?? all[0] ?? null;
  const open = (id: string | null): void => {
    setCur(id); setTab('boards');
    const u = new URL(window.location.href);
    if (id === null) u.searchParams.delete('board'); else u.searchParams.set('board', id);
    window.history.replaceState(null, '', u.toString());
  };
  const clearSheet = async (): Promise<void> => {
    if (pb === null) return;
    const inPlan = pb.items.filter((i) => i.planSlot !== null);
    for (const p of inPlan) await api('DELETE', `reference-board-items/${p.id}/plan`);
    await load();
    say(inPlan.length === 0 ? 'The plan was already empty.' : 'The sheet is clear.');
  };

  return (
    <div className="sv-abp sv-sup sv-mmp sv-mbp sv-own" data-testid="mb-page">
      <div className="sv-sp-head">
        <span className="sv-sp-logo"><StudioIcon n="pinI" s={12} sw={2} /></span>
        <span className="sv-sp-title">Pinterest mood board</span>
        <span className="sv-ms-sub">Collect images into boards, plan a look from them, then turn the prompt into images</span>
        <button type="button" className="sv-mmb" onClick={() => { void clearSheet(); }} data-testid="mb-clear">Clear sheet</button>
        <Link className="sv-x sv-sp-x" href="/studio/design-studio">✕ Close</Link>
      </div>
      <nav className="sv-mm-tabs">
        <button type="button" className={tab === 'boards' ? 'sv-on' : ''} onClick={() => setTab('boards')} data-testid="mb-tab-boards"><StudioIcon n="layers" s={14} />Pinterest boards<em>{all.length}</em></button>
        <button type="button" className={tab === 'plan' ? 'sv-on' : ''} onClick={() => setTab('plan')} data-testid="mb-tab-plan"><Glyph n="layout" s={14} sw={1.8} />Plan your mood board</button>
        <button type="button" className={tab === 'gen' ? 'sv-on' : ''} onClick={() => setTab('gen')} data-testid="mb-tab-gen"><StudioIcon n="image" s={14} />Generated images<em>{generated ?? '—'}</em></button>
      </nav>
      <div className={`sv-mm-b sv-mbb${tab === 'plan' ? ' sv-wide' : ''}`} data-body>
        {failed !== null ? <p className="sv-mm-e" role="alert" data-testid="mb-unread">The boards could not be read: {failed}</p>
          : boards === null ? <p className="sv-mm-e" aria-busy="true">Reading the boards…</p>
          : tab === 'gen' ? (
            <div className="sv-mm-e" data-testid="mb-generated">
              <b>{generated === null ? 'Generated images could not be counted just now.' : `${generated} image${generated === 1 ? '' : 's'} generated in the Image workspace.`}</b>
              <span>Write a brief from your plan in the Image workspace; what it draws is kept there.</span>
              <Link className="sv-mmb sv-dk" href="/image-workspace#generated">Open the Image workspace</Link>
            </div>
          ) : tab === 'plan' ? (
            <PlanView boards={all} board={pb} onBoard={(id) => setPlanBoard(id)} reload={load} />
          ) : board === null ? (
            <>
              <div className="sv-mbb-h">
                <div><h1 className="sv-mbh1">Your boards</h1>
                  <p className="sv-mut">Make one board per film, scene or look. Open a board to see every pin, enlarge it, add a remark and push it to your plan. Real Pinterest import needs a Pinterest connection, so for now upload images, or keep a Pinterest pin&rsquo;s link with its picture.</p></div>
                <button type="button" className="sv-mmb sv-dk" onClick={() => setCreating(true)} data-testid="mb-create"><StudioIcon n="plus" s={13} sw={2.4} /> Create board</button>
              </div>
              <div className="sv-mbb-g" data-testid="mb-boards">
                {all.map((b) => (
                  <article key={b.id} className="sv-mbc" data-board={b.id} data-testid="mb-board" onClick={() => open(b.id)} role="link" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') open(b.id); }}>
                    <div className={`sv-mbc-c sv-n${Math.min(4, b.items.length)}`}>
                      {b.items.length === 0 ? <em>Empty board</em> : b.items.slice(0, 4).map((p) => <span key={p.id}><PinImage pin={p} /></span>)}
                    </div>
                    <div className="sv-mbc-b"><h3>{b.name}</h3><p>{b.items.length} pin{b.items.length === 1 ? '' : 's'}{b.projectLabel === null ? '' : ` · ${b.projectLabel}`}</p></div>
                    <button type="button" className="sv-mbc-p" onClick={(e) => { e.stopPropagation(); setPlanBoard(b.id); setTab('plan'); }}><Glyph n="layout" s={13} sw={1.8} /> Plan with this board</button>
                  </article>
                ))}
                <button type="button" className="sv-mbc sv-mbc-new" onClick={() => setCreating(true)}><StudioIcon n="plus" s={22} sw={2} /><b>Create a new board</b><span>Name it after a film, scene or look</span></button>
              </div>
            </>
          ) : (
            <BoardPage key={board.id} board={board} onBack={() => open(null)} reload={load} onPlan={() => { setPlanBoard(board.id); setTab('plan'); }} />
          )}
      </div>
      {creating ? (
        <CreateBoard productions={productions} onClose={() => setCreating(false)} onCreated={async (id) => { setCreating(false); await load(); open(id); }} />
      ) : null}
    </div>
  );
}

function CreateBoard({ productions, onClose, onCreated }: { productions: readonly string[]; onClose: () => void; onCreated: (id: string) => Promise<void> }): React.ReactElement {
  const [name, setName] = useState('');
  const [project, setProject] = useState(productions[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  const create = async (): Promise<void> => {
    const r = await api<{ id: string }>('POST', 'reference-boards', { name: name.trim(), ...(project.trim() === '' ? {} : { projectLabel: project.trim() }) });
    if (!r.ok) { setError(r.error); return; }
    await onCreated(r.value.id);
  };
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-mbmo-c" role="dialog" aria-label="Create a board" data-testid="mb-create-dialog">
        <h3>Create a new board</h3>
        <label className="sv-mbf">Name<input value={name} maxLength={60} placeholder="Name it after a film, scene or look" onChange={(e) => setName(e.currentTarget.value)} data-testid="mb-create-name" /></label>
        <label className="sv-mbf">Project<input list="mb-projects" value={project} maxLength={120} onChange={(e) => setProject(e.currentTarget.value)} />
          <datalist id="mb-projects">{productions.map((p) => <option key={p} value={p} />)}</datalist></label>
        {error === null ? null : <p className="sv-mb-err" role="alert">{error}</p>}
        <div className="sv-mbsb"><button type="button" className="sv-mmb" onClick={onClose}>Cancel</button><button type="button" className="sv-mmb sv-dk" onClick={() => { void create(); }} data-testid="mb-create-save">Create board</button></div>
      </div>
    </div>
  );
}

/** His board page: every pin, a side panel for the chosen one, his filters, and the lightbox. */
function BoardPage({ board, onBack, reload, onPlan }: { board: Board; onBack: () => void; reload: () => Promise<void>; onPlan: () => void }): React.ReactElement {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<string | null>(null);
  const [lb, setLb] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const pins = useMemo(() => board.items.filter((p) => {
    const t = q.trim().toLowerCase();
    if (t !== '' && !`${titleOf(p)} ${p.remark ?? ''}`.toLowerCase().includes(t)) return false;
    if (filter === 'remark') return p.remark !== null;
    if (filter === 'plan') return p.planSlot !== null;
    return true;
  }), [board.items, q, filter]);
  const inPlan = board.items.filter((p) => p.planSlot !== null).length;
  const withRemark = board.items.filter((p) => p.remark !== null).length;
  const selected = board.items.find((p) => p.id === sel) ?? null;
  const upload = async (files: FileList | null): Promise<void> => {
    if (files === null || files.length === 0) return;
    setBusy(true);
    let added = 0; const failed: string[] = [];
    for (const f of [...files]) {
      const up = await uploadFile(f, { kind: 'picture' });
      if (!up.ok) { failed.push(up.error); continue; }
      const r = await api('POST', `reference-boards/${board.id}/items`, { kind: 'image', fileId: up.file.id, caption: f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 200), category: 'costume' });
      if (r.ok) added += 1; else failed.push(r.error);
    }
    setBusy(false);
    say(failed.length === 0 ? `${added} image${added === 1 ? '' : 's'} added` : `${added} added · ${failed.length} not kept: ${failed[0] ?? ''}`);
    await reload();
  };
  const rename = async (name: string): Promise<void> => {
    if (name.trim() === '' || name.trim() === board.name) return;
    const r = await api('PATCH', `reference-boards/${board.id}`, { name: name.trim() });
    if (!r.ok) { say(r.error); return; }
    await reload();
  };
  const remove = async (): Promise<void> => {
    if (!window.confirm(`Delete the board "${board.name}" and its ${board.items.length} pins?`)) return;
    const r = await api('DELETE', `reference-boards/${board.id}`);
    if (!r.ok) { say(r.error); return; }
    say('Board deleted');
    onBack();
    await reload();
  };
  const toPlan = async (p: Pin): Promise<void> => {
    const r = await api<{ planSlot: number }>('POST', `reference-board-items/${p.id}/plan`);
    say(r.ok ? `In your plan, place ${r.value.planSlot} of 4` : r.error);
    await reload();
  };
  const removePin = async (p: Pin): Promise<void> => {
    const r = await api('DELETE', `reference-board-items/${p.id}`);
    if (!r.ok) { say(r.error); return; }
    if (sel === p.id) setSel(null);
    if (lb === p.id) setLb(null);
    await reload();
  };
  return (
    <div data-testid="mb-board-page" data-board={board.id}>
      <div className="sv-mbbh">
        <div className="sv-mbbh-bc"><button type="button" className="sv-mmb" onClick={onBack} data-testid="mb-all-boards"><Glyph n="back" s={13} /> All boards</button></div>
        <div className="sv-mbbh-t">
          <small>Board{board.projectLabel === null ? '' : ` · ${board.projectLabel}`}</small>
          <input className="sv-mb-name" defaultValue={board.name} maxLength={60} aria-label="Board name" title="Click to rename" onBlur={(e) => { void rename(e.currentTarget.value); }} />
          <span data-testid="mb-board-count">{board.items.length} pin{board.items.length === 1 ? '' : 's'}{inPlan > 0 ? ` · ${inPlan} in your plan` : ''}</span>
        </div>
        <div className="sv-mbbh-a">
          <label className="sv-mm-s"><input placeholder="Search this board…" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search this board" /></label>
          <label className="sv-mmb sv-dk" style={{ cursor: 'pointer' }} data-testid="mb-add-images"><Glyph n="download" s={13} /> {busy ? 'Adding…' : 'Add images'}
            <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => { void upload(e.currentTarget.files); e.currentTarget.value = ''; }} />
          </label>
          <button type="button" className="sv-mmb" onClick={() => setAdding(true)} data-testid="mb-add-pin"><Glyph n="link" s={13} /> Pinterest pin</button>
          <button type="button" className="sv-mmb" onClick={onPlan}><Glyph n="layout" s={13} /> Plan with this board</button>
          <button type="button" className="sv-mmb sv-ghost" aria-label="Delete board" onClick={() => { void remove(); }}><Glyph n="trash" s={13} /></button>
        </div>
      </div>
      <div className="sv-mbbx">
        <aside className="sv-mbsd">
          {selected === null ? null : (
            <div className="sv-mbsc sv-sel" data-testid="mb-side-pin">
              <div className="sv-mbsc-h"><b>{selected.remark === null ? 'Add a remark' : 'Remark kept'}</b><button type="button" className="sv-mbx" onClick={() => setSel(null)} aria-label="Close"><StudioIcon n="close" s={12} sw={2.4} /></button></div>
              <div className="sv-mbsel"><span><PinImage pin={selected} /></span><div><b>{titleOf(selected)}</b><small>{selected.planSlot === null ? 'Not in your plan' : `In your plan, place ${selected.planSlot}`}</small></div></div>
              {selected.remark === null ? null : <p className="sv-mb-remark">{selected.remark}</p>}
              <div className="sv-mbsb">
                <button type="button" className="sv-mmb" onClick={() => setLb(selected.id)}><Glyph n="expand" s={13} /> Enlarge</button>
                <button type="button" className="sv-mmb" onClick={() => { void toPlan(selected); }}><Glyph n="layout" s={13} /> Use in plan</button>
              </div>
            </div>
          )}
          <div className="sv-mbsc">
            <div className="sv-mbsc-h"><b>Project details</b></div>
            <h4 className="sv-mbpj">{board.projectLabel ?? 'No project yet'}</h4>
            <p className="sv-mbpj-s">{[board.movie, board.scene].filter((x): x is string => x !== null).join(' · ') || 'Name the film or scene on the reference boards page.'}</p>
            <div className="sv-mbpj-n"><span><b>{board.items.length}</b>pins</span><span><b>{withRemark}</b>with a remark</span><span><b>{inPlan}</b>in plan</span></div>
          </div>
          <div className="sv-mbsc">
            <div className="sv-mbsc-h"><b>Filter this board</b>{filter === 'all' && q === '' ? null : <button type="button" className="sv-mbx sv-txt" onClick={() => { setFilter('all'); setQ(''); }}>Reset</button>}</div>
            <div className="sv-mbfc">
              {([['all', 'All', board.items.length], ['remark', 'With a remark', withRemark], ['plan', 'In plan', inPlan]] as const).map(([k, l, n]) => (
                <button key={k} type="button" className={filter === k ? 'sv-on' : ''} onClick={() => setFilter(k)} data-filter={k}>{l} <em>{n}</em></button>
              ))}
            </div>
          </div>
        </aside>
        <div className="sv-mbmain">
          {pins.length === 0 ? (
            <div className="sv-mm-e"><b>{q !== '' || filter !== 'all' ? 'No images match these filters.' : 'This board is empty.'}</b><span>{q !== '' || filter !== 'all' ? 'Reset the filters on the left to see every image.' : 'Add images from your computer, or keep a Pinterest pin.'}</span></div>
          ) : (
            <div className="sv-mbm" data-testid="mb-pins">
              {pins.map((p) => (
                <figure key={p.id} className={`sv-mbpn${sel === p.id ? ' sv-sel' : ''}`} data-pin={p.id} data-testid="mb-pin" onClick={() => setSel(p.id)}>
                  <div className="sv-mbpn-i" style={{ aspectRatio: `1 / ${shapeOf(p.id)}` }}>
                    <PinImage pin={p} />
                    <div className="sv-mbp-a">
                      <button type="button" aria-label="Enlarge" onClick={(e) => { e.stopPropagation(); setLb(p.id); }} data-testid="mb-enlarge"><Glyph n="expand" s={12} /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); void toPlan(p); }}><Glyph n="layout" s={12} /> Use in plan</button>
                      <button type="button" aria-label="Remove pin" onClick={(e) => { e.stopPropagation(); void removePin(p); }}><Glyph n="trash" s={12} /></button>
                    </div>
                    {p.remark === null ? null : <span className="sv-mbpn-r" title={p.remark}><Glyph n="doc" s={11} /> Remark</span>}
                    {p.planSlot === null ? null : <span className="sv-mbpn-k" data-testid="mb-in-plan"><StudioIcon n="check" s={11} sw={3} /> In plan</span>}
                  </div>
                  <figcaption><b>{titleOf(p)}</b><small>{board.name}</small></figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
      {lb === null ? null : <Lightbox board={board} pinId={lb} onMove={setLb} onClose={() => setLb(null)} reload={reload} onRemove={removePin} />}
      {adding ? <AddPin board={board} onClose={() => setAdding(false)} onAdded={async () => { setAdding(false); await reload(); say('Pin added'); }} /> : null}
    </div>
  );
}

/** His lightbox: the pin enlarged, its remark, and Push to Plan your mood board. */
function Lightbox({ board, pinId, onMove, onClose, reload, onRemove }: {
  board: Board; pinId: string; onMove: (id: string) => void; onClose: () => void; reload: () => Promise<void>; onRemove: (p: Pin) => Promise<void>;
}): React.ReactElement | null {
  const i = board.items.findIndex((p) => p.id === pinId);
  const p = board.items[i];
  const [remark, setRemark] = useState(p?.remark ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setRemark(p?.remark ?? ''); setError(null); }, [p?.id, p?.remark]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
      const n = board.items.length;
      if (n > 1 && (e.target as HTMLElement | null)?.tagName !== 'TEXTAREA') {
        if (e.key === 'ArrowRight') onMove(board.items[(i + 1) % n]?.id ?? pinId);
        if (e.key === 'ArrowLeft') onMove(board.items[(i - 1 + n) % n]?.id ?? pinId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [board.items, i, onClose, onMove, pinId]);
  if (p === undefined) return null;
  const n = board.items.length;
  const saveRemark = async (): Promise<boolean> => {
    const r = await api('PUT', `reference-board-items/${p.id}/remark`, { remark: remark.trim() === '' ? null : remark });
    if (!r.ok) { setError(r.error); return false; }
    return true;
  };
  const push = async (): Promise<void> => {
    if (!(await saveRemark())) return;
    const r = await api<{ planSlot: number }>('POST', `reference-board-items/${p.id}/plan`);
    if (!r.ok) { setError(r.error); await reload(); return; }
    say(`Pushed to Plan your mood board, place ${r.value.planSlot} of 4`);
    await reload();
  };
  return (
    <div className="sv-mbLb" data-testid="mb-lightbox" data-pin={p.id}>
      <div className="sv-mbLb-s">
        <button type="button" className="sv-mbLb-x" onClick={onClose} aria-label="Close"><StudioIcon n="close" s={16} sw={2.4} /></button>
        {n > 1 ? (
          <>
            <button type="button" className="sv-mbLb-n sv-l" aria-label="Previous" onClick={() => onMove(board.items[(i - 1 + n) % n]?.id ?? p.id)}><Glyph n="back" s={16} sw={2.4} /></button>
            <button type="button" className="sv-mbLb-n sv-r" aria-label="Next" style={{ transform: 'scaleX(-1)' }} onClick={() => onMove(board.items[(i + 1) % n]?.id ?? p.id)} data-testid="mb-next"><Glyph n="back" s={16} sw={2.4} /></button>
          </>
        ) : null}
        <div className="sv-mbLb-i" title="Click to close" onClick={onClose}><PinImage pin={p} /></div>
        <aside className="sv-mbLb-a">
          <small data-testid="mb-lightbox-pos">{board.name} · pin {i + 1} of {n}</small>
          <h3>{titleOf(p)}</h3>
          {p.pinUrl === null ? null : <a href={p.pinUrl} target="_blank" rel="noopener noreferrer">Open on Pinterest</a>}
          <label>Remarks for this image
            <textarea rows={5} maxLength={1000} value={remark} placeholder="e.g. Keep this collar, make the cuff narrower, use this blue only for the lining…" onChange={(e) => setRemark(e.currentTarget.value)} data-testid="mb-remark" />
          </label>
          <p className="sv-mut">Optional. The remark is kept on this image and goes with it to your plan.</p>
          {error === null ? null : <p className="sv-mb-err" role="alert" data-testid="mb-lightbox-error">{error}</p>}
          <button type="button" className="sv-mmb sv-dk sv-big" onClick={() => { void push(); }} data-testid="mb-push"><Glyph n="layout" s={14} /> {p.planSlot === null ? 'Push to Plan your mood board' : 'Update in plan'}</button>
          <button type="button" className="sv-mmb" onClick={() => { void saveRemark().then(async (ok) => { if (ok) { say('Remark saved'); await reload(); } }); }} data-testid="mb-save-remark"><StudioIcon n="check" s={13} sw={2.6} /> Save remark only</button>
          <button type="button" className="sv-mmb sv-ghost" onClick={() => { void onRemove(p); }}><Glyph n="trash" s={13} /> Remove from board</button>
        </aside>
      </div>
    </div>
  );
}

/** A Pinterest pin kept as the reference boards keep one: its link, its picture, and the creator's consent. */
function AddPin({ board, onClose, onAdded }: { board: Board; onClose: () => void; onAdded: () => Promise<void> }): React.ReactElement {
  const [url, setUrl] = useState('');
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = async (): Promise<void> => {
    if (!PIN_URL.test(url.trim())) { setError('Paste a Pinterest link: https://pin.it/… or pinterest.com/pin/…'); return; }
    let fileId: string | null = null;
    if (file !== null) {
      const up = await uploadFile(file, { kind: 'picture' });
      if (!up.ok) { setError(up.error); return; }
      fileId = up.file.id;
    }
    const r = await api('POST', `reference-boards/${board.id}/items`, { kind: 'pin', pinUrl: url.trim(), consent, category: 'costume', ...(fileId === null ? {} : { fileId }), ...(caption.trim() === '' ? {} : { caption: caption.trim() }) });
    if (!r.ok) { setError(r.error); return; }
    await onAdded();
  };
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-mbmo-c" role="dialog" aria-label="Keep a Pinterest pin" data-testid="mb-pin-dialog">
        <h3>Keep a Pinterest pin</h3>
        <label className="sv-mbf">Pinterest link<input value={url} onChange={(e) => setUrl(e.currentTarget.value)} placeholder="https://pin.it/…" data-testid="mb-pin-url" /></label>
        <label className="sv-mbf">Its picture<input type="file" accept="image/*" onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)} /></label>
        <label className="sv-mbf">Title<input value={caption} maxLength={200} onChange={(e) => setCaption(e.currentTarget.value)} /></label>
        <label className="sv-mb-ck"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.currentTarget.checked)} data-testid="mb-pin-consent" /> The picture belongs to its creator on Pinterest; I keep it as an internal reference.</label>
        {error === null ? null : <p className="sv-mb-err" role="alert">{error}</p>}
        <div className="sv-mbsb"><button type="button" className="sv-mmb" onClick={onClose}>Cancel</button><button type="button" className="sv-mmb sv-dk" onClick={() => { void add(); }} data-testid="mb-pin-save">Keep the pin</button></div>
      </div>
    </div>
  );
}

/** Plan your mood board: the board's pins to pick from, the four in the plan as his collage, and their remarks. */
function PlanView({ boards, board, onBoard, reload }: { boards: Board[]; board: Board | null; onBoard: (id: string) => void; reload: () => Promise<void> }): React.ReactElement {
  if (board === null) return <div className="sv-mm-e"><b>No board yet.</b><span>Create a board, add images, then push them to your plan.</span></div>;
  const picked = board.items.filter((p) => p.planSlot !== null).sort((a, b) => (a.planSlot ?? 0) - (b.planSlot ?? 0));
  const toggle = async (p: Pin): Promise<void> => {
    const r = p.planSlot === null ? await api('POST', `reference-board-items/${p.id}/plan`) : await api('DELETE', `reference-board-items/${p.id}/plan`);
    if (!r.ok) say(r.error);
    await reload();
  };
  return (
    <div className="sv-mbpl" data-testid="mb-plan" data-board={board.id}>
      <div className="sv-mbv">
        <select value={board.id} onChange={(e) => onBoard(e.currentTarget.value)} aria-label="Board">
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="sv-mbv-s">
          {board.items.length === 0 ? <p className="sv-mut">This board has no images yet.</p> : board.items.map((p) => (
            <button key={p.id} type="button" className={`sv-mbv-i${p.planSlot === null ? '' : ' sv-on'}`} title={titleOf(p)} onClick={() => { void toggle(p); }} data-pin={p.id}>
              <PinImage pin={p} />{p.planSlot === null ? null : <b>{p.planSlot}</b>}
            </button>
          ))}
        </div>
        <small data-testid="mb-plan-count">{picked.length}/4 picked</small>
      </div>
      <div className="sv-mb-l">
        <div className="sv-mbs">
          <div className="sv-mbs-h"><span>mood board sheet</span><em>{board.name}</em></div>
          <div className="sv-mbz">
            {picked.length === 0 ? (
              <div className="sv-mbcol sv-none"><b>Pick up to 4 images</b><span>Tap images in the strip on the left, or push them from a board. They land here as your references.</span></div>
            ) : (
              <div className={`sv-mbcol sv-c${picked.length}`}>
                {picked.map((p) => <div key={p.id} className="sv-mbtile" data-pin={p.id}><PinImage pin={p} /><i className="sv-mbtn">{p.planSlot}</i><em>{titleOf(p)}</em></div>)}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="sv-mb-r">
        <div className="sv-mbp-t"><button type="button" className="sv-on">Bullets<em>{picked.length}</em></button></div>
        <div className="sv-mbp-b">
          <p className="sv-mbp-c">What you wrote on each image shows up here as bullet points.</p>
          {picked.length === 0 ? null : (
            <>
              <h5>Reference images</h5>
              <ul data-testid="mb-plan-remarks">{picked.map((p) => <li key={p.id} data-pin={p.id}><b>{p.planSlot}.</b> {titleOf(p)}{p.remark === null ? '' : ` — ${p.remark}`}</li>)}</ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
