'use client';

/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS — steps 3 to 7: Name characters (`vNames`), Costumes (`vCostumes`, `openShot`),
 * Scene boards (`vBoards`, `snapHTML`), Mood board (`vMood`, `csv`) and Wish list (`vWish`).
 *
 * His characters, looks, frames and garment tags are generated, each tag with a made-up confidence. Here each is
 * what a person kept (routes/video-analysis-curation.ts): a speaker is a label in the transcript and its name is
 * the one typed for it; a frame is a picture captured from the video; a look is the number a person gave it; a
 * garment is what a person tagged, in his five categories and his four words. No tag is suggested and no
 * confidence is shown. A model that reads pictures can be asked what it sees in the kept frames ("Read the
 * frames"): its answer is kept apart, under the frame it is about, with the model that wrote it, and never becomes
 * a person's tag. Every row is addressed by its id or its label, never by position.
 */
import { useEffect, useRef, useState } from 'react';

import {
  FAVOURITES, GARMENT_CATEGORIES, GARMENT_FIELDS, LOOK_NUMBERS, NOT_IN_A_SCENE, dayOf, fmtTime, framesIn, garmentLine, garmentTag,
  looksOf, moodCsv, moodFolders, namesToFill, plotRows, sceneAt, sceneLabel, sceneSpeakers, speakerFacts, speakerLabels, timecode, wishPlace,
  writtenBy, type GarmentCategory, type SceneRange, type VaCuration, type VaFrame, type VaGarment,
} from '../../lib/video-analysis';
import { VA_COPY } from '../../lib/video-analysis-content';
import { ServerImage } from '../ServerMedia';
import { toast } from '../Toast';
import { CopyFallback, useCopyOut, type VaApi } from './VideoAnalysisApp';

type Props = { api: VaApi; kept: VaCuration };

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** His look colours: costume 1, 2 and 3 in his three, any later look in his grey; a frame with no look yet in the line colour. */
const lookClass = (look: number): string => (look === 0 ? 'va-l0' : look <= 3 ? `va-l${look}` : 'va-ln4');
const sceneOf = (api: VaApi, f: VaFrame): string => { const r = sceneAt(api.ranges, f.atMs); return r === null ? NOT_IN_A_SCENE : sceneLabel(r); };
const lookWords = (f: VaFrame): string => (f.look === null ? 'No look yet' : `Look ${f.look}`);

function Thumb({ frame, alt, fallback = '' }: { frame: VaFrame | undefined; alt: string; fallback?: string }): React.ReactElement {
  return (
    <div className="va-th">
      {frame === undefined ? <span aria-hidden="true">{fallback}</span> : <ServerImage fileId={frame.fileId} alt={alt} quiet />}
    </div>
  );
}

function Tile({ value, label, from, none, testid }: { value: number; label: string; from: string; none: string; testid: string }): React.ReactElement {
  return (
    <div className="va-tile" data-testid="va-tile" data-tile={testid} data-value={value > 0 ? String(value) : ''}>
      <b>{value > 0 ? value : '—'}</b><span>{label}</span><small>{value > 0 ? from : none}</small>
    </div>
  );
}

/* ── 3 · Name characters ─────────────────────────────────────────────── */

/**
 * His "Fill sample names" fills every speaker of his made-up film with a made-up name. Here it does that only in a
 * sample-data studio (`sample`); on a real video a made-up name would be an invented person, so the button writes
 * each label that is already a name as one instead ("VESNA" as "Vesna"), and leaves "SPEAKER 2" for a person. It
 * never writes over a name somebody typed (lib/video-analysis.ts namesToFill).
 */
export function NamesTab({ api, kept, sample = false }: Props & { sample?: boolean }): React.ReactElement {
  const facts = speakerFacts(api.stats.items, kept.frames);
  const named = facts.filter((f) => kept.names.some((n) => n.label === f.label)).length;
  const fill = namesToFill(facts.map((f) => f.label), kept.names, sample ? 'sample' : 'labels');
  const clear = async (): Promise<void> => {
    for (const n of kept.names) if (await api.curate('/names', 'PUT', { label: n.label, name: '' }) === null) return;
    toast('Names cleared');
  };
  const doFill = async (): Promise<void> => {
    let filled = 0;
    for (const n of fill) {
      if (await api.curate('/names', 'PUT', n) === null) break;
      filled += 1;
    }
    if (filled > 0) toast(sample ? 'Sample names filled' : `${plural(filled, 'name')} filled from the labels`);
  };
  return (
    <>
      <div className="va-bx">
        <div className="va-row">
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 className="va-h2">Name your characters</h2>
            <p className="va-s" style={{ margin: 0 }}>{VA_COPY.namesHelp}</p>
          </div>
          <button type="button" className="va-btn va-w va-sm" disabled={fill.length === 0 || api.busy.curate === true}
            title={sample ? 'Made-up names, for trying the page in this sample-data studio.' : 'Writes each label that is a name as a name you can change, like VESNA as Vesna. Labels like SPEAKER 2 are left for you.'}
            onClick={() => { void doFill(); }} data-testid="va-fill-names" data-from={sample ? 'sample' : 'labels'}>
            {sample ? 'Fill sample names' : 'Fill names from the labels'}
          </button>
          <button type="button" className="va-btn va-w va-sm" disabled={kept.names.length === 0 || api.busy.curate === true}
            onClick={() => { void clear(); }} data-testid="va-clear-names">Clear names</button>
        </div>
        {facts.length === 0 ? null : (
          <div className="va-row" style={{ margin: '12px 0 4px' }}>
            <div className="va-bar" style={{ flex: 1, minWidth: 120 }}><i style={{ transform: `scaleX(${named / facts.length})` }} /></div>
            <span className="va-eyebrow" data-testid="va-named">Named {named} of {facts.length}</span>
          </div>
        )}
      </div>
      {facts.length === 0 ? <div className="va-bx va-mt"><p className="va-s" data-testid="va-names-none">{VA_COPY.namesNone}</p></div> : (
        <div className="va-g va-ga va-mt">
          {facts.map((f) => (
            <NameCard key={f.label} label={f.label} api={api} stored={kept.names.find((n) => n.label === f.label)?.name ?? ''}
              first={kept.frames.find((fr) => fr.speakerLabel === f.label)}
              facts={`${plural(f.lines, 'line')}, ${plural(f.frames, 'frame')}, ${f.firstAt === null ? 'no times' : `first heard at ${timecode(f.firstAt)}`}`} />
          ))}
        </div>
      )}
    </>
  );
}

/** One speaker label and its name: kept when the field is left (or Enter), and a blank name clears it. */
function NameCard({ label, stored, first, facts, api }: { label: string; stored: string; first: VaFrame | undefined; facts: string; api: VaApi }): React.ReactElement {
  const [value, setValue] = useState(stored);
  const typing = useRef(false);
  // The kept name, when it changes (saved here, or cleared), unless the person is typing in this field.
  useEffect(() => { if (!typing.current) setValue(stored); }, [stored]);
  const commit = async (): Promise<void> => {
    typing.current = false;
    if (value.trim() === stored) { setValue(stored); return; }
    await api.curate('/names', 'PUT', { label, name: value.trim() });
  };
  return (
    <div className="va-bx" data-testid="va-name-card" data-speaker={label}>
      <div className="va-nc">
        <Thumb frame={first} alt={`${api.who(label)}, first frame`} fallback={label.slice(0, 1)} />
        <div style={{ minWidth: 0 }}>
          <span className="va-eyebrow">{label}</span>
          <input type="text" value={value} placeholder="Real name" maxLength={80} aria-label={`Real name for ${label}`} data-testid="va-name"
            onFocus={() => { typing.current = true; }} onChange={(e) => setValue(e.target.value)}
            onBlur={() => { void commit(); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        </div>
      </div>
      <span className="va-small" data-testid="va-name-facts">{facts}</span>
    </div>
  );
}

/* ── the frame drawer: a look and its garment tags, set by the person ── */

interface GarmentRow { rid: number; category: GarmentCategory; type: string; colour: string; pattern: string; fabric: string }
const FIELD_WORD: Readonly<Record<(typeof GARMENT_FIELDS)[number], string>> = { pattern: 'Pattern', colour: 'Colour', fabric: 'Fabric', type: 'Type' };

function FrameDrawer({ frame, api, kept, onClose }: { frame: VaFrame; api: VaApi; kept: VaCuration; onClose: () => void }): React.ReactElement {
  // A garment row's identity is minted here and never stored: its words are being typed, so they cannot be its key.
  const minted = useRef(0);
  const mint = (): number => { minted.current += 1; return minted.current; };
  const [speaker, setSpeaker] = useState(frame.speakerLabel ?? '');
  const [look, setLook] = useState(frame.look === null ? '' : String(frame.look));
  const [era, setEra] = useState(frame.era ?? '');
  const [remark, setRemark] = useState(frame.remark ?? '');
  const [rows, setRows] = useState<GarmentRow[]>(() => frame.garments.map((g) => ({
    rid: mint(), category: g.category, type: g.type ?? '', colour: g.colour ?? '', pattern: g.pattern ?? '', fabric: g.fabric ?? '',
  })));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const labels = speakerLabels(api.stats.items, kept.frames);

  useEffect(() => {
    const before = document.activeElement;
    close.current?.focus();
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('keydown', esc);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [onClose]);

  const setRow = (rid: number, patch: Partial<GarmentRow>): void => setRows((rs) => rs.map((r) => (r.rid === rid ? { ...r, ...patch } : r)));
  const save = async (): Promise<void> => {
    const kept2 = await api.curate(`/frames/${frame.id}`, 'PUT', {
      speakerLabel: speaker === '' ? null : speaker, look: look === '' ? null : Number(look), era, remark,
      garments: rows.map((r) => ({ category: r.category, type: r.type, colour: r.colour, pattern: r.pattern, fabric: r.fabric })),
    });
    if (kept2 !== null) { toast('Tags saved'); onClose(); }
  };
  const remove = async (): Promise<void> => {
    if (await api.curate(`/frames/${frame.id}`, 'DELETE') !== null) { toast('Frame deleted'); onClose(); }
  };

  return (
    <div className="va-drawer" data-testid="va-drawer" data-frame={frame.id}>
      <div className="va-bd" aria-hidden="true" onClick={onClose} />
      <div className="va-pn" role="dialog" aria-modal="true" aria-label={`Frame at ${timecode(frame.atMs / 1000)}`}>
        <div className="va-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="va-eyebrow">{timecode(frame.atMs / 1000)} · {sceneOf(api, frame)}</span>
            <h3 className="va-h3" style={{ margin: '2px 0 0', font: '400 22px var(--va-sf)' }}>{api.who(frame.speakerLabel)} · {lookWords(frame)}</h3>
          </div>
          <button ref={close} type="button" className="va-btn va-w va-sm" onClick={onClose} data-testid="va-drawer-close">Close</button>
        </div>
        <div className="va-big"><ServerImage fileId={frame.fileId} alt={`Frame at ${timecode(frame.atMs / 1000)}`} /></div>
        <p className="va-small">{VA_COPY.tagManual} Captured by {frame.by}{dayOf(frame.createdAt) === '' ? '' : ` on ${dayOf(frame.createdAt)}`}.</p>
        <div className="va-g va-g2" style={{ marginTop: 10 }}>
          <label className="va-g" style={{ gap: 4 }}><span className="va-eyebrow">Speaker</span>
            <select value={speaker} onChange={(e) => setSpeaker(e.target.value)} data-testid="va-frame-speaker">
              <option value="">No speaker set</option>
              {labels.map((l) => <option key={l} value={l}>{api.who(l)}</option>)}
            </select>
          </label>
          <label className="va-g" style={{ gap: 4 }}><span className="va-eyebrow">Look</span>
            <select value={look} onChange={(e) => setLook(e.target.value)} data-testid="va-frame-look">
              <option value="">No look yet</option>
              {LOOK_NUMBERS.map((n) => <option key={n} value={String(n)}>Look {n}</option>)}
            </select>
          </label>
        </div>
        <span className="va-eyebrow" style={{ display: 'block', marginTop: 12 }}>Garments</span>
        {rows.length === 0 ? <p className="va-s" style={{ margin: '4px 0' }}>No garments tagged yet.</p> : rows.map((r, i) => (
          <div key={r.rid} className="va-ged" data-testid="va-garment-row">
            <select value={r.category} aria-label={`Garment ${i + 1} category`} onChange={(e) => setRow(r.rid, { category: e.target.value as GarmentCategory })}
              data-testid="va-garment-category">
              {GARMENT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {GARMENT_FIELDS.map((f) => (
              <input key={f} type="text" value={r[f]} maxLength={40} placeholder={FIELD_WORD[f]} aria-label={`Garment ${i + 1} ${FIELD_WORD[f].toLowerCase()}`}
                onChange={(e) => setRow(r.rid, { [f]: e.target.value })} data-testid={`va-garment-${f}`} />
            ))}
            <button type="button" className="va-btn va-w va-sm" aria-label={`Remove garment ${i + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.rid !== r.rid))}>Remove</button>
          </div>
        ))}
        <button type="button" className="va-btn va-w va-sm" style={{ marginTop: 8 }} disabled={rows.length >= 12}
          onClick={() => setRows((rs) => [...rs, { rid: mint(), category: 'Top', type: '', colour: '', pattern: '', fabric: '' }])} data-testid="va-add-garment">
          Add a garment
        </button>
        <label className="va-g" style={{ gap: 4, marginTop: 12 }}><span className="va-eyebrow">Era</span>
          <input type="text" value={era} maxLength={40} placeholder="e.g. 1970s" onChange={(e) => setEra(e.target.value)} data-testid="va-frame-era" />
        </label>
        <label className="va-g" style={{ gap: 4, marginTop: 10 }}><span className="va-eyebrow">Remark</span>
          <textarea value={remark} maxLength={1000} onChange={(e) => setRemark(e.target.value)} data-testid="va-frame-remark" />
        </label>
        <div className="va-acts" style={{ marginTop: 12 }}>
          <button type="button" className="va-btn" disabled={api.busy.curate === true} onClick={() => { void save(); }} data-testid="va-frame-save">Save</button>
          {confirmDelete ? (
            <>
              <span className="va-small" style={{ margin: 0 }}>Delete this frame and its picture?</span>
              <button type="button" className="va-btn va-red va-sm" onClick={() => { void remove(); }} data-testid="va-frame-delete-yes">Delete</button>
              <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(false)}>Keep it</button>
            </>
          ) : <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(true)} data-testid="va-frame-delete">Delete frame</button>}
        </div>
        {api.problem.curate === undefined ? null : <p className="va-small va-bad" role="alert">{api.problem.curate}</p>}
      </div>
    </div>
  );
}

/** His garment tags (`tagsHTML`): category, then pattern, colour, fabric and type as he lays them; no confidence. */
function Tags({ frame }: { frame: VaFrame }): React.ReactElement {
  return (
    <div data-testid="va-tags">
      {frame.garments.map((g, i) => (
        <div key={`${i}-${g.category}`} className="va-tg">
          <b>{g.category}</b>
          {GARMENT_FIELDS.map((f) => { const w = g[f]; return w === null ? null : <span key={f} className={`va-chip${f === 'pattern' ? ' va-k' : ''}`}>{w}</span>; })}
        </div>
      ))}
      {frame.era === null ? null : <div className="va-tg"><b>Era</b><span className="va-chip">{frame.era}</span></div>}
    </div>
  );
}

/* ── 4 · Costumes ────────────────────────────────────────────────────── */

export function CostumesTab({ api, kept }: Props): React.ReactElement {
  const [order, setOrder] = useState<'frames' | 'looks'>('frames');
  const [sel, setSel] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const rows = plotRows(kept.frames, api.ranges, order);
  const looks = looksOf(kept.frames);
  const loose = kept.frames.filter((f) => f.speakerLabel === null);
  // The chosen speaker by label ('' for frames with no speaker), else the first row.
  const choices = [...rows.map((r) => r.label), ...(loose.length > 0 ? [''] : [])];
  const selected = sel !== null && choices.includes(sel) ? sel : choices[0] ?? null;
  const shots = selected === null ? [] : kept.frames.filter((f) => (f.speakerLabel ?? '') === selected).sort((a, b) => a.atMs - b.atMs);
  const open = kept.frames.find((f) => f.id === drawer);
  const cols = { gridTemplateColumns: `140px repeat(${api.ranges.length}, 46px) 46px` };
  const words = api.stats.garments;

  return (
    <>
      <div className="va-g va-g4">
        <Tile value={looks.length} label="Costumes" from="looks you numbered" none="no looks numbered yet" testid="costumes" />
        <Tile value={rows.length} label="Characters" from="with frames" none="no frames yet" testid="characters" />
        <Tile value={rows.filter((r) => r.looks > 1).length} label="With a costume change" from="two looks or more" none="none numbered yet" testid="changes" />
        <Tile value={api.ranges.length} label="Scenes" from="marked by you" none="none marked yet" testid="scenes" />
      </div>

      <div className="va-bx va-mt" data-testid="va-plot">
        <div className="va-row" style={{ marginBottom: 8 }}>
          <h3 className="va-h3" style={{ margin: 0, flex: 1 }}>Who wears which look, scene by scene</h3>
          <button type="button" className={`va-btn va-sm${order === 'frames' ? '' : ' va-w'}`} aria-pressed={order === 'frames'} onClick={() => setOrder('frames')}>Most frames</button>
          <button type="button" className={`va-btn va-sm${order === 'looks' ? '' : ' va-w'}`} aria-pressed={order === 'looks'} onClick={() => setOrder('looks')}>Most costumes</button>
        </div>
        {kept.frames.length === 0 ? <p className="va-s" data-testid="va-frames-none">{VA_COPY.framesNone}</p>
          : api.ranges.length === 0 ? <p className="va-s" data-testid="va-plot-no-scenes">{VA_COPY.plotNoScenes}</p> : (
            <>
              <div className="va-lg" style={{ marginBottom: 8 }}>
                <span><i className="va-l1" />Look 1</span><span><i className="va-l2" />Look 2</span><span><i className="va-l3" />Look 3</span>
                <span><i className="va-ln4" />Look 4 or later</span><span><i className="va-l0" />No look yet</span>
              </div>
              <div className="va-plotw">
                <div className="va-plot">
                  <div className="va-prow va-h" style={cols}>
                    <span style={{ textAlign: 'left' }}>Character</span>
                    {api.ranges.map((r) => <span key={r.scene.id} title={sceneLabel(r)}>#{r.n}</span>)}
                    <span>Frames</span>
                  </div>
                  {rows.map((r) => (
                    <button key={r.label} type="button" className={`va-prow${r.label === selected ? ' va-on' : ''}`} style={cols}
                      aria-pressed={r.label === selected} onClick={() => setSel(r.label)} data-testid="va-plot-row" data-speaker={r.label}>
                      <span className="va-nm">{api.who(r.label)}</span>
                      {r.cells.map((c, i) => {
                        const range = api.ranges[i];
                        return (
                          <span key={range?.scene.id ?? i} className="va-c" data-scene={range?.scene.id} data-look={c === null ? '' : String(c)}>
                            {c === null ? null : <i className={lookClass(c)} title={`${range === undefined ? '' : sceneLabel(range)}, ${c === 0 ? 'no look yet' : `look ${c}`}`}>{c > 0 ? c : ''}</i>}
                          </span>
                        );
                      })}
                      <span className="va-ct">{r.frames}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
      </div>

      {selected === null ? null : (
        <div className="va-bx va-mt" data-testid="va-shots" data-speaker={selected}>
          <div className="va-row">
            <h3 className="va-h3" style={{ margin: 0, flex: 1 }}>Screenshots · {selected === '' ? 'No speaker set' : api.who(selected)}</h3>
            {choices.length < 2 ? null : (
              <select value={selected} onChange={(e) => setSel(e.target.value)} aria-label="Whose screenshots" data-testid="va-shots-of">
                {choices.map((l) => <option key={l} value={l}>{l === '' ? 'No speaker set' : api.who(l)}</option>)}
              </select>
            )}
          </div>
          <p className="va-s">{VA_COPY.looksHelp}</p>
          <div className="va-g va-ga">
            {shots.map((f) => (
              <button key={f.id} type="button" className="va-shot" onClick={() => setDrawer(f.id)} data-testid="va-shot" data-frame={f.id}>
                <Thumb frame={f} alt={`${api.who(f.speakerLabel)} at ${timecode(f.atMs / 1000)}`} />
                <b>{timecode(f.atMs / 1000)}</b>{sceneOf(api, f)} · {lookWords(f)}
              </button>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 ? null : (
        <div className="va-bx va-mt">
          <h3 className="va-h3">Costumes by character</h3>
          <div className="va-g va-gb">
            {rows.map((r) => {
              const own = looks.filter((l) => l.label === r.label);
              const none = kept.frames.filter((f) => f.speakerLabel === r.label && f.look === null).length;
              return (
                <button key={r.label} type="button" className={`va-cc${r.label === selected ? ' va-on' : ''}`} onClick={() => setSel(r.label)}
                  data-testid="va-costume-card" data-speaker={r.label}>
                  <b>{api.who(r.label)}</b>
                  <span className="va-small">{plural(own.length, 'look')} · {plural(r.frames, 'frame')}</span>
                  {own.map((l) => (
                    <div key={l.look} className="va-lk" data-look={l.look}>
                      <Thumb frame={l.frames[0]} alt={`${api.who(l.label)}, look ${l.look}`} />
                      <span><b>Look {l.look}</b><br />{[...new Set(l.frames.map((f) => sceneOf(api, f)))].join(', ')}</span>
                    </div>
                  ))}
                  {none === 0 ? null : <span className="va-small">{plural(none, 'frame')} with no look yet</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <FramesRead api={api} kept={kept} />

      <div className="va-bx va-mt" data-testid="va-garment-words">
        <h3 className="va-h3">Garments the transcript mentions</h3>
        <p className="va-s">Found by word. {VA_COPY.counted}</p>
        {words.length === 0 ? <p className="va-s">{VA_COPY.garmentWordsNone}</p> : (
          <div className="va-tg">{words.map((g) => <span key={g.word} className="va-chip" title={`…${g.context}…`}>{g.word} · {g.n}</span>)}</div>
        )}
      </div>

      {open === undefined ? null : <FrameDrawer key={open.id} frame={open} api={api} kept={kept} onClose={() => setDrawer(null)} />}
    </>
  );
}

/** Every word the model gave, its category first: "Top: navy striped cotton shirt". */
const seenLine = (g: VaGarment): string => {
  const what = [g.colour, g.pattern, g.fabric, g.type].filter((w): w is string => w !== null).join(' ');
  return what === '' ? g.category : `${g.category}: ${what}`;
};

/**
 * WHAT A MODEL SEES IN THE KEPT FRAMES. Asked on a button, never on its own; the answer is listed under each
 * frame it is about (by the frame's id), says which model wrote it and when, and how many of the kept frames it
 * was sent. A server whose text model reads no pictures answers in words, and the button says so.
 */
function FramesRead({ api, kept }: Props): React.ReactElement {
  const read = api.saved?.garments ?? null;
  const byId = new Map(kept.frames.map((f) => [f.id, f]));
  const since = read === null ? 0 : kept.frames.filter((f) => !read.by.frameIds.includes(f.id)).length;
  const busy = api.busy.gar === true;
  return (
    <div className="va-bx va-mt" data-testid="va-frames-read">
      <div className="va-row" style={{ marginBottom: 8 }}>
        <h3 className="va-h3" style={{ margin: 0, flex: 1 }}>What a model sees in the frames</h3>
        <button type="button" className="va-btn va-sm" disabled={busy || kept.frames.length === 0}
          onClick={() => { void api.run('gar'); }} data-testid="va-frames-read-run">
          {busy ? 'Reading…' : read === null ? 'Read the frames' : 'Read them again'}
        </button>
      </div>
      <p className="va-s">
        A model that reads pictures is sent the kept frames, eight at most, and says what is worn in each. Its answer is
        kept here, apart from your own tags, and you decide what to tag.
      </p>
      {api.problem.gar === undefined ? null : <p className="va-s" role="alert" data-testid="va-frames-read-problem">{api.problem.gar}</p>}
      {read === null ? null : (
        <>
          <p className="va-s" data-testid="va-frames-read-by">
            {writtenBy(read.by)} from {plural(read.by.frameIds.length, 'frame')}
            {read.by.frameIds.length < read.by.framesKept ? ` of the ${read.by.framesKept} kept` : ''}.
            {since > 0 ? ` ${plural(since, 'frame')} kept since ${since === 1 ? 'was' : 'were'} not read.` : ''}
          </p>
          <div className="va-g va-ga">
            {read.result.frames.map((r) => {
              const frame = byId.get(r.frameId);
              return (
                <div key={r.frameId} className="va-shot" data-testid="va-frame-read" data-frame={r.frameId}>
                  <Thumb frame={frame} alt={frame === undefined ? 'A frame since deleted' : `${api.who(frame.speakerLabel)} at ${timecode(r.atMs / 1000)}`} />
                  <b>{timecode(r.atMs / 1000)}</b>{frame === undefined ? ' · frame since deleted' : ''}
                  {r.garments.length === 0 ? <span className="va-small">Nothing worn could be told.</span> : (
                    <ul className="va-gl">{r.garments.map((g, i) => <li key={`${i}-${g.category}`}>{seenLine(g)}</li>)}</ul>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/* ── 5 · Scene boards ────────────────────────────────────────────────── */

export function BoardsTab({ api, kept }: Props): React.ReactElement {
  const [sel, setSel] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [pick, setPick] = useState(FAVOURITES);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const range = api.ranges.find((r) => r.scene.id === sel) ?? api.ranges[0] ?? null;
  const open = kept.frames.find((f) => f.id === drawer);
  if (range === null) {
    return (
      <div className="va-bx va-gate" data-testid="va-boards-none">
        <b>{VA_COPY.boardsNone}</b>
        <button type="button" className="va-btn" onClick={() => api.go('script')}>Go to the Script tab</button>
      </div>
    );
  }
  const made = api.ranges.filter((r) => r.scene.boardAt !== null).length;
  const speakers = sceneSpeakers(api.stats.items, range);
  const frames = framesIn(kept.frames, range);
  const place = wishPlace(kept, { sceneId: range.scene.id });
  const id = range.scene.id;
  const folder = kept.folders.some((f) => f.name === pick) ? pick : kept.folders[0]?.name ?? FAVOURITES;

  return (
    <>
      <div className="va-bx">
        <div className="va-row" style={{ marginBottom: 6 }}>
          <h2 className="va-h2" style={{ margin: 0, flex: 1 }}>Scene boards</h2>
          <span className="va-eyebrow" data-testid="va-boards-made">{made} of {api.ranges.length} boards created</span>
          <button type="button" className="va-btn va-w va-sm" disabled={made === api.ranges.length || api.busy.curate === true}
            onClick={() => { void api.curate('/boards', 'POST', {}).then((r) => { if (r !== null) toast('Scene boards created'); }); }}
            data-testid="va-all-boards">Create all scene boards</button>
        </div>
        <div className="va-sn">
          {api.ranges.map((r) => (
            <button key={r.scene.id} type="button" className={r.scene.id === id ? 'va-on' : undefined} aria-pressed={r.scene.id === id}
              aria-label={`${sceneLabel(r)}${r.scene.boardAt === null ? '' : ', board created'}`}
              onClick={() => { setSel(r.scene.id); setConfirmDelete(false); }} data-testid="va-scene-nav" data-scene={r.scene.id}>
              #{r.n}{r.scene.boardAt === null ? null : <i />}
            </button>
          ))}
        </div>
      </div>

      <div className="va-bx va-mt" data-testid="va-scene" data-scene={id}>
        <SceneTitle key={id} range={range} api={api} />
        <p className="va-s" data-testid="va-scene-facts">
          {timecode(range.startMs / 1000)} to {range.endMs === null ? 'the end of the video' : `${timecode(range.endMs / 1000)} · ${fmtTime((range.endMs - range.startMs) / 1000)} long`}
          {' · '}{speakers.length === 0 ? 'no timed lines in this scene' : `${speakers.length} speaking: ${speakers.map((s) => api.who(s)).join(', ')}`}
        </p>
        <div className="va-row">
          {range.scene.boardAt === null ? (
            <button type="button" className="va-btn" disabled={api.busy.curate === true}
              onClick={() => { void api.curate(`/scenes/${id}`, 'PUT', { board: true }); }} data-testid="va-make-board">Create costume board</button>
          ) : <span className="va-pill" data-testid="va-board-made">Board created</span>}
          {place === null ? (
            <>
              <select value={folder} onChange={(e) => setPick(e.target.value)} aria-label="Wish list folder" data-testid="va-scene-folder">
                {kept.folders.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
              </select>
              <button type="button" className="va-btn va-w" disabled={api.busy.curate === true}
                onClick={() => { void api.curate('/wish', 'PUT', { folder, sceneId: id }).then((r) => { if (r !== null) toast(`Scene saved to ${folder}`); }); }}
                data-testid="va-save-scene">Save scene to wish list</button>
            </>
          ) : <span className="va-pill" data-testid="va-scene-saved">Saved to {place.folder.name}</span>}
          <span className="va-sp" />
          {confirmDelete ? (
            <>
              <span className="va-small" style={{ margin: 0 }}>Delete this scene? Its frames stay.</span>
              <button type="button" className="va-btn va-red va-sm" onClick={() => { void api.curate(`/scenes/${id}`, 'DELETE').then(() => setConfirmDelete(false)); }}
                data-testid="va-scene-delete-yes">Delete</button>
              <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(false)}>Keep it</button>
            </>
          ) : <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(true)} data-testid="va-scene-delete">Delete scene</button>}
        </div>
      </div>

      {range.scene.boardAt === null ? <p className="va-s va-mt" data-testid="va-board-none">{VA_COPY.boardNone}</p>
        : frames.length === 0 ? <p className="va-s va-mt" data-testid="va-board-empty">{VA_COPY.boardEmpty}</p> : (
          <div className="va-g va-gb va-mt" data-testid="va-board">
            {frames.map((f) => <SnapCard key={f.id} frame={f} api={api} kept={kept} onTag={() => setDrawer(f.id)} />)}
          </div>
        )}
      {open === undefined ? null : <FrameDrawer key={open.id} frame={open} api={api} kept={kept} onClose={() => setDrawer(null)} />}
    </>
  );
}

/** A scene's title, renamed in place: kept when the field is left; a blank title is not kept. */
function SceneTitle({ range, api }: { range: SceneRange; api: VaApi }): React.ReactElement {
  const [value, setValue] = useState(range.scene.title);
  useEffect(() => setValue(range.scene.title), [range.scene.title]);
  const commit = (): void => {
    const t = value.trim();
    if (t === '' || t === range.scene.title) { setValue(range.scene.title); return; }
    void api.curate(`/scenes/${range.scene.id}`, 'PUT', { title: t });
  };
  return (
    <div className="va-row" style={{ marginBottom: 4 }}>
      <span style={{ font: '400 22px var(--va-sf)' }}>#{range.n}</span>
      <div style={{ flex: 1, minWidth: 160 }}>
        <input type="text" value={value} maxLength={120} aria-label={`Title of scene #${range.n}`} onChange={(e) => setValue(e.target.value)}
          onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} data-testid="va-scene-title" />
      </div>
    </div>
  );
}

/** His snapshot (`snapHTML`): the frame, its tags, a remark, the mood board and the wish list. */
function SnapCard({ frame, api, kept, onTag }: { frame: VaFrame; api: VaApi; kept: VaCuration; onTag: () => void }): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [remark, setRemark] = useState(frame.remark ?? '');
  const [pick, setPick] = useState(FAVOURITES);
  const place = wishPlace(kept, { frameId: frame.id });
  const tagged = frame.garments.length > 0;
  const folder = kept.folders.some((f) => f.name === pick) ? pick : kept.folders[0]?.name ?? FAVOURITES;
  const saveRemark = async (): Promise<void> => {
    if (await api.curate(`/frames/${frame.id}`, 'PUT', { remark }) !== null) setEditing(false);
  };
  return (
    <div className="va-bx va-snap" data-testid="va-snap" data-frame={frame.id}>
      <div className="va-top">
        <Thumb frame={frame} alt={`${api.who(frame.speakerLabel)} at ${timecode(frame.atMs / 1000)}`} />
        <div style={{ minWidth: 0 }}>
          <h4>{api.who(frame.speakerLabel)}</h4>
          <span className="va-small">{timecode(frame.atMs / 1000)} · {lookWords(frame)}</span>
          <ul className="va-gl">{frame.garments.map((g, i) => <li key={`${i}-${g.category}`}>{garmentLine(g)}</li>)}</ul>
        </div>
      </div>
      {!tagged ? (
        <div className="va-acts"><button type="button" className="va-btn va-sm" onClick={onTag} data-testid="va-tag">Tag garments</button></div>
      ) : (
        <>
          <Tags frame={frame} />
          {editing ? (
            <>
              <textarea value={remark} maxLength={1000} aria-label="Remark" placeholder="Add a remark" onChange={(e) => setRemark(e.target.value)} data-testid="va-remark" />
              <div className="va-acts">
                <button type="button" className="va-btn va-sm" onClick={() => { void saveRemark(); }} data-testid="va-remark-save">Save</button>
                <button type="button" className="va-btn va-w va-sm" onClick={() => { setRemark(frame.remark ?? ''); setEditing(false); }}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              {frame.remark === null ? null : <div className="va-rm" data-testid="va-remark-text">{frame.remark}</div>}
              <div className="va-acts">
                <button type="button" className="va-btn va-w va-sm" onClick={() => { setRemark(frame.remark ?? ''); setEditing(true); }} data-testid="va-remark-edit">
                  {frame.remark === null ? 'Add remark' : 'Edit remark'}
                </button>
                <button type="button" className="va-btn va-w va-sm" onClick={onTag} data-testid="va-tag">Edit tags</button>
                {frame.pushedAt === null ? (
                  <button type="button" className="va-btn va-sm" disabled={api.busy.curate === true}
                    onClick={() => { void api.curate(`/frames/${frame.id}`, 'PUT', { mood: true }).then((r) => { if (r !== null) toast('Pushed to the mood board'); }); }}
                    data-testid="va-push">Push to mood board</button>
                ) : (
                  <>
                    <span className="va-pill" data-testid="va-pushed">On the mood board</span>
                    <button type="button" className="va-btn va-w va-sm" onClick={() => { void api.curate(`/frames/${frame.id}`, 'PUT', { mood: false }); }} data-testid="va-unpush">Remove</button>
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
      <div className="va-acts">
        {place === null ? (
          <>
            <select value={folder} onChange={(e) => setPick(e.target.value)} aria-label="Wish list folder" data-testid="va-frame-folder">
              {kept.folders.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
            </select>
            <button type="button" className="va-btn va-w va-sm" disabled={api.busy.curate === true}
              onClick={() => { void api.curate('/wish', 'PUT', { folder, frameId: frame.id }).then((r) => { if (r !== null) toast(`Saved to ${folder}`); }); }}
              data-testid="va-save-frame">Save to wish list</button>
          </>
        ) : (
          <>
            <span className="va-pill" data-testid="va-frame-saved">Wish list: {place.folder.name}</span>
            <button type="button" className="va-btn va-w va-sm" onClick={() => { void api.curate(`/wish/${place.item.id}`, 'DELETE'); }} data-testid="va-unsave-frame">Remove</button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── 6 · Mood board ──────────────────────────────────────────────────── */

export function MoodTab({ api, kept }: Props): React.ReactElement {
  const folders = moodFolders(kept.frames, api.ranges);
  const out = useCopyOut();
  if (folders.length === 0) {
    return (
      <div className="va-bx va-gate" data-testid="va-mood-none">
        <b>{VA_COPY.moodNone}</b>
        <p className="va-s">{VA_COPY.moodHow}</p>
        <button type="button" className="va-btn" onClick={() => api.go('boards')}>Go to scene boards</button>
      </div>
    );
  }
  const n = folders.reduce((s, g) => s + g.frames.length, 0);
  return (
    <>
      <div className="va-bx">
        <div className="va-row">
          <h2 className="va-h2" style={{ margin: 0, flex: 1 }}>Mood board</h2>
          <span className="va-eyebrow" data-testid="va-mood-count">{plural(n, 'frame')} in {plural(folders.length, 'folder')}</span>
          <button type="button" className="va-btn va-w va-sm" onClick={() => out.copy(moodCsv(folders, kept.names))} data-testid="va-csv">Copy as CSV</button>
        </div>
        <CopyFallback text={out.text} clear={out.clear} />
      </div>
      <div className="va-mt">
        {folders.map((g) => (
          <div key={g.range?.scene.id ?? 'none'} className="va-fold" data-testid="va-mood-folder" data-scene={g.range?.scene.id ?? ''}>
            <h3>Folder: {g.range === null ? NOT_IN_A_SCENE : sceneLabel(g.range)}</h3>
            <div className="va-g va-gb">
              {g.frames.map((f) => (
                <div key={f.id} className="va-bx va-snap" data-testid="va-mood-frame" data-frame={f.id}>
                  <div className="va-top">
                    <Thumb frame={f} alt={`${api.who(f.speakerLabel)} at ${timecode(f.atMs / 1000)}`} />
                    <div style={{ minWidth: 0 }}><h4>{api.who(f.speakerLabel)}</h4><span className="va-small">{timecode(f.atMs / 1000)} · {lookWords(f)}</span></div>
                  </div>
                  <div className="va-tg">{f.garments.map((x, i) => <span key={`${i}-${x.category}`} className="va-chip">{garmentTag(x)}</span>)}</div>
                  {f.remark === null ? <span className="va-small">No remark</span> : <div className="va-rm">{f.remark}</div>}
                  <div className="va-acts">
                    <button type="button" className="va-btn va-w va-sm" onClick={() => { void api.curate(`/frames/${f.id}`, 'PUT', { mood: false }); }} data-testid="va-mood-remove">Remove</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ── 7 · Wish list ───────────────────────────────────────────────────── */

export function WishTab({ api, kept }: Props): React.ReactElement {
  const [name, setName] = useState('');
  const make = async (): Promise<void> => {
    const n = name.trim();
    if (n === '') return;
    if (await api.curate('/wish-folders', 'POST', { name: n }) !== null) { setName(''); toast('Folder created'); }
  };
  const move = (folder: string, thing: { sceneId: string } | { frameId: string }): void => { void api.curate('/wish', 'PUT', { folder, ...thing }); };
  return (
    <>
      <div className="va-bx">
        <div className="va-row">
          <h2 className="va-h2" style={{ margin: 0, flex: 1 }}>Wish list</h2>
          <div style={{ minWidth: 160, flex: 1, maxWidth: 260 }}>
            <input type="text" value={name} maxLength={60} placeholder="New folder" aria-label="New folder name" onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void make(); }} data-testid="va-new-folder" />
          </div>
          <button type="button" className="va-btn" disabled={name.trim() === '' || api.busy.curate === true} onClick={() => { void make(); }} data-testid="va-make-folder">Create folder</button>
        </div>
      </div>
      <div className="va-g va-gw va-mt">
        {kept.folders.map((fo) => {
          const items = kept.wish.filter((w) => w.folderId === fo.id);
          const scenes = items.flatMap((w) => { const r = api.ranges.find((x) => x.scene.id === w.sceneId); return r === undefined ? [] : [{ w, r }]; });
          const frames = items.flatMap((w) => { const f = kept.frames.find((x) => x.id === w.frameId); return f === undefined ? [] : [{ w, f }]; });
          return (
            <div key={fo.id} className="va-bx" data-testid="va-folder" data-folder={fo.id}>
              <h3 className="va-h3">{fo.name} <span className="va-eyebrow">{plural(scenes.length, 'scene')} · {plural(frames.length, 'frame')}</span></h3>
              {items.length === 0 ? <p className="va-s">{VA_COPY.wishEmpty}</p> : null}
              {scenes.map(({ w, r }) => (
                <div key={w.id} className="va-item" data-testid="va-wish-scene" data-scene={r.scene.id}>
                  <b>{sceneLabel(r)}</b>
                  <span className="va-small">{timecode(r.startMs / 1000)}{sceneSpeakers(api.stats.items, r).length === 0 ? '' : ` · ${sceneSpeakers(api.stats.items, r).map((s) => api.who(s)).join(', ')}`}</span>
                  <div className="va-acts">
                    <select value={fo.name} onChange={(e) => move(e.target.value, { sceneId: r.scene.id })} aria-label="Move to folder" data-testid="va-move">
                      {kept.folders.map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}
                    </select>
                    <button type="button" className="va-btn va-w va-sm" onClick={() => { void api.curate(`/wish/${w.id}`, 'DELETE'); }} data-testid="va-wish-remove">Remove</button>
                  </div>
                </div>
              ))}
              {frames.map(({ w, f }) => (
                <div key={w.id} className="va-item va-snap" data-testid="va-wish-frame" data-frame={f.id}>
                  <div className="va-top">
                    <Thumb frame={f} alt={`${api.who(f.speakerLabel)} at ${timecode(f.atMs / 1000)}`} />
                    <div style={{ minWidth: 0 }}><h4>{api.who(f.speakerLabel)}</h4>
                      <span className="va-small">{sceneOf(api, f)} · {timecode(f.atMs / 1000)} · {lookWords(f)}</span></div>
                  </div>
                  <div className="va-acts">
                    <select value={fo.name} onChange={(e) => move(e.target.value, { frameId: f.id })} aria-label="Move to folder" data-testid="va-move">
                      {kept.folders.map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}
                    </select>
                    <button type="button" className="va-btn va-w va-sm" onClick={() => { void api.curate(`/wish/${w.id}`, 'DELETE'); }} data-testid="va-wish-remove">Remove</button>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
