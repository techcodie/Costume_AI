'use client';

/**
 * THE IMAGE WORKSPACE (preview36's "Image workspace"): a reference picture,
 * numbered markers dropped on it with a note each, the words of the image
 * wanted (typed or said), and a size — a brief (lib/image-briefs.ts).
 *
 * GENERATE DRAWS THE BRIEF (Update 5, Prompt 10c): the brief is saved, the
 * marked picture is drawn here — the same drawing "Download the marked
 * picture" makes — and the server sends it with the brief's own words to the
 * image service. The picture is kept for the team, shown under "Generated"
 * with the name of what drew it, and filed in the Library's "Generated images".
 * The header counts this month's pictures; the plan's monthly limit is not set
 * yet, so it is not shown as a number left. 4096 · 4K is shown and disabled:
 * the service draws nothing that large. The brief can still be downloaded and
 * its prompt copied, for an illustrator.
 *
 * The design's library was sample stock pictures from two named stock sites.
 * Here the library is your own pictures, saved for the team — the glossary's
 * pictures and the reference pictures — and any picture can be
 * uploaded or dropped on the reference. The stock sites are not connected.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useStarterTerms } from '../lib/use-starter-terms';
import {
  IMAGE_BRIEFS, IMAGE_SIZES, MAX_MARKERS, NOT_OFFERED, briefTitle, composePrompt, nextMarkerNumber, percent,
  type ImageBrief, type Marker,
} from '../lib/image-briefs';
import { EMPTY_GLOSSARY, KNOWLEDGE_COLLECTIONS, type GlossaryDoc, type Reference } from '../lib/knowledge';
import { newId } from '../lib/new-id';
import { VOICE_NOTE, heard, hearingProblem, recognitionCtor, type Recognition } from '../lib/speech';
import type { UsageAnswer } from '../lib/plans';
import { fileUrl, removeUploadedFile, uploadFile } from '../lib/files';
import { useKeptCollection } from '../lib/use-kept-collection';
import { useKnowledge } from '../lib/use-knowledge';
import { toast } from './Toast';
import { KeptImports } from './KeptImports';
import { RecordNote } from './RecordNote';
import { SectionHead } from './SectionHead';
import { ServerImage } from './ServerMedia';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';
import { ImageWorkspaceLook, lookReviewHref, type ChosenLook, type LookFor } from './ImageWorkspaceLook';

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
/** The marked picture sent to be drawn from is at most this many pixels on its long side. */
const SEND_MAX_SIDE = 1536;

interface Generation { id: string; briefId: string | null; fileId: string; size: string; modelLabel: string; prompt: string; caption: string; createdAt: string }
interface Generations { generations: Generation[]; generatedThisMonth: number; total: number }

type Source = 'mine' | 'pexels' | 'freepik';
interface SourceInfo { key: string; name: string; offered: boolean; why?: string }
interface StockResult { source: 'pexels' | 'freepik'; id: string; title: string; author: string | null; pageUrl: string; previewUrl: string; licence: string }
interface Licence { source: 'pexels' | 'freepik'; pageUrl: string; licenceName: string; licenceUrl: string | null; author: string | null; authorUrl: string | null }
const SOURCE_NAMES: Record<'pexels' | 'freepik', string> = { pexels: 'Pexels', freepik: 'Freepik' };

const dataUrlOf = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('the picture could not be read'));
  reader.readAsDataURL(blob);
});

function cssToken(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v === '' ? fallback : v;
}

export function ImageWorkspace({ orgId, initialPrompt, startPicture = null, lookFor = null }: {
  orgId: string;
  /** A prompt handed over by Costume AI Research's "Image" output (sir's research box): the question asked there. */
  initialPrompt?: string;
  /** A picture from My Library ("Open in Image workspace"): it becomes the reference, ready for markers. */
  startPicture?: string | null;
  /** Opened from a character or one of their looks: generated pictures can be attached to the look (ImageWorkspaceLook). */
  lookFor?: LookFor | null;
}): React.ReactElement {
  const briefs = useKeptCollection<ImageBrief[]>(IMAGE_BRIEFS, null, []);
  const glossary = useKnowledge<GlossaryDoc>(KNOWLEDGE_COLLECTIONS.glossary, EMPTY_GLOSSARY);
  const starter = useStarterTerms();
  const refs = useKnowledge<Reference[]>(KNOWLEDGE_COLLECTIONS.references, []);
  const [draft, setDraft] = useState<Draft>(() => (initialPrompt === undefined ? EMPTY_DRAFT : { ...EMPTY_DRAFT, prompt: initialPrompt }));
  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<(typeof KINDS)[number]>('All');
  const [dragging, setDragging] = useState(false);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<Generations | null | 'unread'>(null);
  /** Update 5, Prompt 11: the plan's image credits left this period (0192: sir's credits, 5 an image). */
  const [plan, setPlan] = useState<{ name: string; left: number } | null | 'unread'>(null);
  const [generating, setGenerating] = useState(false);
  const [generateProblem, setGenerateProblem] = useState<string | null>(null);
  /* Prompt 16e: AI pictures switched off by the platform team say so here, in place of Generate. */
  const features = useFeatures();
  const [source, setSource] = useState<Source>('mine');
  const [sources, setSources] = useState<SourceInfo[] | null>(null);
  const [stockQ, setStockQ] = useState('');
  const [stock, setStock] = useState<{ results: StockResult[]; asked: string } | null>(null);
  const [stockProblem, setStockProblem] = useState<string | null>(null);
  const [stockBusy, setStockBusy] = useState(false);
  const [refLicence, setRefLicence] = useState<Licence | null>(null);
  /** A stock picture copied for a brief not yet saved: removed again if the brief never keeps it. */
  const stockCopy = useRef<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const [look, setLook] = useState<ChosenLook | null>(null);
  /** Per generated picture AND look: 'yes' once attached, or the sentence the server refused with. */
  const [attached, setAttached] = useState<Record<string, 'working' | 'yes' | { problem: string }>>({});
  const ready = briefs.state === 'ready';

  const loadMade = async (): Promise<void> => {
    try {
      const r = await fetch('/api/image-generations', { cache: 'no-store' });
      setMade(r.ok ? await r.json() as Generations : 'unread');
    } catch {
      setMade('unread');
    }
    try {
      const u = await fetch('/api/usage', { cache: 'no-store' });
      const usage = u.ok ? await u.json() as UsageAnswer : null;
      setPlan(usage === null ? 'unread' : { name: usage.plan.name, left: Math.max(0, usage.limits.credits - usage.usage.credits) });
    } catch {
      setPlan('unread');
    }
  };

  useEffect(() => {
    setCanListen(recognitionCtor() !== null);
    void loadMade();
    void fetch('/api/stock/pictures/sources', { cache: 'no-store' })
      .then(async (r) => (r.ok ? (await r.json() as { sources: SourceInfo[] }).sources : []))
      .catch(() => [])
      .then(setSources);
    return () => { rec.current?.stop(); };
  }, []);

  // A reference kept from a stock library carries its licence; read it whenever the reference is a kept file.
  const refFileId = draft.ref?.fileId ?? null;
  useEffect(() => {
    if (refFileId === null) { setRefLicence(null); return undefined; }
    let live = true;
    void fetch(`/api/stock/licences/${encodeURIComponent(refFileId)}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? (await r.json() as { licence: Licence | null }).licence : null))
      .catch(() => null)
      .then((l) => { if (live) setRefLicence(l); });
    return () => { live = false; };
  }, [refFileId]);

  /** A copied stock picture the brief will not keep goes again: it was never this brief's. */
  const discardStockCopy = (): void => {
    if (stockCopy.current !== null) void removeUploadedFile(stockCopy.current);
    stockCopy.current = null;
  };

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
    discardStockCopy();
    setDraft((d) => ({ ...d, ref: { blob, name, fileId: null }, markers: [], highest: 0 }));
  };

  const searchStock = async (): Promise<void> => {
    if (source === 'mine' || stockQ.trim().length < 2) return;
    setStockBusy(true); setStockProblem(null);
    try {
      const r = await fetch(`/api/stock/pictures/search?source=${source}&q=${encodeURIComponent(stockQ.trim())}`, { cache: 'no-store' });
      const body = await r.json().catch(() => null) as { results?: StockResult[]; message?: string; error?: string } | null;
      if (!r.ok) { setStockProblem(body?.message ?? body?.error ?? 'The search did not answer. Try again.'); return; }
      setStock({ results: body?.results ?? [], asked: stockQ.trim() });
    } finally {
      setStockBusy(false);
    }
  };

  /** Copy a stock picture into the studio's files, with its licence, and make it the reference. */
  const pickStock = async (result: StockResult): Promise<void> => {
    setStockBusy(true); setStockProblem(null);
    try {
      const r = await fetch('/api/stock/pictures', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: result.source, id: result.id }),
      });
      const body = await r.json().catch(() => null) as { file?: { id: string }; licence?: Licence; message?: string; error?: string } | null;
      if (!r.ok || body?.file === undefined) { setStockProblem(body?.message ?? body?.error ?? 'That picture was not kept. Try again.'); return; }
      const at = await fileUrl(body.file.id);
      const blob = 'url' in at ? await fetch(at.url).then((res) => (res.ok ? res.blob() : null)).catch(() => null) : null;
      if (blob === null) { setStockProblem('The picture was kept but could not be read; try again.'); return; }
      discardStockCopy();
      stockCopy.current = body.file.id;
      setDraft((d) => ({ ...d, ref: { blob, name: result.title, fileId: body.file?.id ?? null }, markers: [], highest: 0 }));
      setRefLicence(body.licence ?? null);
    } finally {
      setStockBusy(false);
    }
  };
  const takePicture = (p: Picture): void => {
    void (async () => {
      const at = await fileUrl(p.fileId);
      const blob = 'url' in at ? await fetch(at.url).then((r) => (r.ok ? r.blob() : null)).catch(() => null) : null;
      if (blob === null) { toast('That picture could not be read; try again.'); return; }
      takeBlob(blob, p.title);
    })();
  };

  // A picture opened from My Library: taken once, as the reference, when the page opens.
  const startTaken = useRef(false);
  useEffect(() => {
    if (startPicture === null || startTaken.current) return;
    startTaken.current = true;
    takePicture({ key: `start:${startPicture}`, fileId: startPicture, title: 'Picture from My Library', kind: 'References' });
    // takePicture reads only its argument; the effect runs once per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPicture]);

  const attachKey = (g: Generation, l: ChosenLook): string => `${g.id}:${l.costumeId}`;
  const attach = async (g: Generation, l: ChosenLook): Promise<void> => {
    const key = attachKey(g, l);
    setAttached((m) => ({ ...m, [key]: 'working' }));
    const r = await fetch(`/api/look-reviews/costumes/${encodeURIComponent(l.costumeId)}/picture`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: g.fileId }),
    }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { error?: unknown } | null;
    if (r === null || !r.ok) {
      const said = typeof body?.error === 'string' ? body.error : 'The picture was not attached. Try again.';
      setAttached((m) => ({ ...m, [key]: { problem: said } }));
      return;
    }
    setAttached((m) => ({ ...m, [key]: 'yes' }));
    toast(`Attached to ${l.costumeName}. Look review shows it now.`);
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

  /** Save the brief; the id it is saved under, or null when it was not saved (the reason is on the page). */
  const save = async (): Promise<string | null> => {
    if (!ready) return null;
    if (draft.ref === null && draft.prompt.trim() === '') { setProblem('Add a reference picture or describe the image.'); return null; }
    setProblem(null);
    const before = draft.id === null ? undefined : briefs.value.find((b) => b.id === draft.id);
    let fileId = '';
    if (draft.ref !== null) {
      if (draft.ref.fileId !== null) fileId = draft.ref.fileId;
      else {
        const blob = draft.ref.blob;
        const up = await uploadFile(new File([blob], draft.ref.name || 'reference', { type: blob.type }), { kind: 'picture' });
        if (!up.ok) { setProblem(`The picture was not uploaded: ${up.error}`); return null; }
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
      return null;
    }
    // The picture this brief no longer uses was its own copy, so it goes once the brief no longer names it.
    if (before !== undefined && before.referenceFileId !== '' && before.referenceFileId !== fileId) void removeUploadedFile(before.referenceFileId);
    // A stock copy the brief now names is the brief's own.
    if (stockCopy.current === fileId) stockCopy.current = null;
    setDraft((d) => ({ ...d, id: brief.id, ref: d.ref === null ? null : { ...d.ref, fileId: fileId === '' ? null : fileId } }));
    toast('Brief saved for your team.');
    return brief.id;
  };

  const open = (b: ImageBrief): void => {
    discardStockCopy();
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

  /**
   * The reference with its numbered markers drawn on it, as a PNG — what
   * "Download the marked picture" saves and what Generate sends. `maxSide`
   * scales a large picture down for sending; the download keeps its own size.
   */
  const markedPicture = (maxSide: number | null): Promise<Blob | null> => new Promise((resolve) => {
    if (refUrl === null) { resolve(null); return; }
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const scale = maxSide === null ? 1 : Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = canvas.getContext('2d');
      if (g === null) { resolve(null); return; }
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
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
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    };
    img.src = refUrl;
  });

  const downloadMarked = (): void => {
    void markedPicture(null).then((blob) => {
      if (blob === null) { toast('This browser could not make the picture.'); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'image-brief-marked.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
  };

  const sizeOffered = IMAGE_SIZES.find((s) => s.value === draft.size)?.offered ?? false;

  /** Save, draw the marked picture, and ask the server to draw the brief. */
  const generate = async (): Promise<void> => {
    if (generating) return;
    setGenerateProblem(null);
    if (!sizeOffered) { setGenerateProblem(`That size is ${NOT_OFFERED.toLowerCase()}. Choose 2048 px or smaller.`); return; }
    if (full === '') { setGenerateProblem('Describe the image, or write what should change at a marker, before generating.'); return; }
    setGenerating(true);
    try {
      const id = await save();
      if (id === null) return;
      let marked: string | undefined;
      if (refUrl !== null) {
        const blob = await markedPicture(SEND_MAX_SIDE);
        if (blob === null) { setGenerateProblem('This browser could not draw the marked picture.'); return; }
        marked = await dataUrlOf(blob);
      }
      const r = await fetch(`/api/image-briefs/${encodeURIComponent(id)}/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(marked === undefined ? {} : { marked }),
      });
      const body = await r.json().catch(() => null) as { message?: string; error?: string; notice?: string | null } | null;
      if (!r.ok) { setGenerateProblem(body?.message ?? body?.error ?? 'The picture was not made. Try again.'); return; }
      await loadMade();
      toast(body?.notice ?? 'Image generated and saved to your Library.');
    } finally {
      setGenerating(false);
    }
  };

  const downloadMade = async (g: Generation): Promise<void> => {
    const at = await fileUrl(g.fileId);
    if (!('url' in at)) { toast('That picture could not be read; try again.'); return; }
    const blob = await fetch(at.url).then((res) => (res.ok ? res.blob() : null)).catch(() => null);
    if (blob === null) { toast('That picture could not be read; try again.'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `costume-image-${g.size}px-${g.createdAt.slice(0, 10)}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const copyPrompt = (): void => {
    if (navigator.clipboard === undefined) { toast('This browser would not copy it: select the text instead.'); return; }
    navigator.clipboard.writeText(full).then(() => toast('Prompt copied.'), () => toast('This browser would not copy it: select the text instead.'));
  };

  return (
    <div className="iws pvr-iw" data-testid="image-workspace">
      <RecordNote state={briefs.state} what="Image briefs" />
      {briefs.error === null ? null : <p className="prj__note" role="alert" data-testid="iws-save-error">Not saved: {briefs.error}</p>}
      <KeptImports orgId={orgId} collection={IMAGE_BRIEFS} onMoved={briefs.reload} />
      {lookFor === null ? null : <ImageWorkspaceLook target={lookFor} chosen={look} onChoose={setLook} />}
      {/* preview36's u-head: its line, the plan's image credits left at the right (`.iw-cred`). No title: the page's head
          line already says Image workspace (named once, the client, 20 December). */}
      <SectionHead
        line="Pick or upload a reference, drop markers, describe what you want — or just dictate it — and generate."
        aside={(
          <div className="iws__cred" data-testid="iws-credits">
            {plan === null ? <small>Reading…</small>
              : plan === 'unread' ? <small>The plan&rsquo;s image credits could not be read</small>
                : <><b data-testid="iws-credits-count">{plan.left.toLocaleString('en-IN')}</b><small>image credits left on {plan.name}</small></>}
          </div>
        )}
        testid="iws-head"
      />
      <div className="iws__wrap">
        <section className="iws__panel iws__lib" aria-label="Image library">
          <h3 className="iws__title">Image library</h3>
          <div className="ask__chips" role="group" aria-label="Where pictures come from" data-testid="iws-sources">
            <button type="button" className={`ask__chip${source === 'mine' ? ' is-on' : ''}`} aria-pressed={source === 'mine'} onClick={() => setSource('mine')} data-testid="iws-source" data-source="mine">Your pictures</button>
            {(sources ?? []).map((s) => {
              const key = s.key === 'pexels' || s.key === 'freepik' ? s.key : null;
              return (
                <button key={s.key} type="button" className={`ask__chip${source === key ? ' is-on' : ''}`} aria-pressed={source === key}
                  disabled={!s.offered || key === null} title={s.offered ? undefined : s.why ?? 'Not set up on this server'}
                  onClick={() => { if (key !== null) { setSource(key); setStock(null); setStockProblem(null); } }} data-testid="iws-source" data-source={s.key}>
                  {s.name}{s.offered ? '' : ` — ${s.why ?? 'not set up'}`}
                </button>
              );
            })}
          </div>
          {source === 'mine' ? (
            <>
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
            </>
          ) : (
            <div className="iws__stock" data-testid="iws-stock">
              <form className="iws__stock-bar" onSubmit={(e) => { e.preventDefault(); void searchStock(); }}>
                <input className="phx__input" aria-label={`Search ${SOURCE_NAMES[source]}`} placeholder={`Search ${SOURCE_NAMES[source]}…`} value={stockQ}
                  onChange={(e) => setStockQ(e.target.value)} data-testid="iws-stock-q" />
                <button type="submit" className="button button--ghost button--sm" disabled={stockBusy || stockQ.trim().length < 2} data-testid="iws-stock-search">Search</button>
              </form>
              {stockProblem === null ? null : <p className="tlib__error" role="alert" data-testid="iws-stock-problem">{stockProblem}</p>}
              {stock === null ? <p className="know__hint">Pictures from {SOURCE_NAMES[source]}, kept for your team with their licence when you pick one.</p>
                : stock.results.length === 0 ? <p className="know__hint" data-testid="iws-stock-none">{SOURCE_NAMES[source]} has nothing for &ldquo;{stock.asked}&rdquo;.</p> : (
                  <ul className="iws__pictures">
                    {stock.results.map((r) => (
                      <li key={`${r.source}:${r.id}`}>
                        <button type="button" className="iws__picture" disabled={stockBusy} onClick={() => { void pickStock(r); }} data-testid="iws-stock-result" data-stock={`${r.source}:${r.id}`}>
                          <img src={r.previewUrl} alt="" className="iws__thumb" referrerPolicy="no-referrer" loading="lazy" />
                          <span>{r.title}</span>
                          <small>{r.author === null ? r.licence : `${r.author} · ${r.licence}`}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )}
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
            {refUrl === null || refLicence === null ? null : (
              <p className="know__hint" data-testid="iws-ref-licence">
                {refLicence.author === null ? `From ${SOURCE_NAMES[refLicence.source]}` : <>Photo by {refLicence.authorUrl === null ? refLicence.author : <a href={refLicence.authorUrl} target="_blank" rel="noopener noreferrer">{refLicence.author}</a>} on {SOURCE_NAMES[refLicence.source]}</>}
                {' · '}{refLicence.licenceUrl === null ? refLicence.licenceName : <a href={refLicence.licenceUrl} target="_blank" rel="noopener noreferrer">{refLicence.licenceName}</a>}
                {' · '}<a href={refLicence.pageUrl} target="_blank" rel="noopener noreferrer">Its page ↗</a>
              </p>
            )}
            {refUrl === null ? null : (
              <div className="iws__tools">
                <button type="button" className="button button--ghost button--sm" onClick={() => placeMarker(50, 50)} data-testid="iws-add-marker">Add a marker in the middle</button>
                <label className="button button--ghost button--sm">
                  Replace
                  <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) takeBlob(f, f.name); }} />
                </label>
                <button type="button" className="button button--ghost button--sm" onClick={() => { discardStockCopy(); setDraft((d) => ({ ...d, ref: null, markers: [], highest: 0 })); }}>Remove the picture</button>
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
                  {IMAGE_SIZES.map((s) => (
                    <option key={s.value} value={s.value} disabled={!s.offered} data-testid="iws-size-option" data-size={s.value}>
                      {s.label}{s.offered ? '' : ` — ${NOT_OFFERED}`}
                    </option>
                  ))}
                </select></label>
              {isOff(features, 'aiImages') ? <FeatureOff feature="aiImages" /> : (
              <button type="button" className="button button--primary button--sm" disabled={!ready || generating || !sizeOffered || full === ''}
                onClick={() => { void generate(); }} data-testid="iws-generate">
                {generating ? 'Generating…' : 'Generate ✦'}
              </button>
              )}
            </div>
            {sizeOffered ? null : (
              <p className="know__hint" data-testid="iws-size-not-offered">
                {IMAGE_SIZES.find((s) => s.value === draft.size)?.label ?? `${draft.size} px`}: {NOT_OFFERED}. A brief can keep it as the size wanted; choose 2048 px or smaller to generate.
              </p>
            )}
            {generateProblem === null ? null : <p className="tlib__error" role="alert" data-testid="iws-generate-problem">{generateProblem}</p>}
            <p className="know__hint">
              {canListen ? VOICE_NOTE : 'Voice typing is not available in this browser.'}
              {voiceProblem === null ? null : <> <span role="alert">{voiceProblem}</span></>}
            </p>
            {problem === null ? null : <p className="tlib__error" role="alert" data-testid="iws-problem">{problem}</p>}
            <div className="iws__tools">
              <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={() => { void save(); }} data-testid="iws-save">{draft.id === null ? 'Save the brief' : 'Save changes'}</button>
              <button type="button" className="button button--ghost button--sm" disabled={refUrl === null} onClick={downloadMarked} data-testid="iws-download">Download the marked picture</button>
              <button type="button" className="button button--ghost button--sm" disabled={full === ''} onClick={copyPrompt}>Copy the prompt</button>
              <button type="button" className="button button--ghost button--sm" onClick={() => { discardStockCopy(); setDraft(EMPTY_DRAFT); }} data-testid="iws-new">Start a new brief</button>
            </div>
          </section>
        </div>

        <section className="iws__panel iws__out" aria-label="Generated" id="generated" data-testid="iws-generated">
          <h3 className="iws__title">Generated</h3>
          {made === null ? <p className="know__hint">Reading…</p>
            : made === 'unread' ? <p className="prj__note" role="alert" data-testid="iws-generated-unread">Generated pictures could not be read. Refresh to try again.</p>
              : made.generations.length === 0 ? <p className="know__hint" data-testid="iws-generated-empty">Your generated images appear here and in Library › Generated images.</p> : (
                <ul className="iws__gen">
                  {made.generations.map((g) => (
                    <li key={g.id} className="iws__g" data-testid="iws-generation" data-generation={g.id}>
                      <ServerImage fileId={g.fileId} alt={`Generated from: ${g.caption.slice(0, 80)}`} className="iws__gen-img" />
                      <small>{g.caption.slice(0, 46) || 'Untitled'} · {g.size} px</small>
                      <small className="know__hint" data-testid="iws-generation-by">Drawn by {g.modelLabel}</small>
                      <button type="button" className="button button--ghost button--sm" onClick={() => { void downloadMade(g); }} data-testid="iws-generation-download">Download ⬇</button>
                      {look === null ? null : (() => {
                        const state = attached[attachKey(g, look)];
                        return state === 'yes' ? (
                          <small data-testid="iws-generation-attached">Attached to {look.costumeName} · <Link href={lookReviewHref(look)}>Open in Look review</Link></small>
                        ) : (
                          <>
                            <button type="button" className="button button--sm" disabled={state === 'working'} onClick={() => { void attach(g, look); }} data-testid="iws-generation-attach">
                              {state === 'working' ? 'Attaching…' : `Attach to ${look.costumeName}`}
                            </button>
                            {state !== undefined && state !== 'working' ? <small className="prj__note" role="alert" data-testid="iws-generation-attach-problem">{state.problem}</small> : null}
                          </>
                        );
                      })()}
                    </li>
                  ))}
                </ul>
              )}
        </section>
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
