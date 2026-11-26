'use client';

/**
 * MOODBOARDS, AS THE TEACHER DREW THEM (26 November 2026): the designer's own
 * reference boards — uploads and Pinterest pins — tagged to a project, a movie,
 * a scene and a client.
 *
 * The Moodboard Studio lists the boards as coloured cards (a collage of the
 * first three pictures, the board's tags, and how many images, pins and
 * customized pictures it holds), filtered by project. A board opens on its
 * hero — "+ Upload images", "Pinterest pin", "Edit board" — with its pictures
 * in columns, filtered by category. A picture opens large, with its points;
 * Customize drops numbered points on it, adjusts its look and retags it.
 *
 * ON THE SERVER (0141, /api/reference-boards). A pin keeps its Pinterest link
 * and the moment somebody said the picture is its creator's and kept as an
 * internal reference; its picture is added by hand (pasted, dropped or
 * chosen), because nothing here fetches from Pinterest. The project, movie and
 * scene are words; the studio's productions are offered as suggestions. The
 * "character" a board or picture is tagged to is one of the studio's clients,
 * as on Made to Measure, whose references can be picked from these pictures.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { uploadFile } from '../lib/files';
import { CARD_COLOURS, pastel } from '../lib/made-to-measure';
import { Lightbox } from './MadeToMeasureStudio';
import { ServerImage } from './ServerMedia';
import { TOAST_EVENT } from './Toast';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const PIN_URL = /^https?:\/\/([a-z0-9-]+\.)*(pinterest\.[a-z.]+|pin\.it)(\/|$)/i;

/** The design's categories, in its order; stored lower-case. */
const CATEGORIES = ['Costume', 'Fabric', 'Color', 'Print', 'Embroidery', 'Silhouette', 'Merchandise', 'Other'] as const;
const catKey = (label: string): string => label.toLowerCase();
const catLabel = (key: string): string => CATEGORIES.find((c) => catKey(c) === key) ?? 'Other';

interface Point { x: number; y: number; note: string }
interface Look { brightness: number; contrast: number; saturation: number; grayscale: boolean }
interface Item {
  id: string; kind: 'image' | 'pin'; fileId: string | null; pinUrl: string | null; caption: string | null; category: string;
  projectLabel: string | null; movie: string | null; scene: string | null; clientId: string | null; points: Point[]; look: Look;
}
interface Board { id: string; name: string; projectLabel: string | null; movie: string | null; scene: string | null; clientId: string | null; items: Item[] }
interface Person { id: string; name: string; colour: number }

const PLAIN: Look = { brightness: 100, contrast: 100, saturation: 100, grayscale: false };
const customized = (i: Item): boolean => i.points.length > 0 || i.look.brightness !== 100 || i.look.contrast !== 100 || i.look.saturation !== 100 || i.look.grayscale;
const filterOf = (l: Look): string | undefined => (l.brightness === 100 && l.contrast === 100 && l.saturation === 100 && !l.grayscale
  ? undefined : `brightness(${l.brightness}%) contrast(${l.contrast}%) saturate(${l.saturation}%)${l.grayscale ? ' grayscale(100%)' : ''}`);
const colours = (i: number): React.CSSProperties => {
  const c = CARD_COLOURS[i % CARD_COLOURS.length] ?? CARD_COLOURS[0] ?? ['#ffec82', '#e9c93a'];
  return { '--c': c[0], '--c2': c[1] } as React.CSSProperties;
};
const ini = (name: string): string => name.trim().slice(0, 2).toUpperCase();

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

function useEscape(onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

export function ReferenceBoards({ productions }: { productions: readonly string[] }): React.ReactElement {
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [proj, setProj] = useState('All');
  const [boardForm, setBoardForm] = useState<BoardFormState | null>(null);
  const [adding, setAdding] = useState<'upload' | 'pin' | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ boards: Board[] }>('GET', 'reference-boards');
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null);
    setBoards(r.value.boards);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void api<{ clients: { id: string; name: string }[] }>('GET', 'made-to-measure').then((r) => {
      if (r.ok) setPeople(r.value.clients.map((c, i) => ({ id: c.id, name: c.name, colour: i })));
    });
  }, []);

  const all = boards ?? [];
  const board = all.find((b) => b.id === openId) ?? null;
  const projects = useMemo(() => [...new Set(all.map((b) => b.projectLabel).filter((x): x is string => x !== null))], [all]);
  const suggestions = useMemo(() => ({
    projects: [...new Set([...productions, ...projects])],
    movies: [...new Set(all.map((b) => b.movie).filter((x): x is string => x !== null))],
    scenes: [...new Set(all.flatMap((b) => [b.scene, ...b.items.map((i) => i.scene)]).filter((x): x is string => x !== null))],
  }), [all, productions, projects]);

  return (
    <div className="mtm" data-testid="mtm-moods">
      <datalist id="mtm-dl-proj">{suggestions.projects.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="mtm-dl-movie">{suggestions.movies.map((p) => <option key={p} value={p} />)}</datalist>
      <datalist id="mtm-dl-scene">{suggestions.scenes.map((p) => <option key={p} value={p} />)}</datalist>
      {failed === null ? null : <p className="prj__note" role="alert" data-testid="mtm-moods-unavailable">The boards could not be read: {failed}</p>}
      {boards === null ? (failed === null ? <p className="mtm__muted" aria-live="polite">Reading the boards…</p> : null) : board === null ? (
        <BoardList boards={all} people={people} projects={projects} proj={proj} onProj={setProj}
          onOpen={(id) => { setOpenId(id); window.scrollTo(0, 0); }}
          onNew={() => setBoardForm({ name: '', projectLabel: projects[0] ?? productions[0] ?? '', movie: '', scene: '', clientId: '' })} />
      ) : (
        <BoardDetail board={board} index={all.indexOf(board)} people={people} reload={load}
          onBack={() => { setOpenId(null); window.scrollTo(0, 0); }}
          onAdd={setAdding}
          onEdit={() => setBoardForm({ id: board.id, name: board.name, projectLabel: board.projectLabel ?? '', movie: board.movie ?? '', scene: board.scene ?? '', clientId: board.clientId ?? '' })} />
      )}
      {boardForm === null ? null : (
        <BoardForm state={boardForm} people={people} onClose={() => setBoardForm(null)}
          onSaved={async (id, created) => {
            setBoardForm(null);
            await load();
            if (created) { setOpenId(id); window.scrollTo(0, 0); setAdding('upload'); } else toast('Board updated');
          }}
          onDeleted={async () => { setBoardForm(null); setOpenId(null); await load(); toast('Board deleted'); }} />
      )}
      {adding === null || board === null ? null : (
        <AddForm board={board} tab={adding} people={people} onTab={setAdding} onClose={() => setAdding(null)}
          onAdded={async (message) => { setAdding(null); await load(); toast(message); }} />
      )}
    </div>
  );
}

/* ── the list of boards ── */

function BoardList({ boards, people, projects, proj, onProj, onOpen, onNew }: {
  boards: Board[]; people: Person[]; projects: string[]; proj: string; onProj: (p: string) => void; onOpen: (id: string) => void; onNew: () => void;
}): React.ReactElement {
  const total = boards.reduce((n, b) => n + b.items.length, 0);
  const pins = boards.reduce((n, b) => n + b.items.filter((i) => i.kind === 'pin').length, 0);
  const shown = boards.filter((b) => proj === 'All' || b.projectLabel === proj);
  return (
    <>
      <div className="mtm__bar">
        <b>Mood board</b>
        <span>Make a board for a project, movie or scene, then fill it with images and Pinterest pins.</span>
        <button type="button" className="mtm__btn is-pri" onClick={onNew} data-testid="mtm-mood-new">+ New board</button>
      </div>
      <section className="mtm__panel" aria-labelledby="mtm-moods-title" data-testid="mtm-mood-panel">
        <h2 className="mtm__panel-title" id="mtm-moods-title">Moodboard Studio</h2>
        <p className="mtm__sub" data-testid="mtm-mood-summary">{boards.length} board{boards.length === 1 ? '' : 's'} · {total} images · {pins} from Pinterest</p>
        <div className="mtm__chips" style={{ marginTop: 16 }} role="group" aria-label="Project">
          {['All', ...projects].map((p) => (
            <button key={p} type="button" className={`mtm__fp${proj === p ? ' is-on' : ''}`} aria-pressed={proj === p} onClick={() => onProj(p)} data-testid="mtm-mood-proj" data-proj={p}>
              {p === 'All' ? 'All projects' : p}
            </button>
          ))}
        </div>
        <ul className="mtm__bgrid">
          {shown.map((b) => {
            const pics = b.items.filter((i) => i.fileId !== null).slice(0, 3);
            const np = b.items.filter((i) => i.kind === 'pin').length;
            const nc = b.items.filter(customized).length;
            const who = people.find((p) => p.id === b.clientId);
            const eyebrow = [b.projectLabel, b.movie].filter((x): x is string => x !== null).join(' · ') || 'Untagged';
            return (
              <li key={b.id}>
                <button type="button" className="mtm__bcard" style={colours(boards.indexOf(b))} onClick={() => onOpen(b.id)} data-testid="mtm-mood-card" data-board={b.id}>
                  {np > 0 ? <span className="mtm__bpin" title="Has Pinterest pins" aria-hidden="true">P</span> : null}
                  {pics.length === 0 ? (
                    <span className="mtm__bcol is-emp"><span><b>+</b>Add the first image</span></span>
                  ) : (
                    <span className={`mtm__bcol is-n${pics.length}`}>{pics.map((i) => <i key={i.id}><ServerImage fileId={i.fileId ?? ''} alt="" quiet /></i>)}</span>
                  )}
                  <span className="mtm__bbd">
                    <span className="mtm__beye">{eyebrow}</span>
                    <span className="mtm__bname">{b.name}</span>
                    <span className="mtm__bchips">
                      {b.scene === null ? null : <span className="mtm__wp is-s">{b.scene}</span>}
                      {who === undefined ? null : <span className="mtm__wp"><span className="mtm__ava" style={colours(who.colour)}>{ini(who.name)}</span>{who.name}</span>}
                    </span>
                    {([['Images', b.items.length], ['Pinterest pins', np], ['Customized', nc]] as const).map(([label, n], j) => (
                      <span key={label} className={`mtm__bk${n > 0 ? '' : ' is-off'}`} data-testid="mtm-mood-card-row" data-row={label}>
                        <span className="mtm__n">0{j + 1}</span><span className="mtm__t">{label}</span><span className="mtm__r">{n}</span>
                      </span>
                    ))}
                    <span className="mtm__bgo"><span>Open board</span><span aria-hidden="true">→</span></span>
                  </span>
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" className="mtm__add" onClick={onNew} data-testid="mtm-mood-new-tile">
              <span><span className="mtm__plus" aria-hidden="true">+</span><b>New board</b><span className="mtm__add-line" style={{ display: 'block' }}>Name it, tag it, add images</span></span>
            </button>
          </li>
        </ul>
      </section>
    </>
  );
}

/* ── one board ── */

function Tags({ i, people }: { i: { projectLabel: string | null; movie: string | null; scene: string | null; clientId: string | null }; people: Person[] }): React.ReactElement {
  const who = people.find((p) => p.id === i.clientId);
  const none = i.projectLabel === null && i.movie === null && i.scene === null && who === undefined;
  return (
    <>
      {i.projectLabel === null ? null : <span className="mtm__tg is-pj">{i.projectLabel}</span>}
      {i.movie === null ? null : <span className="mtm__tg is-mv">{i.movie}</span>}
      {i.scene === null ? null : <span className="mtm__tg is-sc">{i.scene}</span>}
      {who === undefined ? null : <span className="mtm__tg is-ch">{who.name}</span>}
      {none ? <span className="mtm__tg">Untagged</span> : null}
    </>
  );
}

function BoardDetail({ board, index, people, reload, onBack, onAdd, onEdit }: {
  board: Board; index: number; people: Person[]; reload: () => Promise<void>; onBack: () => void; onAdd: (tab: 'upload' | 'pin') => void; onEdit: () => void;
}): React.ReactElement {
  const [cat, setCat] = useState('all');
  const [lightbox, setLightbox] = useState<{ ids: string[]; i: number } | null>(null);
  const [cz, setCz] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const np = board.items.filter((i) => i.kind === 'pin').length;
  const present = CATEGORIES.filter((c) => board.items.some((i) => i.category === catKey(c)));
  const current = cat !== 'all' && !present.some((c) => catKey(c) === cat) ? 'all' : cat;
  const items = board.items.filter((i) => current === 'all' || i.category === current);
  const who = people.find((p) => p.id === board.clientId);
  const lbItems = lightbox === null ? [] : lightbox.ids.map((id) => board.items.find((i) => i.id === id)).filter((x): x is Item => x !== undefined);

  const attach = async (it: Item, f: File): Promise<void> => {
    const up = await uploadFile(f, { kind: 'picture' });
    if (!up.ok) { toast(`The picture was not uploaded: ${up.error}`); return; }
    const r = await api('PATCH', `reference-board-items/${it.id}`, { fileId: up.file.id });
    if (!r.ok) toast(r.error); else toast('Picture added');
    await reload();
  };

  return (
    <div data-testid="mtm-mood-detail" data-board={board.id}>
      <div className="mtm__bhero" style={colours(index)}>
        <button type="button" className="mtm__btn is-wh is-sm" onClick={onBack} data-testid="mtm-mood-back">← All boards</button>
        <div className="mtm__beye" style={{ marginTop: 16 }}>{[board.projectLabel, board.movie].filter((x): x is string => x !== null).join(' · ') || 'Untagged'}</div>
        <h2 className="mtm__bhero-name">{board.name}</h2>
        <div className="mtm__bchips">
          {board.scene === null ? null : <span className="mtm__wp is-s">{board.scene}</span>}
          {who === undefined ? null : <span className="mtm__wp"><span className="mtm__ava" style={colours(who.colour)}>{ini(who.name)}</span>{who.name}</span>}
          <span className="mtm__wp is-s" data-testid="mtm-mood-count">{board.items.length} image{board.items.length === 1 ? '' : 's'}</span>
          {np > 0 ? <span className="mtm__wp is-s">{np} from Pinterest</span> : null}
        </div>
        <div className="mtm__bact">
          <button type="button" className="mtm__btn is-dk" onClick={() => onAdd('upload')} data-testid="mtm-mood-upload">+ Upload images</button>
          <button type="button" className="mtm__btn is-wh" onClick={() => onAdd('pin')} data-testid="mtm-mood-pin"><span className="mtm__dotred" aria-hidden="true">●</span> Pinterest pin</button>
          <button type="button" className="mtm__btn is-wh" onClick={onEdit} data-testid="mtm-mood-edit">Edit board</button>
        </div>
      </div>
      {present.length > 1 ? (
        <div className="mtm__chips" style={{ marginTop: 18 }} role="group" aria-label="Category">
          {['All', ...present].map((c) => {
            const k = c === 'All' ? 'all' : catKey(c);
            return (
              <button key={c} type="button" className={`mtm__gt${current === k ? ' is-on' : ''}`} style={(c === 'All' ? { '--a': '#eef1f6', '--b': '#dfe5ee' } : pastel(c)) as React.CSSProperties}
                aria-pressed={current === k} onClick={() => setCat(k)} data-testid="mtm-mood-cat" data-cat={k}>{c}</button>
            );
          })}
        </div>
      ) : null}
      {items.length === 0 ? (
        <div className="mtm__box" style={{ marginTop: 18, textAlign: 'center', padding: '44px 20px' }} data-testid="mtm-mood-empty">
          <h2 className="mtm__h2">{board.items.length > 0 ? 'Nothing in this category' : 'This board is empty'}</h2>
          <p className="mtm__lead" style={{ marginBottom: 16 }}>{board.items.length > 0 ? 'Pick another category above.' : 'Upload your own pictures or add a pin from Pinterest.'}</p>
          {board.items.length > 0 ? null : (
            <>
              <button type="button" className="mtm__btn is-pri" onClick={() => onAdd('upload')}>+ Upload images</button>{' '}
              <button type="button" className="mtm__btn" onClick={() => onAdd('pin')}>Add a Pinterest pin</button>
            </>
          )}
        </div>
      ) : (
        <ul className="mtm__mas">
          {items.map((it) => (
            <li key={it.id} className="mtm__pin" data-testid="mtm-mood-item" data-item={it.id} data-kind={it.kind}>
              {it.fileId !== null ? (
                <button type="button" className="mtm__pimg" aria-label={`Open ${it.caption ?? 'the picture'}`} data-testid="mtm-item-open"
                  onClick={() => setLightbox({ ids: items.map((x) => x.id), i: items.indexOf(it) })}>
                  <span style={{ display: 'block', filter: filterOf(it.look) }}><ServerImage fileId={it.fileId} alt={it.caption ?? 'Reference image'} /></span>
                  <span className="mtm__pbad">{catLabel(it.category)}</span>
                  {it.kind === 'pin' ? <span className="mtm__ppin" aria-label="From Pinterest">P</span> : null}
                  {it.points.length > 0 ? <span className="mtm__ppts">● {it.points.length} point{it.points.length === 1 ? '' : 's'}</span> : null}
                </button>
              ) : (
                <div className="mtm__pph">
                  <span className="mtm__pbad">{catLabel(it.category)}</span>
                  <div className="mtm__ppin" aria-hidden="true">P</div>
                  <div>No picture yet</div>
                  <label className="mtm__btn is-sm">
                    Add the picture
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" data-testid="mtm-item-attach"
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void attach(it, f); }} />
                  </label>
                </div>
              )}
              <div className="mtm__pcap">
                <div className={`mtm__pcap-t${it.caption === null ? ' is-nil' : ''}`}>{it.caption ?? 'No caption yet'}</div>
                <div className="mtm__tgs"><Tags i={it} people={people} /></div>
                <div className="mtm__acts">
                  <button type="button" className="mtm__btn is-sm" onClick={() => setCz(it.id)} data-testid="mtm-item-customize">Customize</button>
                  {it.pinUrl === null ? null : <a className="mtm__btn is-sm" href={it.pinUrl} target="_blank" rel="noopener noreferrer">Pinterest ↗</a>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {lightbox === null || lbItems.length === 0 ? null : (
        <Lightbox count={lbItems.length} index={Math.min(lightbox.i, lbItems.length - 1)} onIndex={(i) => { setLightbox({ ...lightbox, i }); setArmed(false); }}
          onClose={() => { setLightbox(null); setArmed(false); }}
          media={(i) => {
            const it = lbItems[i];
            if (it === undefined) return null;
            return it.fileId === null ? (
              <div className="mtm__lbph"><div><div className="mtm__ppin" style={{ margin: '0 auto 10px', width: 56, height: 56, fontSize: 28 }}>P</div><b>Pinterest pin</b><div className="mtm__sub" style={{ wordBreak: 'break-all' }}>{it.pinUrl}</div></div></div>
            ) : (
              <span className="mtm__mkw">
                <span style={{ display: 'block', filter: filterOf(it.look) }}><ServerImage fileId={it.fileId} alt={it.caption ?? 'Reference image'} /></span>
                {it.points.map((p, n) => <span key={`${p.x}-${p.y}-${n}`} className="mtm__mk" style={{ left: `${p.x}%`, top: `${p.y}%` }}>{n + 1}</span>)}
              </span>
            );
          }}
          info={(i) => {
            const it = lbItems[i];
            if (it === undefined) return null;
            return (
              <>
                <h4>{it.kind === 'pin' ? 'Pinterest pin' : 'Image'}</h4>
                <div className="mtm__lb-cap" data-testid="mtm-lightbox-caption">{it.caption ?? 'No caption yet'}</div>
                <div className="mtm__tgs" style={{ marginTop: 10 }}><span className="mtm__tg" style={pastel(catLabel(it.category)) as React.CSSProperties}>{catLabel(it.category)}</span><Tags i={it} people={people} /></div>
                {it.points.length === 0 ? null : (
                  <>
                    <h4 style={{ marginTop: 18 }}>Points</h4>
                    {it.points.map((p, n) => <div key={`${p.x}-${p.y}-${n}`} className="mtm__lpt"><span className="mtm__mk">{n + 1}</span><span>{p.note === '' ? <em style={{ color: '#8e9aae' }}>No note</em> : p.note}</span></div>)}
                  </>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 20 }}>
                  <button type="button" className="mtm__btn is-pri" onClick={() => setCz(it.id)}>Customize</button>
                  {it.pinUrl === null ? null : <a className="mtm__btn" href={it.pinUrl} target="_blank" rel="noopener noreferrer">Pinterest ↗</a>}
                  <button type="button" className="mtm__btn is-ghost is-danger" data-testid="mtm-lightbox-remove" onClick={() => {
                    if (!armed) { setArmed(true); return; }
                    setArmed(false);
                    void api('DELETE', `reference-board-items/${it.id}`).then(async (r) => {
                      if (!r.ok) { toast(r.error); return; }
                      const ids = lightbox.ids.filter((x) => x !== it.id);
                      setLightbox(ids.length === 0 ? null : { ids, i: Math.min(lightbox.i, ids.length - 1) });
                      await reload();
                    });
                  }}>{armed ? 'Click again to confirm' : 'Remove'}</button>
                </div>
              </>
            );
          }} />
      )}
      {cz === null ? null : (
        <Customize item={board.items.find((i) => i.id === cz) ?? null} people={people} onClose={() => { setCz(null); void reload(); }} />
      )}
    </div>
  );
}

/* ── a new board, or this one's name and tags ── */

interface BoardFormState { id?: string; name: string; projectLabel: string; movie: string; scene: string; clientId: string }

function BoardForm({ state, people, onClose, onSaved, onDeleted }: {
  state: BoardFormState; people: Person[]; onClose: () => void; onSaved: (id: string, created: boolean) => Promise<void>; onDeleted: () => Promise<void>;
}): React.ReactElement {
  const [m, setM] = useState(state);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  useEscape(onClose);
  const save = async (): Promise<void> => {
    if (m.name.trim() === '') { setError('Give the board a name'); nameRef.current?.focus(); return; }
    setBusy(true);
    const body = { name: m.name.trim(), projectLabel: m.projectLabel, movie: m.movie, scene: m.scene, clientId: m.clientId };
    const r = m.id === undefined ? await api<{ id: string }>('POST', 'reference-boards', body) : await api<{ id: string }>('PATCH', `reference-boards/${m.id}`, body);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    await onSaved(m.id ?? r.value.id, m.id === undefined);
  };
  return (
    <div className="mtm__ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mtm__md is-cmp" role="dialog" aria-modal="true" aria-labelledby="mtm-board-title" data-testid="mtm-board-modal">
        <div className="mtm__md-h"><h3 className="mtm__md-title" id="mtm-board-title">{m.id === undefined ? 'New board' : 'Edit board'}</h3><button type="button" className="mtm__xb" aria-label="Close" onClick={onClose}>×</button></div>
        <p className="mtm__sub" style={{ margin: 0 }}>{m.id === undefined ? 'Step 1 of 2. Name the board and tag it. Next you add the images.' : 'Change the name or tags of this board.'}</p>
        <div className="mtm__g2">
          <div className="is-s2"><label htmlFor="mtm-bname">Board name</label>
            <input id="mtm-bname" ref={nameRef} className="mtm__in" maxLength={60} value={m.name} placeholder="e.g. Lead, Act One" onChange={(e) => setM({ ...m, name: e.target.value })} data-testid="mtm-board-name" /></div>
          <div><label htmlFor="mtm-bproj">Project</label>
            <input id="mtm-bproj" className="mtm__in" list="mtm-dl-proj" maxLength={120} value={m.projectLabel} placeholder="e.g. a production" onChange={(e) => setM({ ...m, projectLabel: e.target.value })} data-testid="mtm-board-project" /></div>
          <div><label htmlFor="mtm-bmovie">Movie</label>
            <input id="mtm-bmovie" className="mtm__in" list="mtm-dl-movie" maxLength={120} value={m.movie} placeholder="Movie name" onChange={(e) => setM({ ...m, movie: e.target.value })} data-testid="mtm-board-movie" /></div>
          <div><label htmlFor="mtm-bscene">Scene</label>
            <input id="mtm-bscene" className="mtm__in" list="mtm-dl-scene" maxLength={120} value={m.scene} placeholder="e.g. Scene 14" onChange={(e) => setM({ ...m, scene: e.target.value })} data-testid="mtm-board-scene" /></div>
          <div><label htmlFor="mtm-bchar">Character (optional)</label>
            <select id="mtm-bchar" className="mtm__in" value={m.clientId} onChange={(e) => setM({ ...m, clientId: e.target.value })} data-testid="mtm-board-client">
              <option value="">No character</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
        </div>
        {error === null ? null : <p className="prj__note" role="alert" data-testid="mtm-board-error">{error}</p>}
        <div className="mtm__mfoot">
          <div>{m.id === undefined ? null : (
            <button type="button" className="mtm__btn is-ghost is-danger" disabled={busy} data-testid="mtm-board-delete" onClick={() => {
              if (!armed) { setArmed(true); return; }
              setBusy(true);
              void api('DELETE', `reference-boards/${m.id}`).then(async (r) => { setBusy(false); if (!r.ok) setError(r.error); else await onDeleted(); });
            }}>{armed ? 'Click again to confirm' : 'Delete board'}</button>
          )}</div>
          <div className="mtm__sp" />
          <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
          <button type="button" className="mtm__btn is-pri" disabled={busy} onClick={() => { void save(); }} data-testid="mtm-board-save">{m.id === undefined ? 'Create & add images →' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

/* ── adding pictures and pins ── */

interface Staged { key: string; file: File; url: string }

function AddForm({ board, tab, people, onTab, onClose, onAdded }: {
  board: Board; tab: 'upload' | 'pin'; people: Person[]; onTab: (t: 'upload' | 'pin') => void; onClose: () => void; onAdded: (message: string) => Promise<void>;
}): React.ReactElement {
  const [staged, setStaged] = useState<Staged[]>([]);
  const [pinPic, setPinPic] = useState<Staged | null>(null);
  const [cat, setCat] = useState('other');
  const [cap, setCap] = useState('');
  const [tags, setTags] = useState({ projectLabel: board.projectLabel ?? '', movie: board.movie ?? '', scene: board.scene ?? '', clientId: board.clientId ?? '' });
  const [link, setLink] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const seq = useRef(0);
  const urls = useRef<string[]>([]);
  useEscape(onClose);
  useEffect(() => () => { for (const u of urls.current) URL.revokeObjectURL(u); }, []);
  const stage = useCallback((files: File[]): Staged[] => files.filter((f) => f.type.startsWith('image/')).map((file) => {
    seq.current += 1;
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    return { key: `s${seq.current}`, file, url };
  }), []);
  const addFiles = useCallback((files: File[]) => setStaged((s) => [...s, ...stage(files)].slice(0, 20)), [stage]);
  const setPin = useCallback((files: File[]) => { const [first] = stage(files.slice(0, 1)); if (first !== undefined) setPinPic(first); }, [stage]);
  // A copied picture pasted with Ctrl+V lands where this form is looking.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const files = [...(e.clipboardData?.items ?? [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter((f): f is File => f !== null);
      if (files.length === 0) return;
      e.preventDefault();
      if (tab === 'pin') setPin(files); else addFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [tab, addFiles, setPin]);
  const pinOk = consent && PIN_URL.test(link.trim());
  const ready = tab === 'upload' ? staged.length > 0 : pinOk;

  const save = async (): Promise<void> => {
    if (!ready) return;
    setBusy(true);
    const common = { category: cat, caption: cap, ...tags };
    if (tab === 'upload') {
      let added = 0;
      for (const s of staged) {
        const up = await uploadFile(s.file, { kind: 'picture' });
        if (!up.ok) { toast(`${s.file.name} was not uploaded: ${up.error}`); continue; }
        const r = await api('POST', `reference-boards/${board.id}/items`, { kind: 'image', fileId: up.file.id, ...common });
        if (!r.ok) toast(r.error); else added += 1;
      }
      setBusy(false);
      await onAdded(`${added} image${added === 1 ? '' : 's'} added`);
      return;
    }
    let fileId: string | null = null;
    if (pinPic !== null) {
      const up = await uploadFile(pinPic.file, { kind: 'picture' });
      if (!up.ok) toast(`The picture was not uploaded: ${up.error}`); else fileId = up.file.id;
    }
    const r = await api('POST', `reference-boards/${board.id}/items`, { kind: 'pin', pinUrl: link.trim(), consent: true, fileId, ...common });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    await onAdded(fileId === null ? 'Pin saved. Add its picture on the card' : 'Pin added to the board');
  };

  const dropProps = (fn: (files: File[]) => void) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); fn([...e.dataTransfer.files]); },
  });

  return (
    <div className="mtm__ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mtm__md is-cmp" role="dialog" aria-modal="true" aria-labelledby="mtm-add-title" data-testid="mtm-add-modal">
        <div className="mtm__md-h"><h3 className="mtm__md-title" id="mtm-add-title">Add to {board.name}</h3><button type="button" className="mtm__xb" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="mtm__seg" role="group" aria-label="What to add">
          <button type="button" className={tab === 'upload' ? 'is-on' : ''} aria-pressed={tab === 'upload'} onClick={() => onTab('upload')} data-testid="mtm-add-tab" data-tab="upload">Upload images</button>
          <button type="button" className={tab === 'pin' ? 'is-on' : ''} aria-pressed={tab === 'pin'} onClick={() => onTab('pin')} data-testid="mtm-add-tab" data-tab="pin">Pinterest pin</button>
        </div>
        {tab === 'upload' ? (
          <>
            <label className={`mtm__drop is-slim${over ? ' is-over' : ''}`} style={{ marginTop: 14 }} {...dropProps(addFiles)}>
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="visually-hidden" data-testid="mtm-add-files"
                onChange={(e) => { const fs = e.target.files; if (fs !== null) addFiles([...fs]); e.target.value = ''; }} />
              <b>Drop images</b> or tap to browse. You can also paste with Ctrl+V.
            </label>
            {staged.length === 0 ? null : (
              <ul className="mtm__stg" data-testid="mtm-add-staged">
                {staged.map((s) => (
                  // eslint-disable-next-line @next/next/no-img-element -- a picture chosen in this browser, before it is uploaded
                  <li key={s.key}><img src={s.url} alt="" /><button type="button" aria-label="Remove image" onClick={() => setStaged((x) => x.filter((y) => y.key !== s.key))}>×</button></li>
                ))}
              </ul>
            )}
          </>
        ) : null}
        <div className="mtm__g2">
          {tab === 'pin' ? (
            <>
              <div className="is-s2"><label htmlFor="mtm-add-link">Pinterest link</label>
                <input id="mtm-add-link" className="mtm__in" value={link} placeholder="Paste the link: https://pin.it/… or pinterest.com/pin/…" onChange={(e) => setLink(e.target.value)} data-testid="mtm-add-link" /></div>
              <label className={`mtm__pz${pinPic === null ? '' : ' is-has'}`} {...dropProps(setPin)}>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" data-testid="mtm-add-pinfile"
                  onChange={(e) => { const fs = e.target.files; if (fs !== null) setPin([...fs]); e.target.value = ''; }} />
                {pinPic === null ? <span><b style={{ display: 'block', fontSize: 13 }}>Add the picture</b>Copy the pin image, press Ctrl+V here, drop it, or tap to browse</span>
                  // eslint-disable-next-line @next/next/no-img-element -- a picture chosen in this browser, before it is uploaded
                  : <img src={pinPic.url} alt="The pin’s picture" />}
              </label>
            </>
          ) : null}
          <div><label htmlFor="mtm-add-cat">Category</label>
            <select id="mtm-add-cat" className="mtm__in" value={cat} onChange={(e) => setCat(e.target.value)} data-testid="mtm-add-cat">
              {CATEGORIES.map((c) => <option key={c} value={catKey(c)}>{c}</option>)}
            </select></div>
          <div><label htmlFor="mtm-add-cap">Caption (optional)</label>
            <input id="mtm-add-cap" className="mtm__in" maxLength={200} value={cap} placeholder={tab === 'pin' ? 'What to take from this pin' : 'e.g. Heavy wool texture'} onChange={(e) => setCap(e.target.value)} data-testid="mtm-add-cap" /></div>
          <div><label htmlFor="mtm-add-proj">Project</label><input id="mtm-add-proj" className="mtm__in" list="mtm-dl-proj" maxLength={120} value={tags.projectLabel} onChange={(e) => setTags({ ...tags, projectLabel: e.target.value })} /></div>
          <div><label htmlFor="mtm-add-movie">Movie</label><input id="mtm-add-movie" className="mtm__in" list="mtm-dl-movie" maxLength={120} value={tags.movie} onChange={(e) => setTags({ ...tags, movie: e.target.value })} /></div>
          <div><label htmlFor="mtm-add-scene">Scene</label><input id="mtm-add-scene" className="mtm__in" list="mtm-dl-scene" maxLength={120} value={tags.scene} placeholder="e.g. Scene 14" onChange={(e) => setTags({ ...tags, scene: e.target.value })} /></div>
          <div><label htmlFor="mtm-add-char">Character</label>
            <select id="mtm-add-char" className="mtm__in" value={tags.clientId} onChange={(e) => setTags({ ...tags, clientId: e.target.value })} data-testid="mtm-add-client">
              <option value="">No character</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
        </div>
        {tab === 'pin' ? (
          <label className="mtm__ck"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="mtm-add-consent" />
            <span>This picture belongs to its creator on Pinterest. I&rsquo;m adding it as an internal reference for this production.</span></label>
        ) : null}
        <div className="mtm__mfoot">
          <div className="mtm__sp" />
          <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
          <button type="button" className="mtm__btn is-pri" disabled={!ready || busy} onClick={() => { void save(); }} data-testid="mtm-add-save">
            {busy ? 'Adding…' : tab === 'upload' ? `Add ${staged.length === 0 ? '' : `${staged.length} `}image${staged.length === 1 ? '' : 's'}` : 'Import pin'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── customize: point out details, adjust the look, retag ── */

function Customize({ item, people, onClose }: { item: Item | null; people: Person[]; onClose: () => void }): React.ReactElement | null {
  const [it, setIt] = useState<Item | null>(item);
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<number | null>(null);
  const flush = useCallback(async (): Promise<void> => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    const body = pending.current;
    pending.current = {};
    if (it === null || Object.keys(body).length === 0) return;
    const r = await api('PATCH', `reference-board-items/${it.id}`, body);
    if (!r.ok) toast(r.error);
  }, [it]);
  const change = (patch: Partial<Item>, wire: Record<string, unknown>): void => {
    setIt((x) => (x === null ? x : { ...x, ...patch }));
    Object.assign(pending.current, wire);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 400);
  };
  const close = useCallback(() => { void flush().then(onClose); }, [flush, onClose]);
  useEscape(close);
  const noteRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusLast, setFocusLast] = useState(false);
  useEffect(() => {
    if (!focusLast || it === null) return;
    noteRefs.current[it.points.length - 1]?.focus();
    setFocusLast(false);
  }, [focusLast, it]);
  if (it === null) return null;
  const look = it.look;
  const setLook = (l: Look): void => change({ look: l }, { look: l });
  const setPoints = (points: Point[]): void => change({ points }, { points });
  const slider = (k: 'brightness' | 'contrast' | 'saturation', label: string, min: number, max: number): React.ReactElement => (
    <div className="mtm__sl">
      <label htmlFor={`mtm-cz-${k}`}>{label}</label>
      <input id={`mtm-cz-${k}`} type="range" min={min} max={max} value={look[k]} onChange={(e) => setLook({ ...look, [k]: parseInt(e.target.value, 10) })} data-testid="mtm-cz-look" data-k={k} />
      <span>{look[k]}</span>
    </div>
  );
  return (
    <div className="mtm__ov is-top" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="mtm__md is-cz" role="dialog" aria-modal="true" aria-labelledby="mtm-cz-title" data-testid="mtm-cz">
        <div className="mtm__md-h"><h3 className="mtm__md-title" id="mtm-cz-title">Customize</h3><button type="button" className="mtm__xb" aria-label="Close" onClick={close}>×</button></div>
        <div className="mtm__czg">
          <div className="mtm__czl">
            {it.fileId === null ? <div className="mtm__muted">Add the picture to this pin first, then customize it.</div> : (
              <span className="mtm__mkw" data-testid="mtm-cz-image" role="button" tabIndex={-1} aria-label="Click the picture to drop a numbered point"
                onClick={(e) => {
                  const img = e.currentTarget.querySelector('img');
                  if (img === null || it.points.length >= 30) return;
                  const r = img.getBoundingClientRect();
                  const x = ((e.clientX - r.left) / r.width) * 100;
                  const y = ((e.clientY - r.top) / r.height) * 100;
                  if (x < 0 || x > 100 || y < 0 || y > 100) return;
                  setPoints([...it.points, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, note: '' }]);
                  setFocusLast(true);
                }}>
                <span style={{ display: 'block', filter: filterOf(look) }}><ServerImage fileId={it.fileId} alt={it.caption ?? 'Image'} /></span>
                {it.points.map((p, n) => <span key={`${p.x}-${p.y}-${n}`} className="mtm__mk" style={{ left: `${p.x}%`, top: `${p.y}%` }} data-testid="mtm-cz-marker">{n + 1}</span>)}
              </span>
            )}
          </div>
          <div className="mtm__czr">
            <section>
              <h4>Point out details</h4>
              {it.points.length === 0 ? <div className="mtm__muted" style={{ padding: '2px 0' }}>Click the picture to drop a numbered point, then name the detail.</div>
                : it.points.map((p, n) => (
                  // A point is its place on the picture; two in one place are still two, so its number joins the key.
                  <div key={`${p.x}-${p.y}-${n}`} className="mtm__pr" data-testid="mtm-cz-point">
                    <span className="mtm__mk">{n + 1}</span>
                    <input ref={(el) => { noteRefs.current[n] = el; }} value={p.note} maxLength={120} placeholder="What is this detail?" aria-label={`Point ${n + 1}`}
                      onChange={(e) => setPoints(it.points.map((q, j) => (j === n ? { ...q, note: e.target.value } : q)))} data-testid="mtm-cz-note" />
                    <button type="button" aria-label={`Delete point ${n + 1}`} onClick={() => setPoints(it.points.filter((_, j) => j !== n))} data-testid="mtm-cz-point-del">×</button>
                  </div>
                ))}
            </section>
            <section>
              <h4>Adjust the look</h4>
              {slider('brightness', 'Brightness', 50, 150)}{slider('contrast', 'Contrast', 50, 150)}{slider('saturation', 'Saturation', 0, 200)}
              <label className="mtm__ck" style={{ marginTop: 6 }}><input type="checkbox" checked={look.grayscale} onChange={(e) => setLook({ ...look, grayscale: e.target.checked })} data-testid="mtm-cz-bw" /><span>Black and white</span></label>
              <button type="button" className="mtm__btn is-sm" style={{ marginTop: 8 }} onClick={() => setLook(PLAIN)} data-testid="mtm-cz-reset">Reset look</button>
            </section>
            <section>
              <h4>Tags</h4>
              <div className="mtm__g2" style={{ marginTop: 0 }}>
                <div className="is-s2"><label htmlFor="mtm-cz-cap">Caption</label>
                  <input id="mtm-cz-cap" className="mtm__in" maxLength={200} value={it.caption ?? ''} onChange={(e) => change({ caption: e.target.value === '' ? null : e.target.value }, { caption: e.target.value })} data-testid="mtm-cz-caption" /></div>
                <div><label htmlFor="mtm-cz-cat">Category</label>
                  <select id="mtm-cz-cat" className="mtm__in" value={it.category} onChange={(e) => change({ category: e.target.value }, { category: e.target.value })} data-testid="mtm-cz-cat">
                    {CATEGORIES.map((c) => <option key={c} value={catKey(c)}>{c}</option>)}
                  </select></div>
                <div><label htmlFor="mtm-cz-char">Character</label>
                  <select id="mtm-cz-char" className="mtm__in" value={it.clientId ?? ''} onChange={(e) => change({ clientId: e.target.value === '' ? null : e.target.value }, { clientId: e.target.value })} data-testid="mtm-cz-client">
                    <option value="">No character</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select></div>
                <div><label htmlFor="mtm-cz-proj">Project</label>
                  <input id="mtm-cz-proj" className="mtm__in" list="mtm-dl-proj" maxLength={120} value={it.projectLabel ?? ''} onChange={(e) => change({ projectLabel: e.target.value === '' ? null : e.target.value }, { projectLabel: e.target.value })} /></div>
                <div><label htmlFor="mtm-cz-movie">Movie</label>
                  <input id="mtm-cz-movie" className="mtm__in" list="mtm-dl-movie" maxLength={120} value={it.movie ?? ''} onChange={(e) => change({ movie: e.target.value === '' ? null : e.target.value }, { movie: e.target.value })} /></div>
                <div className="is-s2"><label htmlFor="mtm-cz-scene">Scene</label>
                  <input id="mtm-cz-scene" className="mtm__in" list="mtm-dl-scene" maxLength={120} value={it.scene ?? ''} onChange={(e) => change({ scene: e.target.value === '' ? null : e.target.value }, { scene: e.target.value })} /></div>
              </div>
            </section>
          </div>
        </div>
        <div className="mtm__mfoot"><div className="mtm__sp" /><button type="button" className="mtm__btn is-pri" onClick={close} data-testid="mtm-cz-done">Done</button></div>
      </div>
    </div>
  );
}
