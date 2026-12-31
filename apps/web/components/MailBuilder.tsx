'use client';

/**
 * Send email, as sir's prototype draws it: who it goes to on top, the message in the middle, and Writing, Design,
 * Builder and Form on the right. It opens the person's own Gmail, Outlook or mail app with the message ready, or
 * downloads an .eml draft; this app sends nothing itself. Templates, brand and form are kept in this browser until sign-out (lib/sign-out.ts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  BLOCKS, BLOCK_BAR, DESIGNS, QUESTION_TYPES, TAGS, block, blockHtml, designThumb, emlDraft, formHtml, hasOptions, merge, textToHtml, tidy, wrapDesign, FIRST_BRAND,
  type Brand, type MailForm, type Question, type Recipient,
} from '../lib/mail-builder';
import { READY } from '../lib/mail-templates';
import type { Category, Contact } from '../lib/directory';
import { download, useContacts } from './DirectoryBoard';

const CATS: readonly (readonly [Category, string])[] = [['client', 'Clients'], ['vendor', 'Vendors'], ['own', 'Own contacts']];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Tab = 'write' | 'design' | 'build' | 'form';
interface Saved { id: string; title: string; tag: string; subject: string; body: string }
interface Layout { id: string; name: string; html: string }

const FIRST_FORM: MailForm = {
  title: 'Quick questions', intro: 'Please answer these few questions. It takes under a minute.', to: '', btn: 'Send my answers', radius: 6, style: 'outline', icon: true, pos: 'left',
  qs: [{ id: 'q1', t: 'choice', q: 'Which fabric do you prefer?', opts: 'Cotton\nSilk\nLinen', req: true }, { id: 'q2', t: 'date', q: 'When can you deliver?', opts: '', req: false }],
};

/** A value remembered in this browser. Read after mount, so the server's render and the first one agree. */
function useKept<T>(key: string, start: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(start);
  useEffect(() => {
    try { const raw = window.localStorage.getItem(key); if (raw !== null) setValue(JSON.parse(raw) as T); } catch { /* storage off or unreadable: the default stands */ }
  }, [key]);
  const set = useCallback((v: T) => {
    setValue(v);
    try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or off: kept for this visit only */ }
  }, [key]);
  return [value, set];
}

/** The editor's HTML as a mail app should receive it: no block bars, photo rows as tables. */
function mailHtml(editor: HTMLElement): string {
  const c = editor.cloneNode(true) as HTMLElement;
  c.querySelectorAll('.dirx-bk, .dirx-gx').forEach((x) => x.remove());
  c.querySelectorAll<HTMLElement>('.dirx-gal').forEach((g) => {
    const per = Number(g.dataset['c']) || 2;
    const imgs = [...g.querySelectorAll('img')];
    let rows = '';
    for (let i = 0; i < imgs.length; i += per) {
      rows += `<tr>${Array.from({ length: per }, (_x, j) => { const m = imgs[i + j]; return `<td width="${Math.floor(100 / per)}%" valign="top">${m ? `<img src="${m.src}" style="width:100%;height:auto;display:block;border-radius:4px" alt="">` : ''}</td>`; }).join('')}</tr>`;
    }
    const box = document.createElement('div');
    box.innerHTML = `<table role="presentation" width="100%" cellspacing="0" cellpadding="4" style="border-collapse:collapse;margin:8px 0">${rows}</table>`;
    g.replaceWith(...box.childNodes);
  });
  c.querySelectorAll('[contenteditable], [data-acc], .dirx-blk').forEach((x) => { x.removeAttribute('contenteditable'); x.removeAttribute('data-acc'); x.classList.remove('dirx-blk'); });
  return c.innerHTML;
}

function mailText(editor: HTMLElement): string {
  const c = editor.cloneNode(true) as HTMLElement;
  c.querySelectorAll('.dirx-bk, .dirx-gal').forEach((x) => x.remove());
  c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  c.querySelectorAll('p, div, li, tr, h2').forEach((p) => p.append('\n'));
  return (c.textContent ?? '').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const fileBase64 = (f: File): Promise<string> => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fail(r.error);
  r.readAsDataURL(f);
});

export function MailBuilder({ ids, from }: { ids: readonly string[]; from: Category }): React.ReactElement {
  const { list, failed } = useContacts();
  const [cat, setCat] = useState<Category>(from);
  const [q, setQ] = useState('');
  const [to, setTo] = useState<Recipient[]>([]);
  const [typed, setTyped] = useState('');
  const [subject, setSubject] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('write');
  const [design, setDesign] = useState('');
  const [perRow, setPerRow] = useState(2);
  const [via, setVia] = useState<'gmail' | 'outlook' | 'app' | 'eml'>('gmail');
  const [files, setFiles] = useState<{ id: string; file: File }[]>([]);
  const [draft, setDraft] = useState<Saved | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [many, setMany] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [button, setButton] = useState({ label: '', url: '' });
  const [layoutName, setLayoutName] = useState('');
  const [brand, setBrand] = useKept<Brand>('costume.mail.brand', FIRST_BRAND);
  const [sender, setSender] = useKept<string>('costume.mail.sender', '');
  const [mine, setMine] = useKept<Saved[]>('costume.mail.templates', []);
  const [layouts, setLayouts] = useKept<Layout[]>('costume.mail.layouts', []);
  const [form, setForm] = useKept<MailForm>('costume.mail.form', FIRST_FORM);
  const editor = useRef<HTMLDivElement>(null);
  const attach = useRef<HTMLInputElement>(null);
  const image = useRef<HTMLInputElement>(null);
  const picked = useRef(false);
  const listener = useRef<{ stop: () => void } | null>(null);

  const recipient = (c: Contact): Recipient => ({ name: c.name, email: c.email ?? '', company: c.company || c.name });

  /* The cards "Send email" was pressed on, once the book has arrived. */
  useEffect(() => {
    if (list === null || picked.current) return;
    picked.current = true;
    setTo(list.filter((c) => ids.includes(c.id) && (c.email ?? '') !== '').map(recipient));
  }, [list, ids]);

  const inCat = (list ?? []).filter((c) => c.category === cat);
  const found = inCat.filter((c) => (c.email ?? '') !== '' && `${c.name} ${c.company} ${c.email} ${c.type}`.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = new Set(to.map((r) => r.email.toLowerCase()));
  const toggle = (c: Contact): void => setTo(chosen.has((c.email ?? '').toLowerCase()) ? to.filter((r) => r.email.toLowerCase() !== (c.email ?? '').toLowerCase()) : [...to, recipient(c)]);
  const addTyped = (): void => {
    const v = typed.trim();
    if (!EMAIL.test(v)) { setNote('That does not look like an email address.'); return; }
    if (!chosen.has(v.toLowerCase())) {
      const known = (list ?? []).find((c) => (c.email ?? '').toLowerCase() === v.toLowerCase());
      setTo([...to, known ? recipient(known) : { name: v, email: v, company: '' }]);
    }
    setTyped('');
  };

  /* ── the editor ── */
  const body = (): HTMLDivElement | null => editor.current;
  const setBody = (html: string): void => { const e = body(); if (e) e.innerHTML = html; };
  const format = (command: string): void => { body()?.focus(); document.execCommand(command); };
  /** After the block the cursor is in, or at the end; a line follows so typing can go on. */
  const insert = (html: string): void => {
    const e = body(); if (!e) return;
    const box = document.createElement('div'); box.innerHTML = html;
    const node = box.firstElementChild; if (!node) return;
    let at: Node | null = window.getSelection()?.anchorNode ?? null;
    if (at && e.contains(at) && at !== e) { while (at.parentNode && at.parentNode !== e) at = at.parentNode; (at as ChildNode).after(node); } else e.appendChild(node);
    if (!node.nextSibling) node.insertAdjacentHTML('afterend', '<p><br></p>');
  };
  const addImages = async (chosenFiles: readonly File[]): Promise<void> => {
    const e = body(); if (!e) return;
    for (const file of chosenFiles.filter((f) => f.type.startsWith('image/'))) {
      const fig = `<figure><img src="data:${file.type};base64,${await fileBase64(file)}" alt=""><button type="button" class="dirx-gx" contenteditable="false" data-bk="img" title="Remove">×</button></figure>`;
      const row = e.querySelector('.dirx-gal--on');
      if (row) row.insertAdjacentHTML('beforeend', fig);
      else insert(`<div class="dirx-gal dirx-gal--on" contenteditable="false" data-c="${perRow}" style="--c:${perRow}">${BLOCK_BAR}${fig}</div>`);
    }
  };
  const columns = (n: number): void => {
    setPerRow(n);
    const row = body()?.querySelector<HTMLElement>('.dirx-gal--on');
    if (row) { row.dataset['c'] = String(n); row.style.setProperty('--c', String(n)); }
  };
  const editorClick = (ev: React.MouseEvent): void => {
    const target = ev.target as HTMLElement;
    const action = target.closest<HTMLElement>('[data-bk]')?.dataset['bk'];
    const item = target.closest<HTMLElement>('.dirx-blk, .dirx-gal');
    body()?.querySelectorAll('.dirx-gal--on').forEach((g) => g.classList.remove('dirx-gal--on'));
    if (action === 'img') { const fig = target.closest('figure'); const row = fig?.parentElement; fig?.remove(); if (row && !row.querySelector('figure')) row.remove(); return; }
    if (action === 'del') { item?.remove(); return; }
    if (action === 'up') { if (item?.previousElementSibling) item.parentNode?.insertBefore(item, item.previousElementSibling); return; }
    if (action === 'down') { item?.nextElementSibling?.after(item); return; }
    target.closest('.dirx-gal')?.classList.add('dirx-gal--on');
  };
  const accent = (value: string): void => {
    setBrand({ ...brand, accent: value });
    body()?.querySelectorAll<HTMLElement>('[data-acc]').forEach((n) => {
      if (n.dataset['acc'] === 'bg') n.style.background = value; else if (n.dataset['acc'] === 'color') n.style.color = value; else n.style.borderLeftColor = value;
    });
  };
  const use = (t: { tag: string; subject: string; body: string }): void => {
    const e = body(); if (!e) return;
    setUndo(e.innerHTML);
    const rows = [...e.querySelectorAll('.dirx-gal')].map((g) => g.outerHTML).join('');
    setSubject(t.subject); setTags(t.tag ? [t.tag] : []);
    setBody(textToHtml(t.body.replaceAll('{{brand}}', brand.name || 'our studio')) + rows);
  };
  const tidyUp = (): void => {
    const e = body(); if (!e) return;
    const text = mailText(e);
    if (!text) { setNote('Write or dictate something first.'); return; }
    setUndo(e.innerHTML);
    setBody(textToHtml(tidy(text)) + [...e.querySelectorAll('.dirx-gal, .dirx-blk')].map((g) => g.outerHTML).join(''));
  };
  const dictate = (): void => {
    if (listener.current) { listener.current.stop(); return; }
    interface Heard { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
    interface Recogniser { lang: string; continuous: boolean; onresult: (e: Heard) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void }
    const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
    const Make = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Make) { setNote('Dictation is not available in this browser.'); return; }
    const r = new Make();
    r.lang = 'en-IN'; r.continuous = true;
    r.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const said = ev.results[i];
        if (said?.isFinal) body()?.append(` ${said[0]?.transcript.trim() ?? ''}`);
      }
    };
    r.onerror = () => setNote('Could not hear you. Check the microphone permission.');
    r.onend = () => { listener.current = null; setDictating(false); };
    listener.current = r; setDictating(true); r.start();
  };

  /* ── sending ── */
  const finalHtml = (r: Recipient | null): string => {
    const e = body();
    const inner = merge(e ? mailHtml(e) : '', r, sender, brand.name, true);
    return design ? wrapDesign(design, inner, brand) : inner;
  };
  const copy = async (html: string, text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      return true;
    } catch { return false; }
  };
  const fire = async (people: readonly Recipient[], one: Recipient | null): Promise<void> => {
    const e = body(); if (!e) return;
    const subj = merge(subject, one, sender, brand.name);
    const text = merge(mailText(e), one, sender, brand.name);
    const html = finalHtml(one);
    const addresses = people.map((p) => p.email);
    if (via === 'eml') {
      const attached = await Promise.all(files.map(async (f) => ({ name: f.file.name, type: f.file.type, base64: await fileBase64(f.file) })));
      download('draft.eml', emlDraft(addresses, subj, text, html, attached), 'message/rfc822');
      setNote('Draft downloaded. Open the .eml file to get your message with images and attachments.');
      return;
    }
    const em = encodeURIComponent(addresses.join(','));
    const bcc = people.length > 1;
    const url = via === 'gmail' ? `https://mail.google.com/mail/?view=cm&fs=1&${bcc ? 'bcc' : 'to'}=${em}&su=${encodeURIComponent(subj)}`
      : via === 'outlook' ? `https://outlook.office.com/mail/deeplink/compose?${bcc ? 'bcc' : 'to'}=${em}&subject=${encodeURIComponent(subj)}`
        : `mailto:?${bcc ? 'bcc' : 'to'}=${em}&subject=${encodeURIComponent(subj)}`;
    const rich = design !== '' || files.length > 0 || e.querySelector('.dirx-gal, .dirx-blk, b, strong, i, em, u, ul, ol') !== null;
    const tail = `&body=${encodeURIComponent(text)}`;
    /* A link carries plain text only, and only so much of it; anything richer goes on the clipboard to paste. */
    const inLink = !rich && (url + tail).length <= 1900;
    const copied = inLink ? false : await copy(html, text);
    const full = inLink ? url + tail : url;
    if (via === 'app') window.location.href = full; else window.open(full, '_blank', 'noopener');
    setNote(inLink ? `Opened your mail with ${people.length} recipient${people.length > 1 ? 's' : ''}.`
      : copied ? 'Message copied. In the mail window, click the body and press Ctrl+V (⌘V on a Mac).' : 'Your mail window is open, but the message could not be copied. Use “Download .eml draft” instead.');
  };
  const sendNow = (): void => {
    const e = body();
    if (to.length === 0) { setNote('Add at least one recipient.'); return; }
    if (!subject.trim()) { setNote('Add a subject.'); return; }
    if (!e || (!mailText(e) && !e.querySelector('img, table'))) { setNote('Write the message first.'); return; }
    if (to.length === 1) { void fire(to, to[0] ?? null); return; }
    setMany(true);
  };

  /* ── the form ── */
  const setQuestion = (id: string, patch: Partial<Question>): void => setForm({ ...form, qs: form.qs.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const addQuestion = (t: string): void => {
    const label = QUESTION_TYPES.find((x) => x[0] === t)?.[1] ?? 'Question';
    setForm({ ...form, qs: [...form.qs, { id: crypto.randomUUID(), t, q: t === 'rate' ? 'How would you rate us?' : label, opts: hasOptions(t) ? 'Option 1\nOption 2' : '', req: false }] });
  };
  const moveQuestion = (id: string, by: number): void => {
    const qs = [...form.qs];
    const i = qs.findIndex((x) => x.id === id);
    const a = qs[i], b = qs[i + by];
    if (!a || !b) return;
    qs[i] = b; qs[i + by] = a;
    setForm({ ...form, qs });
  };
  const segment = <V,>(value: V, options: readonly (readonly [V, string])[], set: (v: V) => void): React.ReactElement => (
    <div className="dirx-sgs">{options.map(([v, label]) => <button key={label} type="button" aria-pressed={v === value} onClick={() => set(v)}>{label}</button>)}</div>
  );

  const card = (t: { title: string; tag: string; subject: string; body: string }, key: string, actions: React.ReactNode): React.ReactElement => (
    <article key={key} className="dirx-tpl">
      <p className="dirx-tpl__head"><b>{t.title}</b><em>{t.tag}</em></p>
      <p className="dirx-tpl__subject">Subject: {t.subject.replaceAll('{{brand}}', brand.name || 'our studio')}</p>
      <p className="dirx-tpl__body">{t.body.replaceAll('{{brand}}', brand.name || 'our studio')}</p>
      <div className="dirx__row">{actions}</div>
    </article>
  );
  const btn = 'button button--ghost button--sm';

  return (
    <div className="dirx">
      {failed ? <p role="alert">Your saved contacts could not be loaded.</p> : null}
      <div className="dirx__bar">
        <a className={btn} href={from === 'own' ? '/directory/contacts' : `/directory/${from}s`}>← Back to {from === 'client' ? 'Client Directory' : from === 'vendor' ? 'Vendor Directory' : 'My Contacts'}</a>
        <div className="dirx__chips">
          {CATS.map(([k, label]) => <button key={k} type="button" aria-pressed={cat === k} onClick={() => { setCat(k); setQ(''); }}>{label} ({(list ?? []).filter((c) => c.category === k).length})</button>)}
        </div>
        <input aria-label="Search saved contacts" placeholder="Search saved contacts..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={btn} onClick={() => setTo([...to, ...found.filter((c) => !chosen.has((c.email ?? '').toLowerCase())).map(recipient)])}>Add all with email</button>
      </div>
      <div className="dirx-to">
        <div className="dirx-pick">
          {found.slice(0, 60).map((c) => (
            <button key={c.id} type="button" aria-pressed={chosen.has((c.email ?? '').toLowerCase())} onClick={() => toggle(c)} data-testid="dirx-pick"><b>{c.name}</b><small>{c.email}</small></button>
          ))}
          {list !== null && found.length === 0 ? <span className="dirx__meta">No saved contacts with an email here. Add one in the directory, or type an address below.</span> : null}
        </div>
        <div className="dirx__row">
          <span className="dirx__meta">To</span>
          {to.length === 0 ? <span className="dirx__meta">No one yet. Pick from the saved list above.</span> : null}
          {to.map((r) => <span key={r.email} className="dirx-rc" data-testid="dirx-to">{r.name}<button type="button" aria-label={`Remove ${r.name}`} onClick={() => setTo(to.filter((x) => x.email !== r.email))}>×</button></span>)}
          <input aria-label="Add an email address" placeholder="or type an email and press Enter" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }} />
        </div>
      </div>

      <div className="dirx-mail">
        <div>
          <div className="dirx-subject">
            <label htmlFor="dirx-subject">Subject</label>
            <input id="dirx-subject" placeholder="Write the subject of your email" value={subject} onChange={(e) => setSubject(e.target.value)} />
            <div className="dirx__chips">{TAGS.map((t) => <button key={t} type="button" aria-pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>)}</div>
          </div>
          <div className="dirx__row">
            {([['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['underline', 'U', 'Underline'], ['insertUnorderedList', '☰', 'Bullet list']] as const).map(([c, label, title]) => (
              <button key={c} type="button" className={btn} title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={() => format(c)}>{label}</button>
            ))}
            <button type="button" className={btn} onClick={() => image.current?.click()}>Image</button>
            <span className="dirx__meta">Per row</span>
            {[1, 2, 3, 4].map((n) => <button key={n} type="button" className={btn} aria-pressed={perRow === n} onMouseDown={(e) => e.preventDefault()} onClick={() => columns(n)}>{n}</button>)}
            <button type="button" className={btn} aria-pressed={dictating} onClick={dictate}>{dictating ? 'Stop dictation' : 'Dictate'}</button>
            <button type="button" className="button button--sm" onClick={tidyUp}>Tidy up</button>
            {undo === null ? null : <button type="button" className={btn} onClick={() => { setBody(undo); setUndo(null); }}>Undo</button>}
            <button type="button" className={btn} onClick={() => setPreview(finalHtml(to[0] ?? null))}>Preview</button>
          </div>
          <div
            ref={editor} className="dirx-ed" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Message"
            data-ph="Write, paste images, or tap Dictate and just talk. Use {{name}} and {{company}} to personalise each mail. Blocks from the Builder tab land here."
            onClick={editorClick}
            onPaste={(e) => { const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/')); e.preventDefault(); if (imgs.length) void addImages(imgs); else document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const t = e.dataTransfer.getData('text/plain'); if (t.startsWith('fq:')) addQuestion(t.slice(3)); else void addImages([...e.dataTransfer.files]); }}
          />
          <div className="dirx__row">
            <button type="button" className={btn} onClick={() => attach.current?.click()}>Attach files</button>
            {files.map((f) => <span key={f.id} className="dirx-file">{f.file.name} <small>{Math.max(1, Math.round(f.file.size / 1024))} KB</small><button type="button" aria-label={`Remove ${f.file.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}>×</button></span>)}
            <input ref={attach} type="file" multiple hidden onChange={(e) => { setFiles([...files, ...[...(e.target.files ?? [])].map((file) => ({ id: crypto.randomUUID(), file }))].slice(0, 10)); e.target.value = ''; }} />
            <input ref={image} type="file" accept="image/*" multiple hidden data-testid="dirx-image" onChange={(e) => { void addImages([...(e.target.files ?? [])]); e.target.value = ''; }} />
          </div>
          <div className="dirx-foot">
            <label>Send via
              <select value={via} onChange={(e) => setVia(e.target.value as typeof via)}>
                <option value="gmail">Gmail (browser)</option><option value="outlook">Outlook on the web</option><option value="app">Default mail app</option><option value="eml">Download .eml draft (keeps images and files)</option>
              </select>
            </label>
            <label>Signed as<input value={sender} placeholder="Your name, your studio" onChange={(e) => setSender(e.target.value)} /></label>
            <button type="button" className="button" data-testid="dirx-send" onClick={sendNow}>{to.length > 1 ? `Send to ${to.length}` : 'Send'}</button>
          </div>
          {note ? <p role="status" className="dirx__meta" data-testid="dirx-note">{note}</p> : null}
          <p className="dirx__meta">Gmail and Outlook open with the message copied: click the message body there and paste to keep the design, formatting and images. Plain text goes straight in. Attachments travel only in the .eml draft.</p>
        </div>

        <aside className="dirx-side">
          <div className="dirx-rtabs" role="tablist">
            {([['write', 'Writing'], ['design', 'Design'], ['build', 'Builder'], ['form', 'Form']] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
          </div>

          {tab === 'write' ? (
            <>
              <div className="dirx__row">
                <button type="button" className="button button--sm" onClick={() => setDraft({ id: '', title: '', tag: '', subject: '', body: '' })}>+ Write a template</button>
                <button type="button" className={btn} onClick={() => setDraft({ id: '', title: '', tag: tags[0] ?? '', subject, body: body() ? mailText(body() as HTMLElement) : '' })}>Save current message</button>
              </div>
              {draft === null ? null : (
                <form className="dirx-tpl" onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.title.trim() || !draft.body.trim()) { setNote('A template needs a name and a message.'); return; }
                  setMine(draft.id ? mine.map((t) => (t.id === draft.id ? draft : t)) : [{ ...draft, id: crypto.randomUUID() }, ...mine]);
                  setDraft(null);
                }}>
                  <label>Template name<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
                  <label>Tag<select value={draft.tag} onChange={(e) => setDraft({ ...draft, tag: e.target.value })}><option value="">None</option>{TAGS.map((t) => <option key={t}>{t}</option>)}</select></label>
                  <label>Subject<input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></label>
                  <label>Message. Use {'{{name}}, {{company}}, {{sender}}'}<textarea rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
                  <div className="dirx__row"><button type="button" className={btn} onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="button button--sm">Save template</button></div>
                </form>
              )}
              <p className="dirx__meta">My templates</p>
              {mine.length === 0 ? <p className="dirx__meta">Nothing saved yet. Write a template or save the message you are working on. It stays in this browser until you sign out.</p> : mine.map((t) => card(t, t.id, (
                <>
                  <button type="button" className="button button--sm" onClick={() => use(t)}>Use</button>
                  <button type="button" className={btn} onClick={() => setDraft(t)}>Edit</button>
                  <button type="button" className={btn} onClick={() => setMine(mine.filter((x) => x.id !== t.id))}>Delete</button>
                </>
              )))}
              <p className="dirx__meta">Ready made | {cat === 'own' ? 'own contacts' : `${cat}s`}</p>
              {READY[cat].map(([title, tag, s, b]) => card({ title, tag, subject: s, body: b }, title, (
                <>
                  <button type="button" className="button button--sm" data-testid="dirx-use" onClick={() => use({ tag, subject: s, body: b })}>Use</button>
                  <button type="button" className={btn} onClick={() => setDraft({ id: '', title: `${title} (mine)`, tag, subject: s, body: b })}>Copy to mine</button>
                </>
              )))}
            </>
          ) : null}

          {tab === 'design' ? (
            <>
              <p className="dirx__meta">Pick a design to put your message inside a branded email. Tap it again to remove it.</p>
              <div className="dirx-designs">
                {DESIGNS.map(([id, name, line]) => (
                  <button key={id} type="button" aria-pressed={design === id} onClick={() => setDesign(design === id ? '' : id)} data-testid={`dirx-design-${id}`}>
                    <span><iframe title={`${name} preview`} srcDoc={designThumb(id, brand)} sandbox="" tabIndex={-1} /></span><b>{name}</b><small>{line}</small>
                  </button>
                ))}
              </div>
              <button type="button" className={btn} onClick={() => setPreview(finalHtml(to[0] ?? null))}>Preview full email</button>
              <p className="dirx__meta">Brand on the design</p>
              <label>Name<input value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} /></label>
              <label>Tagline<input value={brand.tag} onChange={(e) => setBrand({ ...brand, tag: e.target.value })} /></label>
              <label>Footer line<input value={brand.foot} onChange={(e) => setBrand({ ...brand, foot: e.target.value })} /></label>
              <label>Accent colour<input type="color" value={brand.accent} onChange={(e) => accent(e.target.value)} /></label>
              <p className="dirx__meta">My layouts</p>
              {layouts.length === 0 ? <p className="dirx__meta">Layouts you save from the Builder tab appear here.</p> : layouts.map((l) => (
                <div key={l.id} className="dirx__row"><b>{l.name}</b>
                  <button type="button" className="button button--sm" onClick={() => { setUndo(body()?.innerHTML ?? ''); setBody(l.html); }}>Use</button>
                  <button type="button" className={btn} onClick={() => setLayouts(layouts.filter((x) => x.id !== l.id))}>Delete</button>
                </div>
              ))}
            </>
          ) : null}

          {tab === 'build' ? (
            <>
              <p className="dirx__meta">Click a block to add it where your cursor is. Hover a block to move it up, down or remove it. Everything inside stays editable.</p>
              <div className="dirx-blocks">
                {BLOCKS.map(([k, label, line]) => <button key={k} type="button" data-testid={`dirx-block-${k}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(block(blockHtml(k, brand, form.to, form.radius)))}>{label}<small>{line}</small></button>)}
                <button type="button" onClick={() => setTab('form')}>Form<small>Ask questions</small></button>
              </div>
              <p className="dirx__meta">Button</p>
              <label>Label<input placeholder="View collection" value={button.label} onChange={(e) => setButton({ ...button, label: e.target.value })} /></label>
              <label>Link<input placeholder="https://" value={button.url} onChange={(e) => setButton({ ...button, url: e.target.value })} /></label>
              <button type="button" className={btn} onClick={() => insert(block(blockHtml('btn', brand, form.to, form.radius, button)))}>Add button</button>
              <p className="dirx__meta">Photos in a row</p>
              <div className="dirx__row">{[1, 2, 3, 4].map((n) => <button key={n} type="button" className={btn} onClick={() => { setPerRow(n); body()?.querySelectorAll('.dirx-gal--on').forEach((g) => g.classList.remove('dirx-gal--on')); image.current?.click(); }}>{n} per row</button>)}</div>
              <p className="dirx__meta">You can also paste or drop photos into the message. Click a photo block, then change Per row above the message.</p>
              <p className="dirx__meta">Save this layout</p>
              <label>Layout name<input value={layoutName} onChange={(e) => setLayoutName(e.target.value)} /></label>
              <button type="button" className="button button--sm" onClick={() => {
                const html = body()?.innerHTML ?? '';
                if (!layoutName.trim() || !html.trim()) { setNote('A layout needs a name and something in the message.'); return; }
                setLayouts([{ id: crypto.randomUUID(), name: layoutName.trim(), html }, ...layouts]); setLayoutName(''); setNote('Layout saved. It is under Design.');
              }}>Save</button>
            </>
          ) : null}

          {tab === 'form' ? (
            <>
              <p className="dirx__meta">Ask your recipients questions. The form goes into the email, and answers come back as a reply to the address below.</p>
              <p className="dirx__meta">Question types</p>
              <div className="dirx-blocks">{QUESTION_TYPES.map(([t, label, icon]) => <button key={t} type="button" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', `fq:${t}`)} onClick={() => addQuestion(t)}>{icon} {label}</button>)}</div>
              <p className="dirx__meta">Your form</p>
              <label>Form title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label>Intro line<input value={form.intro} onChange={(e) => setForm({ ...form, intro: e.target.value })} /></label>
              <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const t = e.dataTransfer.getData('text/plain'); if (t.startsWith('fq:')) addQuestion(t.slice(3)); }}>
                {form.qs.map((x, i) => (
                  <div key={x.id} className="dirx-tpl" data-testid="dirx-question">
                    <div className="dirx__row"><b>Q{i + 1}</b>
                      <select aria-label={`Type of question ${i + 1}`} value={x.t} onChange={(e) => setQuestion(x.id, { t: e.target.value, ...(hasOptions(e.target.value) && !x.opts ? { opts: 'Option 1\nOption 2' } : {}) })}>{QUESTION_TYPES.map(([t, label]) => <option key={t} value={t}>{label}</option>)}</select>
                      <button type="button" className={btn} aria-label="Move up" onClick={() => moveQuestion(x.id, -1)}>↑</button>
                      <button type="button" className={btn} aria-label="Move down" onClick={() => moveQuestion(x.id, 1)}>↓</button>
                      <button type="button" className={btn} aria-label="Remove question" onClick={() => setForm({ ...form, qs: form.qs.filter((y) => y.id !== x.id) })}>×</button>
                    </div>
                    <input aria-label={`Question ${i + 1}`} value={x.q} onChange={(e) => setQuestion(x.id, { q: e.target.value })} />
                    {hasOptions(x.t) ? <textarea aria-label={`Options for question ${i + 1}, one per line`} rows={3} value={x.opts} onChange={(e) => setQuestion(x.id, { opts: e.target.value })} /> : null}
                    <label className="dirx__check"><input type="checkbox" checked={x.req} onChange={(e) => setQuestion(x.id, { req: e.target.checked })} /> Required</label>
                  </div>
                ))}
                <p className="dirx-drop">Drag a question type here, or click one above</p>
              </div>
              <p className="dirx__meta">Roundness</p>
              {segment(form.radius === 0 ? 'sharp' : form.radius <= 6 ? 'slight' : 'round', [['sharp', 'Sharp'], ['slight', 'Slightly'], ['round', 'Round']], (v) => setForm({ ...form, radius: v === 'sharp' ? 0 : v === 'slight' ? 4 : 12 }))}
              <label>Corner radius ({form.radius}px)<input type="range" min={0} max={20} value={form.radius} onChange={(e) => setForm({ ...form, radius: Number(e.target.value) })} /></label>
              <p className="dirx__meta">Style</p>
              {segment<MailForm['style']>(form.style, [['filled', 'Filled'], ['outline', 'Outline'], ['shadow', 'Shadowed']], (style) => setForm({ ...form, style }))}
              <p className="dirx__meta">Show icon</p>
              {segment(form.icon, [[true, 'On'], [false, 'Off']], (icon) => setForm({ ...form, icon }))}
              <p className="dirx__meta">Icon alignment</p>
              {segment<MailForm['pos']>(form.pos, [['left', 'Left'], ['right', 'Right']], (pos) => setForm({ ...form, pos }))}
              <label>Replies come to (your email)<input type="email" placeholder="you@company.com" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value.trim() })} /></label>
              <label>Button text<input value={form.btn} onChange={(e) => setForm({ ...form, btn: e.target.value })} /></label>
              <p className="dirx__meta">Preview</p>
              <div className="dirx-formview" dangerouslySetInnerHTML={{ __html: formHtml(form, brand) }} />
              <div className="dirx__row">
                <button type="button" className="button button--sm" data-testid="dirx-addform" onClick={() => { if (form.qs.length === 0) { setNote('Add at least one question.'); return; } insert(block(formHtml(form, brand))); setNote('Form added to your email. Hover it to move or remove it.'); }}>Add form to email</button>
                <button type="button" className={btn} onClick={() => setForm({ ...form, qs: [] })}>Clear questions</button>
              </div>
              <p className="dirx__meta">Mail apps cannot show live input boxes, so the form appears as styled questions. Recipients tap the button, a reply opens with the questions filled in, and they type their answers.</p>
            </>
          ) : null}
        </aside>
      </div>

      {preview === null && !many ? null : (
        <div className="dirx-modal" role="dialog" aria-modal="true" aria-label={many ? 'Send to several people' : 'Email preview'}>
          <div>
            {many ? (
              <>
                <h4>Send to {to.length} people</h4>
                <p className="dirx__meta">Send one message to everyone (all in BCC), or open a personal copy for each person with their own name filled in.</p>
                <button type="button" className="button button--sm" onClick={() => { setMany(false); void fire(to, null); }}>One email to all (BCC)</button>
                <p className="dirx__meta">Or one by one</p>
                {to.map((r) => <div key={r.email} className="dirx__row"><span>{r.name} <small>{r.email}</small></span><button type="button" className={btn} onClick={() => void fire([r], r)}>Open</button></div>)}
              </>
            ) : <iframe className="dirx-preview" title="Email preview" sandbox="" srcDoc={preview ?? ''} />}
            <button type="button" className={btn} onClick={() => { setPreview(null); setMany(false); }}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
