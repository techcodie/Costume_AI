'use client';

/**
 * THE IMAGE WORKSPACE (preview36's "Image workspace"): a reference picture,
 * numbered markers dropped on it with a note each, the words of the image
 * wanted (typed or said), and a size — a brief (lib/image-briefs.ts).
 *
 * GENERATE IS NOT CONNECTED (D13): its button is there, disabled, and says so.
 * The design drew a stand-in picture on a canvas and filed it as generated,
 * and counted "generations left" on a plan; neither is copied. What is real:
 * the brief is saved for the team (Update 5, Prompt 5), the marked-up picture can be
 * downloaded and the whole prompt copied, for an illustrator or for whichever
 * image service is chosen.
 *
 * The design's library was sample stock pictures from two named stock sites.
 * Here the library is your own pictures, saved for the team — the glossary's
 * pictures and the reference pictures — and any picture can be
 * uploaded or dropped on the reference. The stock sites are not connected.
 */
import { useEffect, useRef, useState } from 'react';

import { useStarterTerms } from '../lib/use-starter-terms';
import {
  IMAGE_BRIEFS, IMAGE_SIZES, MAX_MARKERS, briefTitle, composePrompt, nextMarkerNumber, percent,
  type ImageBrief, type Marker,
} from '../lib/image-briefs';
import { EMPTY_GLOSSARY, KNOWLEDGE_COLLECTIONS, type GlossaryDoc, type Reference } from '../lib/knowledge';
import { newId } from '../lib/preview-store';
import { VOICE_NOTE, heard, hearingProblem, recognitionCtor, type Recognition } from '../lib/speech';
import { fileUrl, removeUploadedFile, uploadFile } from '../lib/files';
import { useKeptCollection } from '../lib/use-kept-collection';
import { useKnowledge } from '../lib/use-knowledge';
import { toast } from './Preview';
import { KeptImports } from './KeptImports';
import { RecordNote } from './RecordNote';
import { ServerImage } from './ServerMedia';

interface Picture { key: string; fileId: string; title: string; kind: 'Glossary' | 'References' }
interface Draft {
  /** The saved brief this is, or null for a new one. */
  id: string | null;
  /** `fileId` is set when the blob is already this brief's own kept copy. */
  ref: { blob: Blob; name: string; fileId: string | null } | null;
  markers: Marker[];
  highest: number;
  prompt: string;
  size: string;
}
const EMPTY_DRAFT: Draft = { id: null, ref: null, markers: [], highest: 0, prompt: '', size: '1024' };
const KINDS = ['All', 'Glossary', 'References'] as const;
const PICTURE_KEY = 'application/x-costume-picture';

function cssToken(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v === '' ? fallback : v;
}

export function ImageWorkspace({ orgId }: { orgId: string }): React.ReactElement {
  const briefs = useKeptCollection<ImageBrief[]>(IMAGE_BRIEFS, null, []);
  const glossary = useKnowledge<GlossaryDoc>(KNOWLEDGE_COLLECTIONS.glossary, EMPTY_GLOSSARY);
  const starter = useStarterTerms();
  const refs = useKnowledge<Reference[]>(KNOWLEDGE_COLLECTIONS.references, []);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<(typeof KINDS)[number]>('All');
  const [dragging, setDragging] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const ready = briefs.state === 'ready';

  useEffect(() => {
    setCanListen(recognitionCtor() !== null);
    return () => { rec.current?.stop(); };
  }, []);

  // Keyed on the blob, not the reference record: saving gives the record a file id, and the picture must not reload.
  const refBlob = draft.ref?.blob ?? null;
  useEffect(() => {
    if (refBlob === null) { setRefUrl(null); return undefined; }
    const u = URL.createObjectURL(refBlob);
    setRefUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [refBlob]);

  const termName = (termKey: string): string => {
    if (termKey.startsWith('s:')) return starter.terms.find((t) => `s:${t.key}` === termKey)?.term ?? 'Glossary picture';
    return glossary.value.own.find((t) => `o:${t.id}` === termKey)?.term ?? 'Glossary picture';
  };
  const candidates: Picture[] = [
    ...Object.entries(glossary.value.pictures).flatMap(([termKey, ids]) =>
      ids.map((fileId): Picture => ({ key: `g:${termKey}:${fileId}`, fileId, title: termName(termKey), kind: 'Glossary' }))),
    ...refs.value.filter((r) => r.fileId !== '').map((r): Picture => ({ key: `r:${r.id}`, fileId: r.fileId, title: r.title, kind: 'References' })),
  ];
  const needle = q.trim().toLowerCase();
  // Every one is an uploaded picture: the server refuses any other kind of file in either place.
  const pictures = candidates.filter((p) => (kind === 'All' || p.kind === kind)
    && (needle === '' || p.title.toLowerCase().includes(needle)));

  const takeBlob = (blob: Blob, name: string): void => {
    if (!blob.type.startsWith('image/')) { toast('That is not a picture.'); return; }
    setDraft((d) => ({ ...d, ref: { blob, name, fileId: null }, markers: [], highest: 0 }));
  };
  const takePicture = (p: Picture): void => {
    void (async () => {
      const at = await fileUrl(p.fileId);
      const blob = 'url' in at ? await fetch(at.url).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null;
      if (blob === null) { toast('That picture could not be read; try again.'); return; }
      takeBlob(blob, p.title);
    })();
  };

  const placeMarker = (x: number, y: number): void => {
    if (draft.markers.length >= MAX_MARKERS) { toast(`A brief holds up to ${MAX_MARKERS} markers.`); return; }
    const n = nextMarkerNumber(draft.markers, draft.highest);
    setDraft((d) => ({ ...d, markers: [...d.markers, { id: newId(), n, x, y, note: '' }], highest: n }));
  };

  const listen = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) { setVoiceProblem('Voice typing is not available in this browser.'); return; }
    if (rec.current !== null) { rec.current.stop(); return; }
    const r = new Ctor();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => {
      const said = heard(e);
      if (said !== '') setDraft((d) => ({ ...d, prompt: `${d.prompt} ${said}`.trim() }));
    };
    r.onerror = (e) => { setVoiceProblem(hearingProblem(e.error)); };
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setVoiceProblem(null);
    setListening(true);
    r.start();
  };

  const full = composePrompt(draft.prompt, draft.markers);

  const save = async (): Promise<void> => {
    if (!ready) return;
    if (draft.ref === null && draft.prompt.trim() === '') { setProblem('Add a reference picture or describe the image.'); return; }
    setProblem(null);
    const before = draft.id === null ? undefined : briefs.value.find((b) => b.id === draft.id);
    let fileId = '';
    if (draft.ref !== null) {
      if (draft.ref.fileId !== null) fileId = draft.ref.fileId;
      else {
        const blob = draft.ref.blob;
        const up = await uploadFile(new File([blob], draft.ref.name || 'reference', { type: blob.type }), { kind: 'picture' });
        if (!up.ok) { setProblem(`The picture was not uploaded: ${up.error}`); return; }
        fileId = up.file.id;
      }
    }
    const brief: ImageBrief = {
      id: draft.id ?? newId(),
      referenceFileId: fileId,
      referenceName: draft.ref?.name ?? '',
      markers: draft.markers,
      highestMarker: draft.highest,
      prompt: draft.prompt,
      size: draft.size,
      savedAt: new Date().toISOString(),
    };
    if (!(await briefs.save(before === undefined ? [brief, ...briefs.value] : briefs.value.map((b) => (b.id === brief.id ? brief : b))))) {
      setProblem('The brief was not saved; the reason is above.');
      return;
    }
    // The picture this brief no longer uses was its own copy, so it goes once the brief no longer names it.
    if (before !== undefined && before.referenceFileId !== '' && before.referenceFileId !== fileId) void removeUploadedFile(before.referenceFileId);
    setDraft((d) => ({ ...d, id: brief.id, ref: d.ref === null ? null : { ...d.ref, fileId: fileId === '' ? null : fileId } }));
    toast('Brief saved for your team.');
  };

  const open = (b: ImageBrief): void => {
    const load = async (): Promise<Blob | null> => {
      if (b.referenceFileId === '') return null;
      const at = await fileUrl(b.referenceFileId);
      return 'url' in at ? fetch(at.url).then((res) => (res.ok ? res.blob() : null)).catch(() => null) : null;
    };
    void load().then((blob) => {
      if (b.referenceFileId !== '' && blob === null) toast('This brief’s picture could not be read; try again.');
      setDraft({
        id: b.id,
        ref: blob === null ? null : { blob, name: b.referenceName, fileId: b.referenceFileId },
        markers: b.markers, highest: b.highestMarker, prompt: b.prompt, size: b.size,
      });
    });
  };

  const remove = (b: ImageBrief): void => {
    // The server removes the brief's markers and its picture with it.
    void briefs.save(briefs.value.filter((x) => x.id !== b.id));
    if (draft.id === b.id) setDraft(EMPTY_DRAFT);
  };

  const downloadMarked = (): void => {
    if (refUrl === null) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const g = canvas.getContext('2d');
      if (g === null) { toast('This browser could not draw the picture.'); return; }
      g.drawImage(img, 0, 0);
      const r = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) * 0.03));
      for (const m of draft.markers) {
        const cx = (m.x / 100) * canvas.width;
        const cy = (m.y / 100) * canvas.height;
        g.fillStyle = cssToken('--accent', 'black');
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = cssToken('--on-accent', 'white');
        g.font = `700 ${Math.round(r * 1.1)}px sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(m.n), cx, cy);
      }
      canvas.toBlob((blob) => {
        if (blob === null) { toast('This browser could not make the picture.'); return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'image-brief-marked.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }, 'image/png');
    };
    img.src = refUrl;
  };

  const copyPrompt = (): void => {
    if (navigator.clipboard === undefined) { toast('This browser would not copy it: select the text instead.'); return; }
    navigator.clipboard.writeText(full).then(() => toast('Prompt copied.'), () => toast('This browser would not copy it: select the text instead.'));
  };

  return (
    <div className="iws" data-testid="image-workspace">
      <RecordNote state={briefs.state} what="Image briefs" />
      {briefs.error === null ? null : <p className="prj__note" role="alert" data-testid="iws-save-error">Not saved: {briefs.error}</p>}
      <KeptImports orgId={orgId} collection={IMAGE_BRIEFS} onMoved={briefs.reload} />
      <div className="iws__wrap">
        <section className="iws__panel iws__lib" aria-label="Your pictures">
          <h3 className="iws__title">Your pictures</h3>
          <input className="phx__input" aria-label="Search your pictures" placeholder="Search your pictures…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="iws-search" />
          <div className="ask__chips">
            {KINDS.map((k) => (
              <button key={k} type="button" className={`ask__chip${kind === k ? ' is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>
            ))}
          </div>
          <RecordNote state={glossary.state === 'unavailable' || refs.state === 'unavailable' ? 'unavailable' : 'ready'} what="Your glossary and reference pictures" />
          {glossary.state === 'loading' || refs.state === 'loading' ? <p className="know__hint">Reading your pictures…</p>
            : glossary.state === 'unavailable' || refs.state === 'unavailable' ? null : pictures.length === 0 ? (
            <p className="know__hint" data-testid="iws-no-pictures">
              {candidates.length === 0 ? 'No pictures yet: add them to glossary terms or references, or upload one here.' : 'No pictures match.'}
            </p>
          ) : (
            <ul className="iws__pictures">
              {pictures.map((p) => (
                <li key={p.key}>
                  <button
                    type="button"
                    className="iws__picture"
                    draggable
                    onDragStart={(e) => { e.dataTransfer.setData(PICTURE_KEY, p.key); }}
                    onClick={() => takePicture(p)}
                    data-testid="iws-picture"
                    data-picture={p.key}
                  >
                    <ServerImage fileId={p.fileId} alt="" className="iws__thumb" quiet />
                    <span>{p.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="know__hint">Stock picture libraries are not connected yet (D16).</p>
        </section>

        <div className="iws__mid">
          <section className="iws__panel" aria-label="Reference picture">
            <h3 className="iws__title">Reference picture <small>drop one here, upload one, or pick one of yours</small></h3>
            <div
              className={`iws__ref${dragging ? ' is-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const key = e.dataTransfer.getData(PICTURE_KEY);
                const p = key === '' ? undefined : pictures.find((x) => x.key === key);
                if (p !== undefined) { takePicture(p); return; }
                const f = e.dataTransfer.files[0];
                if (f !== undefined) takeBlob(f, f.name);
              }}
              data-testid="iws-ref"
            >
              {refUrl === null ? (
                <label className="iws__upload">
                  <b>+</b>
                  <span>Upload or drop a reference picture</span>
                  <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) takeBlob(f, f.name); }} data-testid="iws-upload" />
                </label>
              ) : (
                <div className="iws__stage">
                  {/* A click drops a numbered marker where it lands; "Add a marker" does the same from the keyboard. */}
                  <img
                    src={refUrl}
                    alt={draft.ref?.name ?? 'Reference'}
                    className="iws__img"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      placeMarker(percent(e.clientX - r.left, r.width), percent(e.clientY - r.top, r.height));
                    }}
                    data-testid="iws-image"
                  />
                  {draft.markers.map((m) => (
                    <span key={m.id} className="iws__pin" style={{ left: `${m.x}%`, top: `${m.y}%` }} data-testid="iws-pin" data-marker={m.id} data-n={m.n}>{m.n}</span>
                  ))}
                </div>
              )}
            </div>
            {refUrl === null ? null : (
              <div className="iws__tools">
                <button type="button" className="button button--ghost button--sm" onClick={() => placeMarker(50, 50)} data-testid="iws-add-marker">Add a marker in the middle</button>
                <label className="button button--ghost button--sm">
                  Replace
                  <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) takeBlob(f, f.name); }} />
                </label>
                <button type="button" className="button button--ghost button--sm" onClick={() => setDraft((d) => ({ ...d, ref: null, markers: [], highest: 0 }))}>Remove the picture</button>
              </div>
            )}
            {draft.markers.length === 0 ? (refUrl === null ? null : <p className="know__hint">Click the picture to drop a numbered marker, then say what should change there.</p>) : (
              <ol className="iws__markers" data-testid="iws-markers">
                {draft.markers.map((m) => (
                  <li key={m.id} data-testid="iws-marker" data-marker={m.id} data-n={m.n}>
                    <i aria-hidden="true">{m.n}</i>
                    <input
                      className="phx__input"
                      aria-label={`What should change at marker ${m.n}`}
                      placeholder="What should change here?"
                      value={m.note}
                      onChange={(e) => setDraft((d) => ({ ...d, markers: d.markers.map((x) => (x.id === m.id ? { ...x, note: e.target.value } : x)) }))}
                      data-testid="iws-marker-note"
                    />
                    <button type="button" className="room__link" onClick={() => setDraft((d) => ({ ...d, markers: d.markers.filter((x) => x.id !== m.id) }))} data-testid="iws-marker-remove">Remove</button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="iws__panel" aria-label="What you want">
            <h3 className="iws__title">What you want</h3>
            <p className="iws__final" data-testid="iws-final">
              {full === '' ? <span className="know__hint">The whole prompt, your words and each marker&rsquo;s note, appears here.</span> : <><b>Whole prompt</b> {full}</>}
            </p>
            <textarea
              className="phx__input"
              rows={3}
              aria-label="Describe the image"
              placeholder="An ivory bandhgala coat with a gold zari collar, 1940s tailoring"
              value={draft.prompt}
              onChange={(e) => setDraft((d) => ({ ...d, prompt: e.target.value }))}
              data-testid="iws-prompt"
            />
            <div className="iws__bar">
              <button type="button" className={`button button--ghost button--sm${listening ? ' is-listening' : ''}`} aria-pressed={listening} disabled={!canListen} onClick={listen} data-testid="iws-mic">
                {listening ? 'Listening… tap to stop' : 'Say it'}
              </button>
              <label className="iws__size"><span>Size</span>
                <select className="phx__input" value={draft.size} onChange={(e) => setDraft((d) => ({ ...d, size: e.target.value }))} data-testid="iws-size">
                  {IMAGE_SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select></label>
              <button type="button" className="button button--primary button--sm" disabled aria-describedby="iws-generate-why" data-testid="iws-generate">Generate</button>
            </div>
            <p id="iws-generate-why" className="know__hint">Not connected yet: no image service is chosen (D13). Save the brief, or download the marked picture and copy the prompt for an illustrator.</p>
            <p className="know__hint">
              {canListen ? VOICE_NOTE : 'Voice typing is not available in this browser.'}
              {voiceProblem === null ? null : <> <span role="alert">{voiceProblem}</span></>}
            </p>
            {problem === null ? null : <p className="tlib__error" role="alert" data-testid="iws-problem">{problem}</p>}
            <div className="iws__tools">
              <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={() => { void save(); }} data-testid="iws-save">{draft.id === null ? 'Save the brief' : 'Save changes'}</button>
              <button type="button" className="button button--ghost button--sm" disabled={refUrl === null} onClick={downloadMarked} data-testid="iws-download">Download the marked picture</button>
              <button type="button" className="button button--ghost button--sm" disabled={full === ''} onClick={copyPrompt}>Copy the prompt</button>
              <button type="button" className="button button--ghost button--sm" onClick={() => setDraft(EMPTY_DRAFT)} data-testid="iws-new">Start a new brief</button>
            </div>
          </section>
        </div>

        <section className="iws__panel iws__briefs" aria-label="Your briefs">
          <h3 className="iws__title">Your briefs</h3>
          {briefs.value.length === 0 ? <p className="know__hint" data-testid="iws-no-briefs">Briefs you save appear here and in your Library.</p> : (
            <ul className="iws__brief-list">
              {briefs.value.map((b) => (
                <li key={b.id} className={`iws__brief${draft.id === b.id ? ' is-open' : ''}`} data-testid="iws-brief" data-brief={b.id}>
                  {b.referenceFileId === '' ? <span className="iws__thumb iws__thumb--none">No picture</span> : <ServerImage fileId={b.referenceFileId} alt="" className="iws__thumb" quiet />}
                  <div>
                    <b>{briefTitle(b)}</b>
                    <small>{b.markers.length} marker{b.markers.length === 1 ? '' : 's'} · {IMAGE_SIZES.find((s) => s.value === b.size)?.label ?? `${b.size} px`}</small>
                  </div>
                  <div className="iws__tools">
                    <button type="button" className="room__link" onClick={() => open(b)} data-testid="iws-brief-open">Open</button>
                    <button type="button" className="room__link" onClick={() => remove(b)} data-testid="iws-brief-remove">Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
