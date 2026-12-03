'use client';

/**
 * HIS COSTUME AI RESEARCH BOX (sir's 30 November file), every button doing
 * its job. The box gathers the question and what it should be researched from,
 * and hands it all to the Research page (lib/research-request.ts), which
 * searches and answers:
 *
 *   - Dictate: the browser's own speech recognition types into the box; a
 *     browser without one says so.
 *   - Attach (PDF, image, doc, up to 4): each file is kept as the studio's file
 *     and its text read (POST /v1/research/documents); a picture or a scan is
 *     listed as having no text, never described.
 *   - A YouTube link: its title and channel (oEmbed), and whether the studio
 *     keeps a transcript of it that research can cite (GET /v1/research/youtube).
 *   - Web sources: on only where this server has a web-search key; otherwise
 *     it says the web is not switched on here.
 *   - Search books: the studio's own books, on the Research page's shelf.
 *   - Output: PDF report, Word document or image — the Research page marks the
 *     one chosen beside its answer.
 */
import { useEffect, useRef, useState } from 'react';

import { uploadFile } from '../../lib/files';
import type { AttachedDocument, YouTubeState } from '../../lib/research';
import { MAX_ATTACHMENTS, YOUTUBE_RED, researchHref, type ResearchOutput } from '../../lib/research-request';
import { hearingProblem, heard, recognitionCtor, type Recognition } from '../../lib/speech';
import { SV_COLOUR } from '../../lib/studio';
import { ResearchIcon, StudioIcon } from './StudioIcon';

/* His examples for the box's typed placeholder — research questions, nobody's script. */
const TYPED = ['What insignia did Russian generals wear in 1812?', 'Research the wardrobe of a Russian period film', 'Costumes for a 1920s jazz song in a Roman Empire setting', '1920s Indian textile mills and worker clothing', 'How do I age wool fabric naturally?', 'Napoleonic naval officer uniform details', 'Roman Empire gladiator armour and tunics', 'Mughal court dress for a period drama', 'Victorian mourning dress: fabrics and colours', 'Samurai armour layers in the Edo period', 'Bridal outfits at a 1950s Punjab wedding', '1970s Bollywood fashion: fabrics and cuts', 'Medieval peasant clothing: dyes and patterns'];
const TRY = ['Russian period film', '1920s Indian textile mills', 'Roman Empire tunics', 'Napoleonic naval insignia', 'Aging wool fabric naturally', 'Mughal court dress', 'Samurai armour layers'];

/** His typed placeholder: types a question, waits, rubs it out, types the next — every 55 ms, as his file does. */
function useTypedPlaceholder(value: string): string {
  const [ph, setPh] = useState('▍');
  const z = useRef<{ i: number; j: number; w: number; d: boolean } | null>(null);
  useEffect(() => {
    if (value !== '') { setPh('Ask anything. Write as much as you like…'); z.current = null; return undefined; }
    const t = setInterval(() => {
      if (z.current === null) z.current = { i: Math.floor(Math.random() * TYPED.length), j: 0, w: 0, d: false };
      const s = z.current;
      if (s.w > 0) { s.w -= 1; return; }
      const q = TYPED[s.i % TYPED.length] ?? '';
      if (!s.d) {
        s.j += 1;
        setPh(`${q.slice(0, s.j)}▍`);
        if (s.j >= q.length) { s.d = true; s.w = 26; }
      } else {
        s.j -= 2;
        if (s.j <= 0) { s.j = 0; s.d = false; s.i = (s.i + 1) % TYPED.length; s.w = 4; setPh('▍'); } else setPh(`${q.slice(0, s.j)}▍`);
      }
    }, 55);
    return () => clearInterval(t);
  }, [value]);
  return ph;
}

interface BoxCaps { web: { offered: boolean; provider: string | null }; books: { count: number } }

/** A file attached to the question: uploading, read (with what its reading came to), or refused with why. */
type Attached =
  | { key: string; name: string; state: 'adding' }
  | { key: string; name: string; state: 'ready'; doc: AttachedDocument }
  | { key: string; name: string; state: 'failed'; error: string };

type Video = { state: 'none' } | { state: 'checking' } | { state: 'ok'; info: YouTubeState } | { state: 'failed'; message: string };

const ACCEPT = '.pdf,.docx,image/png,image/jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OUTPUTS: readonly { key: ResearchOutput; label: string; icon: 'file' | 'doc2' | 'image'; className: string }[] = [
  { key: 'pdf', label: 'PDF report', icon: 'file', className: 'sv-o' },
  { key: 'word', label: 'Word document', icon: 'doc2', className: 'sv-o' },
  { key: 'image', label: 'Image output', icon: 'image', className: 'sv-o sv-imgo' },
];
const PRESSED: React.CSSProperties = { outline: '2px solid var(--sv-ac)', outlineOffset: -2 };

const readingOf = (d: AttachedDocument): string => (d.textState === 'text'
  ? 'read'
  : d.textState === 'no_text' ? 'no text to read' : 'could not be read');

export function ResearchComposer({ onClose, onRun }: {
  onClose: () => void;
  /** Open the Research page at this address (lib/research-request.ts). */
  onRun: (href: string) => void;
}): React.ReactElement {
  const [q, setQ] = useState('');
  const ph = useTypedPlaceholder(q);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const rec = useRef<Recognition | null>(null);
  const [caps, setCaps] = useState<BoxCaps | null>(null);
  const [files, setFiles] = useState<Attached[]>([]);
  const [link, setLink] = useState('');
  const [video, setVideo] = useState<Video>({ state: 'none' });
  const [web, setWeb] = useState(false);
  const [books, setBooks] = useState(false);
  /* His box starts with PDF marked; it is handed over only once the person picks an output, so a plain question stays a plain question. */
  const [out, setOut] = useState<ResearchOutput>('pdf');
  const [picked, setPicked] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => ta.current?.focus({ preventScroll: true }), 30); return () => clearTimeout(t); }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/research/capabilities', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as BoxCaps | null;
        if (live && r.ok && body !== null) setCaps(body);
      } catch { /* the buttons then say only what they do */ }
    })();
    return () => { live = false; rec.current?.stop(); };
  }, []);

  const dictate = (): void => {
    if (rec.current !== null) { rec.current.stop(); return; }
    const Ctor = recognitionCtor();
    if (Ctor === null) { setNote('Voice typing is not available in this browser.'); return; }
    const r = new Ctor();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => { const said = heard(e); if (said !== '') setQ((v) => `${v} ${said}`.trim()); };
    r.onerror = (e) => { setNote(hearingProblem(e.error)); };
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setNote(null);
    setListening(true);
    r.start();
  };

  const attach = (list: FileList | null): void => {
    if (list === null) return;
    const room = MAX_ATTACHMENTS - files.filter((f) => f.state !== 'failed').length;
    const picked = [...list].slice(0, Math.max(0, room));
    if (list.length > picked.length) setNote(`Attach up to ${MAX_ATTACHMENTS} files to one question.`);
    for (const file of picked) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      setFiles((fs) => [...fs, { key, name: file.name, state: 'adding' }]);
      void (async () => {
        const settle = (next: Attached): void => setFiles((fs) => fs.map((f) => (f.key === key ? next : f)));
        const up = await uploadFile(file, { kind: 'document' });
        if (!up.ok) { settle({ key, name: file.name, state: 'failed', error: up.error }); return; }
        try {
          const r = await fetch('/api/research/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: up.file.id, kind: 'attachment' }) });
          const body = await r.json().catch(() => null) as { document?: AttachedDocument; error?: string } | null;
          settle(r.ok && body?.document !== undefined
            ? { key, name: file.name, state: 'ready', doc: body.document }
            : { key, name: file.name, state: 'failed', error: body?.error ?? 'It could not be read for research.' });
        } catch {
          settle({ key, name: file.name, state: 'failed', error: 'The studio could not be reached.' });
        }
      })();
    }
  };

  const addLink = async (): Promise<void> => {
    const url = link.trim();
    if (url === '') { setNote('Paste a YouTube link first.'); linkInput.current?.focus(); return; }
    setVideo({ state: 'checking' });
    try {
      const r = await fetch(`/api/research/youtube?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
      const body = await r.json().catch(() => null) as (YouTubeState & { error?: string }) | null;
      setVideo(r.ok && body !== null ? { state: 'ok', info: body } : { state: 'failed', message: body?.error ?? 'That link could not be checked.' });
    } catch {
      setVideo({ state: 'failed', message: 'The studio could not be reached.' });
    }
  };

  const toggleWeb = (): void => {
    if (caps !== null && !caps.web.offered) { setNote('Web search is not switched on on this server.'); return; }
    setWeb(!web);
  };

  const run = (): void => {
    if (files.some((f) => f.state === 'adding')) { setNote('Wait for the files to finish reading.'); return; }
    onRun(researchHref({
      q,
      attachments: files.flatMap((f) => (f.state === 'ready' ? [f.doc.id] : [])),
      youtube: video.state === 'ok' ? video.info.url : null,
      books, web, out: picked ? out : null,
    }));
  };

  const kept = files.filter((f) => f.state !== 'failed').length;
  return (
    <div className="sv-cmp sv-cmp2" data-testid="research-composer">
      <div className="sv-prow">
        <div className="sv-pbar">
          <span className="sv-rsi" style={{ background: SV_COLOUR.researchBand }}><ResearchIcon s={20} /></span>
          <textarea ref={ta} className="sv-ta" rows={1} data-typing="" placeholder={ph} value={q} aria-label="Ask Costume AI Research"
            onChange={(e) => setQ(e.target.value)} data-testid="research-box-question"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } }} />
          <button type="button" className={`sv-dict${listening ? ' sv-rec' : ''}`} data-mic="" aria-pressed={listening} onClick={dictate} data-testid="research-dictate">
            <StudioIcon n="mic" s={17} /><span>{listening ? 'Listening…' : 'Dictate'}</span>
          </button>
        </div>
        <span className="sv-pcl">
          <span className="sv-pinhint" data-pinhint="">
            <span className="sv-ph1">Click twice to keep this open</span>
            <span className="sv-ph2">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3z" /></svg>Pinned
            </span>
          </span>
          <button type="button" className="sv-x sv-clz" data-close="" title="Close" onClick={onClose}><StudioIcon n="close" s={14} sw={2.4} />Close</button>
        </span>
      </div>
      <div className="sv-try sv-one">TRY {TRY.map((t) => <button key={t} type="button" onClick={() => { setQ(t); ta.current?.focus(); }}>{t}</button>)}</div>
      <div className="sv-yt">
        <span style={{ color: YOUTUBE_RED }}><StudioIcon n="play" s={14} /></span>
        <input ref={linkInput} placeholder="Paste a YouTube link to research from (interview, documentary, lecture)…" aria-label="YouTube link"
          value={link} onChange={(e) => { setLink(e.target.value); if (video.state !== 'none') setVideo({ state: 'none' }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addLink(); } }} data-testid="research-yt-link" />
        <button type="button" className="sv-go" data-yt="" onClick={() => { void addLink(); }} disabled={video.state === 'checking'} data-testid="research-yt-add">
          {video.state === 'checking' ? 'Checking…' : video.state === 'ok' ? 'Added ✓' : 'Add link'}
        </button>
      </div>
      {video.state === 'ok' ? (
        <div className="sv-rn" data-testid="research-yt-card" data-video={video.info.videoId}>
          ▶ {video.info.title ?? 'YouTube video'}{video.info.author === null ? '' : ` · ${video.info.author}`} — {video.info.transcripts.length > 0
            ? `its transcript (${video.info.transcripts.reduce((n, t) => n + t.lines, 0)} lines) will be searched`
            : 'no transcript of it is kept yet; the Research page offers to start one'}
        </div>
      ) : video.state === 'failed' ? <div className="sv-rn" role="alert" data-testid="research-yt-problem">{video.message}</div> : null}
      <div className="sv-rb">
        <button type="button" data-act="Attach" onClick={() => fileInput.current?.click()} data-testid="research-attach">
          <StudioIcon n="clipn" s={17} /><b>Attach</b><small>{kept === 0 ? `PDF, image, doc, up to ${MAX_ATTACHMENTS}` : `${kept} of ${MAX_ATTACHMENTS} attached`}</small>
        </button>
        <input ref={fileInput} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { attach(e.target.files); e.target.value = ''; }} data-testid="research-attach-input" />
        <button type="button" className="sv-ytb" data-act="YouTube research" onClick={() => linkInput.current?.focus()} data-testid="research-yt-focus">
          <StudioIcon n="play" s={16} /><b>YouTube research</b><small>From a video link</small>
        </button>
        <button type="button" data-act="Web sources" aria-pressed={web} style={web ? PRESSED : undefined} onClick={toggleWeb} data-testid="research-box-web">
          <StudioIcon n="globe" s={17} /><b>Web sources</b>
          <small>{caps === null ? 'Search the web' : !caps.web.offered ? 'Not switched on here' : web ? `On · ${caps.web.provider ?? ''}` : 'Search the web'}</small>
        </button>
        <button type="button" className="sv-bk2" data-act="Search books" aria-pressed={books} style={books ? PRESSED : undefined} onClick={() => setBooks(!books)} data-testid="research-box-books">
          <StudioIcon n="open" s={17} /><b>Search books</b>
          <small>{caps === null ? 'Your books' : caps.books.count === 0 ? 'No books yet' : `${caps.books.count} book${caps.books.count === 1 ? '' : 's'}`}{books ? ' · on' : ''}</small>
        </button>
      </div>
      {files.length === 0 ? null : (
        <div className="sv-rn" data-testid="research-box-files">
          {files.map((f) => (
            <span key={f.key} data-testid="research-box-file" data-state={f.state === 'ready' ? f.doc.textState : f.state} style={{ marginRight: 12, whiteSpace: 'nowrap' }}>
              📎 {f.name} — {f.state === 'adding' ? 'reading…' : f.state === 'ready' ? readingOf(f.doc) : f.error}{' '}
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((fs) => fs.filter((x) => x.key !== f.key))}>✕</button>
            </span>
          ))}
        </div>
      )}
      {note === null ? null : <div className="sv-rn" role="status" data-testid="research-box-note">{note}</div>}
      <div className="sv-outs">
        <span>Output</span>
        {OUTPUTS.map((o) => (
          <button key={o.key} type="button" className={`${o.className}${out === o.key ? ' sv-on' : ''}`} data-out={o.key} aria-pressed={out === o.key}
            onClick={() => { setOut(o.key); setPicked(true); }} data-testid={`research-out-${o.key}`}>
            <StudioIcon n={o.icon} s={15} />{o.label}
          </button>
        ))}
        <button type="button" className="sv-run" data-run="" onClick={run} data-testid="research-composer-run">Research <StudioIcon n="arrowr" s={14} /></button>
      </div>
    </div>
  );
}
