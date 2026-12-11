'use client';

/**
 * SIR'S PLAN YOUR MOOD BOARD AND GENERATED IMAGES (his 10 December `planView()`, `sheetHTML()`, `panelHTML()` and
 * `genView()`), on a studio board (0193).
 *
 * The plan sheet: his seven typed fields, his "character / scene" choice, the board's four planned pins as his
 * collage, and his right-hand panel — Bullets (what the sheet says, as points) and Prompt (his composed brief, to edit,
 * copy, download, save and take to Generate images). The sheet is saved per board as each field is left, ONE SAVE AT A
 * TIME (lib/mood-board.ts `savePlan`), so nothing typed is lost by switching tab and no older save lands last.
 *
 * Generated images: one card per board, his `mbgc` — the plan's pins, the prompt, Generate images, and every picture
 * that board's prompts drew, each labelled with the model the image service said it used. The states are the true
 * ones: not set up (said before anybody clicks), generating, failed with the service's reason, done. Nothing is ever
 * drawn here to stand in for a picture: a card with no pictures shows no pictures.
 *
 * Not built from his file: "Make it a workable prompt" (a language-model rewrite; this page sends the person's own
 * words), the reference composite with remark arrows (a remark is kept on its pin, not placed on the sheet), "More
 * references" uploads (the image service is sent words only), and his two renders per click (one per click: each is
 * a charge).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { fileUrl } from '../../lib/files';
import {
  api, CAST_CHOICES, composePrompt, EMPTY_FIELDS, fieldsOf, filledFields, pickedOf, PLAN_FIELD_MAX, PLAN_FIELDS, savePlan, titleOf,
  type Board, type Generation, type ImageService, type Pin, type Plan, type PlanFields, type PlanKey,
} from '../../lib/mood-board';
import { ServerImage } from '../ServerMedia';
import { say } from './Dialogs';
import { Glyph } from './glyphs';

const MAX_PROMPT = 8000;
const OTHER = '__other';

function PinImage({ pin }: { pin: Pin }): React.ReactElement {
  return pin.fileId === null ? <span className="sv-mbe">No picture yet</span> : <ServerImage fileId={pin.fileId} alt={titleOf(pin)} />;
}

type SaveState = { kind: 'saved'; at: string | null } | { kind: 'unsaved' } | { kind: 'saving' } | { kind: 'failed'; error: string };

const fileSafe = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'mood-board';

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard === undefined) { say('This browser would not copy it: select the text instead.'); return; }
  await navigator.clipboard.writeText(text).then(() => say('Prompt copied'), () => say('This browser would not copy it: select the text instead.'));
}

function downloadText(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${fileSafe(name)}-prompt.txt`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Plan your mood board, for one board. Mounted per board (keyed by its id), so one board's sheet never shows on another. */
export function PlanView({ boards, board, onBoard, reload, onGenerate }: {
  boards: readonly Board[]; board: Board | null; onBoard: (id: string) => void; reload: () => Promise<void>; onGenerate: (boardId: string) => void;
}): React.ReactElement {
  if (board === null) return <div className="sv-mm-e"><b>No board yet.</b><span>Create a board, add images, then push them to your plan.</span></div>;
  return <PlanSheet key={board.id} boards={boards} board={board} onBoard={onBoard} reload={reload} onGenerate={onGenerate} />;
}

function PlanSheet({ boards, board, onBoard, reload, onGenerate }: {
  boards: readonly Board[]; board: Board; onBoard: (id: string) => void; reload: () => Promise<void>; onGenerate: (boardId: string) => void;
}): React.ReactElement {
  const [read, setRead] = useState<'loading' | 'loaded' | { error: string }>('loading');
  const [fields, setFields] = useState<PlanFields>({ ...EMPTY_FIELDS });
  const [forOther, setForOther] = useState(false);
  const [name, setName] = useState('');
  /** Null: the prompt is built from the sheet, as it stands. Text: the person's own (or saved) words. */
  const [prompt, setPrompt] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: 'saved', at: null });
  const [tab, setTab] = useState<'bul' | 'pr'>('bul');
  const now = useRef({ fields, name, prompt });
  now.current = { fields, name, prompt };
  /**
   * Changes made on the sheet, and how many of them the last finished save held. A save that finishes while the
   * person is already typing in the next field must not mark the sheet saved: compared by count, the newer change
   * is still unsaved, and leaving that field saves it.
   */
  const edits = useRef(0);
  const kept = useRef(0);
  const changed = (): void => { edits.current += 1; setSave({ kind: 'unsaved' }); };

  useEffect(() => {
    let live = true;
    void api<{ plan: Plan | null }>('GET', `reference-boards/${board.id}/plan`).then((r) => {
      if (!live) return;
      if (!r.ok) { setRead({ error: r.error }); return; }
      const plan = r.value.plan;
      const f = fieldsOf(plan);
      setFields(f);
      setForOther(f.madeFor !== '' && !(CAST_CHOICES as readonly string[]).includes(f.madeFor));
      setName(plan?.name ?? '');
      setPrompt(plan?.prompt ?? null);
      setSave({ kind: 'saved', at: plan?.savedAt ?? null });
      setRead('loaded');
    });
    return () => { live = false; };
  }, [board.id]);

  const picked = pickedOf(board);
  const composed = composePrompt(board.name, fields, picked);
  const shown = prompt ?? composed;
  const details = filledFields(fields);
  const remarks = picked.filter((p) => (p.remark ?? '').trim() !== '');

  /** Save the sheet whole: what it shows now, with any value just changed passed in (state is not updated yet). */
  const persist = useCallback(async (over: Partial<{ fields: PlanFields; name: string; prompt: string | null }> = {}): Promise<boolean> => {
    const v = { ...now.current, ...over };
    const upTo = edits.current;
    setSave({ kind: 'saving' });
    const r = await savePlan(board.id, { fields: v.fields, name: v.name.trim() === '' ? null : v.name.trim(), prompt: v.prompt });
    if (!r.ok) { setSave({ kind: 'failed', error: r.error }); return false; }
    kept.current = Math.max(kept.current, upTo);
    setSave(edits.current === kept.current ? { kind: 'saved', at: r.value.plan.savedAt } : { kind: 'unsaved' });
    return true;
  }, [board.id]);

  /** Leaving a field saves the sheet, if anything on it changed (a save nobody made would still say "Saved"). */
  const leave = (): void => {
    if (edits.current !== kept.current || save.kind === 'failed') void persist();
  };
  const edit = (key: PlanKey, value: string): void => {
    setFields((f) => ({ ...f, [key]: value }));
    setPrompt(null); // his sheet: changing a field writes the prompt again from the sheet
    changed();
  };
  const chooseFor = (value: string): void => {
    const other = value === OTHER;
    setForOther(other);
    const next = { ...now.current.fields, madeFor: other ? '' : value };
    setFields(next);
    setPrompt(null);
    changed();
    void persist({ fields: next, prompt: null });
  };
  const toggle = async (p: Pin): Promise<void> => {
    const r = p.planSlot === null ? await api('POST', `reference-board-items/${p.id}/plan`) : await api('DELETE', `reference-board-items/${p.id}/plan`);
    if (!r.ok) say(r.error);
    await reload();
  };
  /** His "Save and build prompt" and "Save prompt": the prompt as shown is kept, words and all. */
  const keepPrompt = async (): Promise<boolean> => {
    setPrompt(shown);
    changed();
    const ok = await persist({ prompt: shown });
    say(ok ? `Saved “${name.trim() === '' ? board.name : name.trim()}”` : 'The plan was not saved.');
    return ok;
  };
  const rebuild = (): void => {
    setPrompt(null);
    changed();
    void persist({ prompt: null });
  };

  const forValue = forOther ? OTHER : fields.madeFor;
  return (
    <div className="sv-mbpl" data-testid="mb-plan" data-board={board.id}>
      <div className="sv-mbv">
        <select value={board.id} onChange={(e) => onBoard(e.currentTarget.value)} aria-label="Board" data-testid="mb-plan-board">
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
          <div className="sv-mbs-h">
            <span>mood board sheet</span>
            <em>{board.name}</em>
          </div>
          {read === 'loading' ? <p className="sv-mut" aria-busy="true">Reading this board&rsquo;s sheet…</p>
            : read !== 'loaded' ? <p className="sv-mb-err" role="alert" data-testid="mb-plan-unread">This board&rsquo;s sheet could not be read: {read.error}</p>
            : (
              <div className="sv-mbs-f" data-testid="mb-plan-fields">
                {PLAN_FIELDS.map(([key, label]) => key === 'madeFor' ? (
                  <label key={key} className="sv-wide">
                    <span>{label}</span>
                    <select value={forValue} onChange={(e) => chooseFor(e.currentTarget.value)} data-testid="mb-plan-for">
                      <option value="">Select a character or scene…</option>
                      <optgroup label="Characters">{CAST_CHOICES.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
                      <option value={OTHER}>Other… type your own</option>
                    </select>
                    {forOther ? (
                      <input value={fields.madeFor} maxLength={PLAN_FIELD_MAX.madeFor} placeholder="Type a character or scene" autoComplete="off" spellCheck={false}
                        onChange={(e) => edit('madeFor', e.currentTarget.value)} onBlur={leave} data-field="madeFor" data-testid="mb-plan-field" />
                    ) : null}
                  </label>
                ) : (
                  <label key={key} className={key === 'features' ? 'sv-wide' : ''}>
                    <span>{label}</span>
                    <input value={fields[key]} maxLength={PLAN_FIELD_MAX[key]} autoComplete="off" spellCheck={false}
                      onChange={(e) => edit(key, e.currentTarget.value)} onBlur={leave} data-field={key} data-testid="mb-plan-field" />
                  </label>
                ))}
              </div>
            )}
          <p className="sv-mbs-st" data-testid="mb-plan-status" data-status={save.kind} role={save.kind === 'failed' ? 'alert' : 'status'}>
            {save.kind === 'saving' ? 'Saving…'
              : save.kind === 'unsaved' ? 'Not saved yet: it is saved when you leave the field.'
              : save.kind === 'failed' ? `Not saved: ${save.error}`
              : save.at === null ? 'Nothing written on this sheet yet.' : `Saved ${new Date(save.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`}
          </p>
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
        <div className="sv-mbp-t">
          <button type="button" className={tab === 'bul' ? 'sv-on' : ''} onClick={() => setTab('bul')} data-testid="mb-plan-tab-bullets"><Glyph n="list" s={13} /> Bullets<em>{details.length + remarks.length + picked.length}</em></button>
          <button type="button" className={tab === 'pr' ? 'sv-on' : ''} onClick={() => setTab('pr')} data-testid="mb-plan-tab-prompt"><Glyph n="doc" s={13} /> Prompt</button>
        </div>
        {tab === 'bul' ? (
          <>
            <div className="sv-mbp-b">
              <p className="sv-mbp-c">What you write on the sheet shows up here as bullet points.</p>
              {picked.length === 0 ? null : (
                <>
                  <h5>Reference images</h5>
                  <ul className="sv-mbu" data-testid="mb-plan-references">{picked.map((p) => <li key={p.id} data-pin={p.id}><b>{p.planSlot}</b> {titleOf(p)}</li>)}</ul>
                </>
              )}
              <h5>Details</h5>
              <ul className="sv-mbu" data-testid="mb-plan-details">
                {details.length === 0 ? <li className="sv-mut">Nothing written yet.</li> : details.map((d) => <li key={d.key} data-field={d.key}>{d.label}: {d.value}</li>)}
              </ul>
              <h5>Remarks</h5>
              <ul className="sv-mbu" data-testid="mb-plan-remarks">
                {remarks.length === 0 ? <li className="sv-mut">Enlarge a pin on its board to write a remark.</li> : remarks.map((p) => (
                  <li key={p.id} data-pin={p.id}><b>{p.planSlot}A</b> {p.remark}<small>Image {p.planSlot} · {titleOf(p)}</small></li>
                ))}
              </ul>
            </div>
            <div className="sv-mbp-f">
              <button type="button" className="sv-mmb sv-dk" disabled={read !== 'loaded' || details.length + remarks.length + picked.length === 0}
                onClick={() => { void keepPrompt().then((ok) => { if (ok) setTab('pr'); }); }} data-testid="mb-plan-save"><Glyph n="save" s={13} /> Save and build prompt</button>
            </div>
          </>
        ) : (
          <>
            <div className="sv-mbp-b">
              <h5>Mood board name</h5>
              <input className="sv-mbn" value={name} maxLength={120} placeholder={board.name} disabled={read !== 'loaded'}
                onChange={(e) => { setName(e.currentTarget.value); changed(); }} onBlur={leave} data-testid="mb-plan-name" />
              <h5>Complete prompt <small>{prompt === null ? 'built from the sheet · you can edit it' : 'you can edit it'}</small></h5>
              <textarea className="sv-mbta" rows={10} spellCheck={false} maxLength={MAX_PROMPT} value={shown} disabled={read !== 'loaded'}
                onChange={(e) => { setPrompt(e.currentTarget.value); changed(); }} onBlur={leave} data-testid="mb-plan-prompt" />
              <div className="sv-mbp-r">
                <button type="button" className="sv-mmb" disabled={prompt === null} onClick={rebuild} data-testid="mb-plan-rebuild">Rebuild from sheet</button>
                <button type="button" className="sv-mmb" onClick={() => { void copyText(shown); }} data-testid="mb-plan-copy"><Glyph n="copy" s={13} /> Copy</button>
                <button type="button" className="sv-mmb" onClick={() => downloadText(shown, name.trim() === '' ? board.name : name)} data-testid="mb-plan-download"><Glyph n="download" s={13} /> Download</button>
              </div>
            </div>
            <div className="sv-mbp-f sv-col">
              <div className="sv-mbp-r">
                <button type="button" className="sv-mmb" disabled={read !== 'loaded'} onClick={() => { void keepPrompt(); }} data-testid="mb-plan-save-prompt"><Glyph n="save" s={13} /> Save prompt</button>
                <button type="button" className="sv-mmb sv-dk" disabled={read !== 'loaded'} onClick={() => { void keepPrompt().then((ok) => { if (ok) onGenerate(board.id); }); }} data-testid="mb-plan-to-gen"><Glyph n="wand" s={13} /> Take to Generate images →</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export interface GenerationsState { imageService: ImageService; total: number; generations: Generation[] }

/**
 * Generated images: a card for the board taken there from the plan, and one for every board that has pictures, newest
 * first. A card is a board — keyed by its id — never a position in the list.
 */
export function GeneratedView({ boards, focus, gens, reloadGens, reloadBoards, onPlan }: {
  boards: readonly Board[]; focus: string | null; gens: GenerationsState; reloadGens: () => Promise<void>; reloadBoards: () => Promise<void>;
  /** To Plan your mood board, on this board — or, with null, on the board the plan tab would open anyway. */
  onPlan: (boardId: string | null) => void;
}): React.ReactElement {
  const order: string[] = [];
  if (focus !== null && boards.some((b) => b.id === focus)) order.push(focus);
  for (const g of gens.generations) if (!order.includes(g.boardId)) order.push(g.boardId);
  const cards = order.map((id) => boards.find((b) => b.id === id)).filter((b): b is Board => b !== undefined);
  return (
    <div className="sv-mbg-l" data-testid="mb-generated">
      {gens.imageService.ready ? null : <p className="sv-mm-e sv-mbgn" role="note" data-testid="mb-gen-off"><b>{gens.imageService.message ?? 'Image generation is not set up for this studio yet.'}</b><span>Plans and prompts still save, copy and download.</span></p>}
      {cards.length === 0 ? (
        <div className="sv-mm-e" data-testid="mb-gen-empty">
          <b>Nothing here yet.</b>
          <span>Plan a mood board, then press &ldquo;Take to Generate images&rdquo;. Its prompt lands here, ready to turn into images.</span>
          {boards.length === 0 ? null : <button type="button" className="sv-mmb sv-dk" onClick={() => onPlan(null)} data-testid="mb-gen-to-plan">Plan your mood board</button>}
        </div>
      ) : cards.map((b) => (
        <GenCard key={b.id} board={b} focused={b.id === focus} service={gens.imageService}
          drawn={gens.generations.filter((g) => g.boardId === b.id)} reloadGens={reloadGens} reloadBoards={reloadBoards} onPlan={() => onPlan(b.id)} />
      ))}
      {gens.total > gens.generations.length ? <p className="sv-mut" data-testid="mb-gen-more">The newest {gens.generations.length} of {gens.total} generated pictures are shown.</p> : null}
    </div>
  );
}

type Run = { kind: 'idle' } | { kind: 'generating' } | { kind: 'failed'; reason: string } | { kind: 'done'; modelLabel: string };

function GenCard({ board, focused, service, drawn, reloadGens, reloadBoards, onPlan }: {
  board: Board; focused: boolean; service: ImageService; drawn: Generation[]; reloadGens: () => Promise<void>; reloadBoards: () => Promise<void>; onPlan: () => void;
}): React.ReactElement {
  const [plan, setPlan] = useState<Plan | null | 'loading' | { error: string }>('loading');
  const [text, setText] = useState<string | null>(null);
  const [run, setRun] = useState<Run>({ kind: 'idle' });
  const picked = pickedOf(board);
  useEffect(() => {
    let live = true;
    void api<{ plan: Plan | null }>('GET', `reference-boards/${board.id}/plan`).then((r) => {
      if (!live) return;
      if (!r.ok) { setPlan({ error: r.error }); return; }
      setPlan(r.value.plan);
    });
    return () => { live = false; };
    // The plan is read once per card; the prompt below is the person's from then on.
  }, [board.id]);
  const saved = plan !== 'loading' && plan !== null && !('error' in plan) ? plan : null;
  const prefilled = saved?.prompt ?? composePrompt(board.name, fieldsOf(saved), picked);
  const value = text ?? prefilled;
  const title = saved?.name ?? board.name;

  const generate = async (): Promise<void> => {
    setRun({ kind: 'generating' });
    const r = await api<{ generation: Generation }>('POST', `reference-boards/${board.id}/generations`, { prompt: value });
    if (!r.ok) { setRun({ kind: 'failed', reason: r.error }); return; }
    setRun({ kind: 'done', modelLabel: r.value.generation.modelLabel });
    await reloadGens();
  };
  const keep = async (g: Generation): Promise<void> => {
    const r = await api<{ itemId: string | null; duplicate: boolean }>('POST', `reference-boards/${board.id}/generations/${g.generationId}/save`);
    say(r.ok ? (r.value.duplicate ? 'Already on the board' : `Saved to the board “${board.name}”`) : r.error);
    await Promise.all([reloadGens(), reloadBoards()]);
  };
  const download = async (g: Generation): Promise<void> => {
    const at = await fileUrl(g.fileId);
    if (!('url' in at)) { say('That picture could not be read; try again.'); return; }
    const blob = await fetch(at.url).then((res) => (res.ok ? res.blob() : null)).catch(() => null);
    if (blob === null) { say('That picture could not be read; try again.'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${fileSafe(title)}-${g.createdAt.slice(0, 10)}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const busy = run.kind === 'generating';
  return (
    <article className={`sv-mbgc${focused ? ' sv-focus' : ''}`} data-board={board.id} data-testid="mb-gen-card">
      <div className="sv-mbgc-h">
        <span className="sv-no"><Glyph n="img" s={15} /></span>
        <div>
          <h3>{title}</h3>
          <p>{board.name}{saved === null || saved.savedAt === null ? '' : ` · plan saved ${new Date(saved.savedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`}</p>
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="sv-mmb" onClick={onPlan} data-testid="mb-gen-open-plan">Open in plan</button>
      </div>
      <div className="sv-mbgc-b">
        <div className="sv-mbgc-ref">
          <h5>Reference images <small>the pins in this board&rsquo;s plan, numbered as on the sheet</small></h5>
          {picked.length === 0 ? <p className="sv-mut">No pins in this board&rsquo;s plan yet.</p> : (
            <div className="sv-mbgc-nr">{picked.map((p) => <figure key={p.id} data-pin={p.id}><PinImage pin={p} /><figcaption>{p.planSlot}</figcaption></figure>)}</div>
          )}
          <p className="sv-mut">The image service is sent the prompt&rsquo;s words; the pictures stay here as your references.</p>
        </div>
        <div className="sv-mbgc-pr">
          <h5>Prompt <small>{plan === 'loading' ? 'reading the plan…' : saved === null || saved.prompt === null ? 'built from the plan sheet · you can edit it' : 'the saved prompt · you can edit it'}</small></h5>
          {plan !== 'loading' && plan !== null && 'error' in plan ? <p className="sv-mb-err" role="alert">The plan could not be read: {plan.error}</p> : null}
          <textarea spellCheck={false} maxLength={MAX_PROMPT} value={value} disabled={plan === 'loading'} onChange={(e) => setText(e.currentTarget.value)} data-testid="mb-gen-prompt" />
          <div className="sv-mbp-r">
            <button type="button" className="sv-mmb sv-dk sv-big" disabled={!service.ready || busy || plan === 'loading' || value.trim() === ''}
              onClick={() => { void generate(); }} data-testid="mb-gen-go">
              <Glyph n="wand" s={14} /> {busy ? 'Generating…' : drawn.length > 0 ? 'Generate another image' : 'Generate images'}
            </button>
            <span className="sv-mut">One picture per click</span>
          </div>
          <p className="sv-mbgs" data-testid="mb-gen-state" data-state={run.kind} role={run.kind === 'failed' ? 'alert' : 'status'}>
            {!service.ready ? 'Not set up: no picture can be generated here yet.'
              : run.kind === 'generating' ? 'Generating… this takes up to a minute.'
              : run.kind === 'failed' ? `Not generated: ${run.reason}`
              : run.kind === 'done' ? `Done. Made by ${run.modelLabel}.`
              : null}
          </p>
        </div>
      </div>
      {drawn.length === 0 ? null : (
        <div className="sv-mbgc-i" data-testid="mb-gen-images">
          {drawn.map((g) => (
            <figure key={g.id} data-generation={g.generationId} data-testid="mb-gen-image">
              <ServerImage fileId={g.fileId} alt={`Generated picture for ${title}, made by ${g.modelLabel}`} />
              <small className="sv-mbgm" data-testid="mb-gen-madeby">Made by {g.modelLabel}</small>
              <figcaption>
                {g.savedItemId === null
                  ? <button type="button" onClick={() => { void keep(g); }} data-testid="mb-gen-save"><Glyph n="pin" s={12} /> Save to board</button>
                  : <span className="sv-mbgk" data-testid="mb-gen-saved"><Glyph n="pin" s={12} /> On the board</span>}
                <button type="button" onClick={() => { void download(g); }} data-testid="mb-gen-download"><Glyph n="download" s={12} /> Download</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </article>
  );
}
