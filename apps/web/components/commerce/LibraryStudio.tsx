'use client';

/**
 * MY LIBRARY — sir's 7 December "My Library" (the top bar's; his `home()`, `folder()` and `folderView()`), in his
 * markup, on the studio's real rows (GET /api/library/overview, /api/library/folders/<key>, 0178's saved items).
 *
 * Every folder is a table the studio already writes, counted there: his 27 folders' invented counts, sizes, file
 * names and "1 min ago" are not drawn. A folder's size is printed only where its table records one; the storage
 * figure is the plan's (org_usage against the plan's limit and any extra the platform team added). Upload puts a
 * PDF, a Word document or a picture into Research uploads, as his does, and anything else into Uploads.
 *
 * In a folder: Open goes to the page that holds the thing (an upload opens the file itself), Share sends it to
 * teammates (Share to team), and only a stored file has a Download. His Saved products, Movie collection planner and
 * Mood boards folders show what was saved there, by the folder the studio named.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { agoWords, sizeWords } from '../../lib/commerce';
import { fileUrl, uploadFile, type FileKind } from '../../lib/files';
import type { StudioIconName } from '../../lib/studio-icons';
import { StudioIcon } from '../studio/StudioIcon';
import { ShareDialog, say, type ShareTarget } from './Dialogs';

interface Folder { key: string; name: string; group: string; icon: string; hint: string; files: number; bytes: number | null; lastUsed: string | null; recent: string[] }
interface Overview { groups: string[]; folders: Folder[]; storage: { usedBytes: number; limitBytes: number; plan: string }; ai: { generated: number; worked: number; transcripts: number; scenes: number; research: number } }
/** `picture`: the file, when the row IS a picture kept as one — it can open in the Image workspace. */
interface Entry { id: string; name: string; source: string; bytes: number | null; at: string | null; href: string | null; picture?: string | null }
type Sort = 'recent' | 'name' | 'size' | 'files';

/** His six folder colours (`PAL`), in his order: app/studio-commerce.css `.sv-lbc0` … `.sv-lbc5`. */
const PAL_CLASSES = 6;
const ICON_NAMES: readonly StudioIconName[] = ['film', 'list', 'mic', 'image', 'spark', 'shirt', 'pinI', 'send', 'notepad', 'plus', 'headset', 'upload', 'file', 'clip', 'ruler', 'layers', 'gem', 'cart', 'bookmark', 'users', 'calc', 'book'];
const iconOf = (n: string): StudioIconName => ICON_NAMES.find((x) => x === n) ?? 'folder';
/** What Research takes (apps/api research-documents RESEARCH_TYPES): the rest goes to Uploads. */
const RESEARCH = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg', 'image/webp'];
const kindOf = (type: string): FileKind => (type.startsWith('image/') ? 'picture' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'document');

async function readJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
  return r !== null && r.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}

export function LibraryStudio({ startFolder }: { startFolder: string | null }): React.ReactElement {
  const [o, setO] = useState<Overview | null | 'unread'>(null);
  const [grp, setGrp] = useState('All');
  const [sort, setSort] = useState<Sort>('recent');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(startFolder);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(async () => { setO((await readJson<Overview>('/api/library/overview')) ?? 'unread'); setNow(Date.now()); }, []);
  useEffect(() => { void load(); }, [load]);
  const go = (key: string | null): void => {
    setOpen(key);
    const u = new URL(window.location.href);
    if (key === null) u.searchParams.delete('folder'); else u.searchParams.set('folder', key);
    window.history.replaceState(null, '', u.toString());
    document.querySelector('.sv-lbp')?.scrollIntoView({ block: 'start' });
  };
  const upload = async (files: FileList | null): Promise<void> => {
    if (files === null || files.length === 0) return;
    setBusy(true);
    let research = 0; let kept = 0; const failed: string[] = [];
    for (const f of [...files]) {
      const up = await uploadFile(f, { kind: kindOf(f.type) });
      if (!up.ok) { failed.push(`${f.name}: ${up.error}`); continue; }
      kept += 1;
      if (RESEARCH.includes(f.type)) {
        const r = await fetch('/api/research/documents', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: up.file.id, kind: 'attachment' }) }).catch(() => null);
        if (r !== null && r.ok) research += 1;
      }
    }
    setBusy(false);
    const others = kept - research;
    say([research > 0 ? `${research} file${research === 1 ? '' : 's'} added to Research uploads` : null, others > 0 ? `${others} to Uploads` : null,
      failed.length > 0 ? `${failed.length} not kept (${failed[0] ?? ''})` : null].filter((x): x is string => x !== null).join(' · ') || 'Nothing was uploaded');
    await load();
  };

  const folders = o === null || o === 'unread' ? [] : o.folders;
  const shown = useMemo(() => {
    let l = folders.slice();
    if (grp !== 'All') l = l.filter((f) => f.group === grp);
    const t = q.trim().toLowerCase();
    if (t !== '') l = l.filter((f) => `${f.name} ${f.recent.join(' ')}`.toLowerCase().includes(t));
    if (sort === 'recent') l.sort((a, b) => (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '') || a.key.localeCompare(b.key));
    if (sort === 'name') l.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'size') l.sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1) || a.key.localeCompare(b.key));
    if (sort === 'files') l.sort((a, b) => b.files - a.files || a.key.localeCompare(b.key));
    return l;
  }, [folders, grp, q, sort]);
  const files = folders.reduce((a, f) => a + f.files, 0);
  const openFolder = folders.find((f) => f.key === open);

  return (
    <div className="sv-abp sv-sup sv-lbp sv-x2 sv-own" data-testid="library-page">
      <div className="sv-sp-head">
        <span className="sv-sp-logo"><StudioIcon n="book" s={26} sw={1.6} /></span>
        <h1 className="sv-sp-title">My Library</h1>
        <Link className="sv-x sv-sp-x" href="/studio/my-space">✕ Close</Link>
      </div>
      <div className="sv-lb-m" data-lb>
        {o === null ? <p className="sv-lb-empty" aria-busy="true">Reading your library…</p>
          : o === 'unread' ? <p className="sv-lb-empty" role="alert" data-testid="library-unread">Your library could not be read just now.</p>
          : open !== null && openFolder !== undefined ? <FolderView folder={openFolder} now={now} onBack={() => go(null)} />
          : (
            <>
              <div className="sv-lb-hd">
                <div><small>Library</small><h1>My Library</h1><p>Everything you have uploaded, downloaded or created in one place.</p></div>
                <div className="sv-lb-act">
                  <label className="sv-lb-s"><StudioIcon n="search" s={15} sw={2} /><input placeholder="Search folders and files…" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search folders and files" data-testid="library-search" /></label>
                  <label className="sv-lb-up" data-testid="library-upload"><StudioIcon n="upload" s={15} sw={2} /> {busy ? 'Uploading…' : 'Upload'}
                    <input type="file" multiple hidden disabled={busy} onChange={(e) => { void upload(e.currentTarget.files); e.currentTarget.value = ''; }} />
                  </label>
                </div>
              </div>
              <div className="sv-lb-syn">
                <div className="sv-lb-st"><b data-testid="library-folders">{folders.length}</b><small>folders</small></div>
                <div className="sv-lb-st"><b data-testid="library-files">{files.toLocaleString('en-IN')}</b><small>sheets (files)</small></div>
                <Storage o={o} />
              </div>
              <div className="sv-lb-ai" data-testid="library-ai">
                <div><StudioIcon n="spark" s={16} sw={2} /><b>{o.ai.generated}</b> images generated by AI</div>
                <div><StudioIcon n="spark" s={16} sw={2} /><b>{o.ai.worked}</b> images worked on by Costume AI</div>
                <div><StudioIcon n="mic" s={16} sw={2} /><b>{o.ai.transcripts}</b> transcriptions</div>
                <div><StudioIcon n="list" s={16} sw={2} /><b>{o.ai.scenes}</b> scenes parsed</div>
                <div><StudioIcon n="file" s={16} sw={2} /><b>{o.ai.research}</b> research reports</div>
              </div>
              <div className="sv-lb-fl">
                <div className="sv-lb-ch">
                  {['All', ...o.groups].map((g) => <button key={g} type="button" className={grp === g ? 'sv-on' : ''} onClick={() => setGrp(g)} data-group={g}>{g}</button>)}
                </div>
                <select value={sort} onChange={(e) => { const v = e.currentTarget.value; setSort(v === 'name' || v === 'size' || v === 'files' ? v : 'recent'); }} aria-label="Sort folders">
                  <option value="recent">Sort: Last used</option><option value="name">Name</option><option value="size">Size</option><option value="files">Most files</option>
                </select>
              </div>
              {shown.length === 0 ? <div className="sv-lb-empty">No folders match your search.</div> : (
                <div className="sv-lb-grid" data-testid="library-grid">
                  {shown.map((f, k) => {
                    const row = Math.floor(k / 6); const col = k % 6;
                    const colour = row % 2 === 1 ? PAL_CLASSES - 1 - col : col;
                    return (
                      <button key={f.key} type="button" className={`sv-lb-f sv-lbc${colour}`} aria-label={`Open ${f.name}`}
                        data-testid="library-folder" data-folder={f.key} onClick={() => go(f.key)}>
                        <i className="sv-lb-tab" /><span className="sv-lb-paper" />
                        <span className="sv-lb-top"><span className="sv-lb-ic"><StudioIcon n={iconOf(f.icon)} s={18} sw={1.7} /></span>
                          <em data-testid="library-folder-count">{f.files.toLocaleString('en-IN')}<small>{f.files === 1 ? 'file' : 'files'}</small></em></span>
                        <b>{f.name}</b>
                        <ul>
                          {/* One line each, ending in "…" in his folder: the whole name on hover. */}
                          {f.files === 0 ? <li title={f.hint}>{f.hint}</li> : f.recent.map((n, i) => <li key={`${f.key}-${String(i)}`} title={n}>{n}</li>)}
                          {f.files > 3 ? <li className="sv-mo">+ {(f.files - 3).toLocaleString('en-IN')} more</li> : null}
                        </ul>
                        <span className="sv-lb-bt"><span className="sv-lb-last" title="Last used"><StudioIcon n="clock" s={12} sw={2} /> {agoWords(f.lastUsed, now)}</span><span>{sizeWords(f.bytes)}</span></span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
      </div>
    </div>
  );
}

/** His storage bar: what the studio holds against its plan, and the four folders that hold most. */
function Storage({ o }: { o: Overview }): React.ReactElement {
  const pct = o.storage.limitBytes > 0 ? Math.min(100, (o.storage.usedBytes / o.storage.limitBytes) * 100) : 0;
  const left = Math.max(0, o.storage.limitBytes - o.storage.usedBytes);
  const top = o.folders.filter((f) => f.bytes !== null && f.bytes > 0).sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)).slice(0, 4);
  return (
    <div className="sv-lb-sp" data-testid="library-storage">
      <div className="sv-lb-spt"><b data-testid="library-used">{sizeWords(o.storage.usedBytes)} used</b><span>of {sizeWords(o.storage.limitBytes)} on {o.storage.plan} · {sizeWords(left)} left</span></div>
      <div className="sv-lb-bar" role="img" aria-label={`${Math.round(pct)}% of the plan's storage used`}><i style={{ width: `${pct}%` }} /></div>
      <div className="sv-lb-lg">{top.map((f, i) => <span key={f.key}><i className={`sv-lbc${(i * 2 + 1) % PAL_CLASSES}`} />{f.name} {sizeWords(f.bytes)}</span>)}</div>
    </div>
  );
}

function FolderView({ folder, now, onBack }: { folder: Folder; now: number; onBack: () => void }): React.ReactElement {
  const [rows, setRows] = useState<Entry[] | null | 'unread'>(null);
  const [src, setSrc] = useState('All');
  const [fq, setFq] = useState('');
  const [grid, setGrid] = useState(false);
  const [share, setShare] = useState<ShareTarget | null>(null);
  useEffect(() => {
    let live = true;
    void readJson<{ files: Entry[] }>(`/api/library/folders/${encodeURIComponent(folder.key)}`).then((b) => { if (live) setRows(b?.files ?? 'unread'); });
    return () => { live = false; };
  }, [folder.key]);
  const list = rows === null || rows === 'unread' ? [] : rows;
  const sources = ['All', ...new Set(list.map((r) => r.source))];
  const shown = list.filter((r) => (src === 'All' || r.source === src) && (fq.trim() === '' || r.name.toLowerCase().includes(fq.trim().toLowerCase())));
  const openRow = async (r: Entry): Promise<void> => {
    if (r.href !== null) { window.location.assign(r.href); return; }
    if (folder.key === 'uploads') {
      const u = await fileUrl(r.id);
      if ('url' in u) window.open(u.url, '_blank', 'noopener'); else say(u.error);
      return;
    }
    say('This is kept in My Library only.');
  };
  const acts = (r: Entry): React.ReactElement => (
    <span className="sv-ac">
      <button type="button" onClick={() => { void openRow(r); }}>Open</button>
      <button type="button" onClick={() => setShare({ title: r.name, subtitle: folder.name, kind: 'My Library', link: r.href ?? `/library?folder=${folder.key}` })}>Share</button>
      {folder.key === 'uploads' ? <button type="button" onClick={() => { void fileUrl(r.id).then((u) => { if ('url' in u) window.open(u.url, '_blank', 'noopener'); else say(u.error); }); }}>Download</button> : null}
      {(r.picture ?? null) === null ? null : <button type="button" onClick={() => window.location.assign(`/image-workspace?picture=${encodeURIComponent(r.picture ?? '')}`)} data-testid="library-open-workspace">Open in Image workspace</button>}
    </span>
  );
  return (
    <div data-testid="library-folder-view" data-folder={folder.key}>
      <div className="sv-lb-bc"><button type="button" onClick={onBack} data-testid="library-back">← My Library</button><span>/ {folder.name}</span></div>
      <div className="sv-lb-fh">
        <span className="sv-lb-ic sv-big"><StudioIcon n={iconOf(folder.icon)} s={26} sw={1.6} /></span>
        <div><h1>{folder.name}</h1><p>{folder.files.toLocaleString('en-IN')} files{folder.bytes === null ? '' : ` · ${sizeWords(folder.bytes)}`} · last used {agoWords(folder.lastUsed, now)}</p></div>
        <div className="sv-lb-act"><label className="sv-lb-s"><StudioIcon n="search" s={15} sw={2} /><input placeholder="Search in this folder…" value={fq} onChange={(e) => setFq(e.currentTarget.value)} aria-label="Search in this folder" /></label></div>
      </div>
      <div className="sv-lb-fv">
        <div className="sv-lb-ch sv-fv">{sources.map((g) => <button key={g} type="button" className={src === g ? 'sv-on' : ''} onClick={() => setSrc(g)}>{g}</button>)}</div>
        <div className="sv-lb-vt" role="group" aria-label="View">
          <button type="button" className={grid ? '' : 'sv-on'} onClick={() => setGrid(false)} title="List view"><StudioIcon n="list" s={16} sw={2} /> List</button>
          <button type="button" className={grid ? 'sv-on' : ''} onClick={() => setGrid(true)} title="Grid view"><StudioIcon n="layers" s={16} sw={2} /> Grid</button>
        </div>
      </div>
      {rows === null ? <p className="sv-lb-empty" aria-busy="true">Reading the folder…</p>
        : rows === 'unread' ? <p className="sv-lb-empty" role="alert">This folder could not be read just now.</p>
        : list.length === 0 ? <div className="sv-lb-empty" data-testid="library-folder-empty">Nothing here yet. {folder.hint}.</div>
        : !grid ? (
          <div className="sv-lb-tb">
            <div className="sv-th"><span>Name</span><span>Source</span><span>Size</span><span>Last used</span><span /></div>
            {shown.map((r) => (
              <div className="sv-tr" key={r.id} data-entry={r.id}>
                <span className="sv-nm"><StudioIcon n="file" s={16} sw={1.7} /><b>{r.name}</b></span>
                <span><em className={`sv-src sv-${r.source}`}>{r.source}</em></span>
                <span>{sizeWords(r.bytes) || '—'}</span>
                <span>{agoWords(r.at, now)}</span>
                {acts(r)}
              </div>
            ))}
            {shown.length === 0 ? <div className="sv-lb-empty">No files match.</div> : null}
          </div>
        ) : (
          <div className="sv-lb-gr">
            {shown.map((r) => (
              <div className="sv-lb-gc" key={r.id} data-entry={r.id}>
                <button type="button" className="sv-lb-gp" onClick={() => { void openRow(r); }} aria-label={`Open ${r.name}`}><span className="sv-lb-dt sv-lg"><b>{(r.name.split('.').pop() ?? 'doc').slice(0, 4).toUpperCase()}</b></span></button>
                <div className="sv-lb-gm"><b title={r.name}>{r.name}</b><span><em className={`sv-src sv-${r.source}`}>{r.source}</em>{sizeWords(r.bytes) === '' ? '' : `${sizeWords(r.bytes)} · `}{agoWords(r.at, now)}</span></div>
                <div className="sv-lb-gh">{acts(r)}</div>
              </div>
            ))}
          </div>
        )}
      {rows !== null && rows !== 'unread' && folder.files > list.length && src === 'All' && fq === '' ? <p className="sv-lb-note">Showing the latest {list.length} of {folder.files.toLocaleString('en-IN')} files.</p> : null}
      {share === null ? null : <ShareDialog target={share} onClose={() => setShare(null)} />}
    </div>
  );
}
