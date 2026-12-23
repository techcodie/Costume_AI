'use client';

/**
 * His tab 02, Add data: write a note or upload a file, tick where it belongs, and see the library. Files are
 * checked here first (kind, then size), then sent as base64 and read on the server: a scan or an empty file comes
 * back "No text found", an old .doc "Unreadable", and the library says so rather than pretending it was searched.
 * The library starts empty, and says what to do. While the switch is on and nothing is searched in the project the
 * corner answers from (the first), the corner is still the members' helper over the guides (the API's
 * assistant/config.ts), and one line beside "Add the app's help guides" says so, from the server's `corner`.
 */
import { useEffect, useRef, useState } from 'react';

import { ASSISTANT_VISIBILITIES, type AssistantAdminState, type AssistantItem, type AssistantItemDetail, type AssistantPlaces, type AssistantVisibility } from '../../../lib/assistant-contract';
import { getJson, type Load } from '../api';
import { Btn, Chip, Empty, Kv, Note } from '../bits';
import { cx, dS, fmt } from '../format';
import { ConfirmBox, Drawer, useLayer } from '../layer';
import {
  ALL, autoTitle, checkFile, cleanedLine, emptyLibraryLine, FILE_MAX_MB, fmtBytes, groupState, KIND_LABEL, LIBRARY_EXTS, menuGroups, mimeOf, NOTE_MAX, PATH, placeName,
  placesSummary, pruneSel, STATUS, toggleMenus,
} from './model';
import { Hb, readBase64, TriBox, type TabProps } from './parts';
import { PicturesEditor } from './PicturesEditor';

const kindOf = (it: AssistantItem): string => (it.source !== null ? 'App guide' : KIND_LABEL[it.kind]);

/** 0247 · his tab 01 "Customer is" and tab 09 "Role-aware": who may be answered from an item. */
const WHO: Readonly<Record<AssistantVisibility, string>> = { everyone: 'Everyone', members: 'Signed-in members', staff: 'Staff only' };
const visibilityOf = (v: string): AssistantVisibility | null => ASSISTANT_VISIBILITIES.find((x) => x === v) ?? null;

/** What the library says about an item just added. */
function addedLine(it: AssistantItem): string {
  if (it.status === 'indexed') return `${it.title}: added, ${fmt(it.passages)} passage${it.passages === 1 ? '' : 's'} to quote. Ask about it in the Chatbot tab.`;
  if (it.status === 'no_text') return `${it.title}: added, but no text was found in it (a scan, or empty). The bot cannot quote it.`;
  return `${it.title}: added, but it could not be read. Save it as .docx or PDF and upload it again.`;
}

export function AddDataTab({ s, write }: TabProps): React.ReactElement {
  const { open, toast } = useLayer();
  const [mode, setMode] = useState<'note' | 'file'>('note');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sel, setSel] = useState<AssistantPlaces>([]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [visibility, setVisibility] = useState<AssistantVisibility>('everyone');
  const picker = useRef<HTMLInputElement | null>(null);

  const project = s.projects.find((p) => p.id === projectId) ?? s.projects[0] ?? null;
  const places = pruneSel(sel, s.menus);
  const all = places.includes(ALL);
  const groups = menuGroups(s.menus);

  const needPlace = (): boolean => {
    if (places.length === 0) { toast('Tick at least one place first'); return false; }
    if (project === null) { toast('Add a project in Settings first'); return false; }
    return true;
  };

  const addNote = async (): Promise<void> => {
    const t = text.trim();
    if (t === '') { toast('Write the note first'); return; }
    if (t.length > NOTE_MAX) { toast('Notes can be up to 20,000 characters'); return; }
    if (!needPlace() || project === null) return;
    setBusy('note');
    const r = await write<AssistantItem>('/items', 'POST', { projectId: project.id, title: title.trim() === '' ? autoTitle(t) : title.trim(), text: t, places, visibility });
    setBusy(null);
    if (r.error !== null) { toast(r.error); return; }
    setText('');
    setTitle('');
    toast(r.value === null ? 'Added. Ask about it in the Chatbot tab.' : addedLine(r.value));
  };

  const takeFiles = async (files: readonly File[]): Promise<void> => {
    if (!needPlace() || project === null) return;
    for (const f of files) {
      const c = checkFile(f, LIBRARY_EXTS, FILE_MAX_MB);
      if (c === 'type') { toast(`${f.name}: only PDF, Word or .txt`); continue; }
      if (c === 'size') { toast(`${f.name} is over 5 MB (${fmtBytes(f.size)})`); continue; }
      setBusy(f.name);
      const data = await readBase64(f);
      if (data === null) { toast(`${f.name} could not be read in this browser`); continue; }
      const r = await write<AssistantItem>('/items/file', 'POST', { projectId: project.id, places, visibility, file: { name: f.name, type: mimeOf(f.name, f.type), data } });
      if (r.error !== null) toast(`${f.name}: ${r.error}`);
      else if (r.value !== null) toast(addedLine(r.value));
    }
    setBusy(null);
  };

  const seeBy = async (it: AssistantItem, v: AssistantVisibility): Promise<void> => {
    const r = await write<AssistantItem>(`/items/${it.id}/visibility`, 'PATCH', { visibility: v });
    toast(r.error ?? `${it.title}: ${WHO[v].toLowerCase()} can be answered from it`);
  };

  const move = async (it: AssistantItem): Promise<void> => {
    if (!needPlace() || project === null) return;
    const r = await write<AssistantItem>(`/items/${it.id}`, 'PATCH', { projectId: project.id, places });
    toast(r.error ?? 'Moved');
  };

  const remove = (it: AssistantItem): void => open(
    <ConfirmBox msg={`Remove “${it.title}” from the library? The bot stops quoting it at once.`} label="Remove"
      onYes={async () => {
        const r = await write(`/items/${it.id}`, 'DELETE');
        if (r.error !== null) return r.error;
        toast('Removed');
        return null;
      }} />,
  );

  const importGuides = async (): Promise<void> => {
    setBusy('guides');
    const r = await write<{ added: number; updated: number }>('/import-guides', 'POST');
    setBusy(null);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was added.'); return; }
    toast(`The app’s help guides: ${fmt(r.value.added)} added, ${fmt(r.value.updated)} brought up to date`);
  };

  const items = s.items.filter((it) => filter === '' || it.places.includes(filter));
  const searchable = s.items.filter((it) => it.status === 'indexed').length;
  const unstocked = emptyLibraryLine(s);
  const projectName = (id: string): string => s.projects.find((p) => p.id === id)?.name ?? '(removed project)';

  return (
    <>
      <Hb n="02" t="Add data" line="Write a note or upload a file, then choose where it belongs" />
      <div className={cx('as-g2')}>
        <div className={cx('card as-t3')} data-card>
          <div className={cx('seg')} role="group" aria-label="Kind of data">
            <button type="button" className={mode === 'note' ? cx('on') : ''} aria-pressed={mode === 'note'} onClick={() => setMode('note')}>Write a note</button>
            <button type="button" className={mode === 'file' ? cx('on') : ''} aria-pressed={mode === 'file'} onClick={() => setMode('file')}>Upload a file</button>
          </div>
          <div hidden={mode !== 'note'} style={{ marginTop: 10 }} data-testid="cms-as-note">
            <input type="text" aria-label="Title" placeholder="Title, e.g. Kurta fit note" value={title} onChange={(e) => setTitle(e.target.value)} style={{ marginBottom: 6 }} data-testid="cms-as-note-title" />
            <textarea aria-label="Note text" placeholder="Write the answer the bot should know, in plain sentences." value={text} rows={7}
              onChange={(e) => setText(e.target.value)} data-testid="cms-as-note-text" />
            <div className={cx('row')} style={{ marginTop: 6, justifyContent: 'space-between' }}>
              <span className={cx('sub')} data-testid="cms-as-note-count">{fmt(text.length)} / 20,000</span>
              <Btn c="vi" onClick={() => void addNote()} disabled={busy !== null} testId="cms-as-note-add">Add note to library</Btn>
            </div>
          </div>
          <div hidden={mode !== 'file'} style={{ marginTop: 10 }} data-testid="cms-as-file">
            <div className={cx(over ? 'as-drop as-over' : 'as-drop')}
              onDragEnter={(e) => { e.preventDefault(); setOver(true); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={(e) => { e.preventDefault(); setOver(false); }}
              onDrop={(e) => { e.preventDefault(); setOver(false); void takeFiles(Array.from(e.dataTransfer.files)); }}>
              <p style={{ margin: '0 0 8px' }}><b>Drop files here</b> or choose them.</p>
              <p className={cx('sub')} style={{ margin: '0 0 10px' }}>PDF, Word (.doc, .docx) or .txt · up to 5 MB each</p>
              <input ref={picker} type="file" multiple accept=".pdf,.doc,.docx,.txt" hidden aria-label="Files to add to the library" data-testid="cms-as-file-input"
                onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void takeFiles(fs); }} />
              <Btn c="vi" onClick={() => picker.current?.click()} disabled={busy !== null} testId="cms-as-file-pick">
                {busy !== null && busy !== 'note' && busy !== 'guides' ? `Reading ${busy}…` : 'Choose files'}
              </Btn>
            </div>
            <p className={cx('sub')} style={{ marginTop: 8 }}>
              Every file is read on the server. A scanned PDF has no text to search, and an old .doc cannot be read: the library says so beside it.
            </p>
          </div>
        </div>

        <div className={cx('card as-t2')} data-card>
          <h3>Where it belongs</h3>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}>Tick each menu whose questions this data should answer. Data for Scene Studio stays in Scene Studio; it never answers Marketplace questions.</p>
          <label className={cx('fl')} htmlFor="cms-as-aproj">Project</label>
          <select id="cms-as-aproj" value={project?.id ?? ''} onChange={(e) => setProjectId(e.target.value)}>
            {s.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className={cx('as-tree')} style={{ marginTop: 8 }} data-testid="cms-as-tree">
            <div className={cx('as-all')}>
              <label><input type="checkbox" className={cx('ck')} checked={all} data-place={ALL} onChange={(e) => setSel(e.target.checked ? [ALL] : [])} /> <b>All places</b></label>
            </div>
            {groups.length === 0 ? <p className={cx('sub')}>No menus yet. Add them in Menus and links.</p> : groups.map((g) => (
              /* A group has no id of its own: it is the words before "›", and nothing is typed in this tree. */
              <div key={g.name}>
                <div className={cx('as-gh')}>
                  <label><TriBox state={groupState(places, g.menus.map((m) => m.id))} disabled={all} group={g.name}
                    onChange={(on) => setSel(toggleMenus(places, g.menus.map((m) => m.id), on))} /> {g.name}</label>
                </div>
                <div className={cx('as-kids')}>
                  {g.menus.map((m) => (
                    <label key={m.id}>
                      <input type="checkbox" className={cx('ck')} checked={places.includes(m.id)} disabled={all} data-place={m.id}
                        onChange={(e) => setSel(toggleMenus(places, [m.id], e.target.checked))} /> {m.leaf}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className={cx('sub')} style={{ marginTop: 8 }} data-testid="cms-as-psum">{placesSummary(places)}</p>
          <label className={cx('fl')} htmlFor="cms-as-avis">Who can see it</label>
          <select id="cms-as-avis" value={visibility} data-testid="cms-as-visibility"
            onChange={(e) => { const v = visibilityOf(e.target.value); if (v !== null) setVisibility(v); }}>
            {ASSISTANT_VISIBILITIES.map((v) => <option key={v} value={v}>{WHO[v]}</option>)}
          </select>
          <p className={cx('sub')} style={{ marginTop: 4 }}>
            {s.website.home
              ? 'Left out of the search for anyone who may not see it, so it never shapes their answer, its source or a suggested menu. Staff are the people this admin lets in.'
              : 'On another website everyone is a visitor, so only items for everyone answer there.'}
          </p>
        </div>
      </div>

      <div className={cx('card')} data-card style={{ marginTop: 14 }} data-testid="cms-as-library">
        <h3>Library <small data-testid="cms-as-lsum">{fmt(s.items.length)} item{s.items.length === 1 ? '' : 's'} · {fmt(searchable)} searchable</small></h3>
        <div className={cx('tbar')}>
          <label className={cx('row')} style={{ gap: 6 }}>Show
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 'auto' }}>
              <option value="">Everything</option>
              <option value={ALL}>All places</option>
              {s.menus.map((m) => <option key={m.id} value={m.id}>{m.path}</option>)}
            </select>
          </label>
          <span className={cx('sub')}>“Move here” gives an item the places ticked above, with no new upload.</span>
          <span className={cx('sp')} />
          {/* The app's guides are about this app: they go to its own website's library, and are offered there alone. */}
          {s.website.home ? <Btn c="g sm" i="book" onClick={() => void importGuides()} disabled={busy !== null} title="Adds the app’s own help pages to the library, marked App guide" testId="cms-as-import-guides">Add the app’s help guides</Btn> : null}
        </div>
        {/* Plain text, no label of its own: what is read aloud is what is on screen. */}
        {unstocked === null ? null : <Note><span data-testid="cms-as-unstocked">{unstocked}</span></Note>}
        <div className={cx('tw as-lib')}>
          <table>
            <thead><tr><th>Item</th><th>Kind</th><th>Places</th><th>Project</th><th>Who can see it</th><th>Status</th><th><span className={cx('as-sr')}>Actions</span></th></tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={7}>
                  <Empty>
                    {s.items.length === 0
                      ? 'Nothing here yet. Write a note or upload a file above: the bot answers only from what is in this library.'
                      : 'Nothing is placed there.'}
                  </Empty>
                </td></tr>
              ) : items.map((it) => {
                const left = cleanedLine(it.cleaned);
                return (
                  <tr key={it.id} data-testid="cms-as-item" data-item={it.id}>
                    <td>
                      <b>{it.title}</b><div className={cx('sub')}>{fmtBytes(it.bytes)}{it.status === 'indexed' ? ` · ${fmt(it.passages)} passage${it.passages === 1 ? '' : 's'}` : ''}</div>
                      {left === null ? null : <div className={cx('sub')} data-testid="cms-as-item-cleaned">{left}</div>}
                    </td>
                    <td>{kindOf(it)}</td>
                    <td>{it.places.map((p) => <span key={p} className={cx('as-chip')}>{placeName(p, s.menus, '(removed menu)')}</span>)}</td>
                    <td>{projectName(it.projectId)}</td>
                    <td>
                      <select aria-label={`Who can see ${it.title}`} value={it.visibility ?? 'everyone'} style={{ width: 'auto' }} data-testid="cms-as-item-visibility"
                        onChange={(e) => { const v = visibilityOf(e.target.value); if (v !== null) void seeBy(it, v); }}>
                        {ASSISTANT_VISIBILITIES.map((v) => <option key={v} value={v}>{WHO[v]}</option>)}
                      </select>
                    </td>
                    <td><Chip t={STATUS[it.status][0]} tone={STATUS[it.status][1]} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <Btn c="g sm" onClick={() => open(<ItemDrawer item={it} s={s} />)} testId="cms-as-item-view">View</Btn>{' '}
                      <Btn c="g sm" onClick={() => void move(it)} testId="cms-as-item-move">Move here</Btn>{' '}
                      <button type="button" className={cx('btn no sm')} aria-label={`Remove ${it.title}`} onClick={() => remove(it)} data-testid="cms-as-item-remove">×</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/** An item's detail: what the server read out of it, which is all the bot can ever quote from it. */
function ItemDrawer({ item, s }: { item: AssistantItem; s: AssistantAdminState }): React.ReactElement {
  const [load, setLoad] = useState<Load<AssistantItemDetail>>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    void getJson<AssistantItemDetail>(`${PATH}/items/${encodeURIComponent(item.id)}`).then((l) => { if (live) setLoad(l); });
    return () => { live = false; };
  }, [item.id]);
  const it = load.state === 'ok' ? load.value : item;
  return (
    <Drawer title={it.title} sub={`${kindOf(it)} · ${STATUS[it.status][0]}`} testId="cms-as-item-drawer">
      <Kv a={[
        ['Kind', kindOf(it)],
        ['Size', fmtBytes(it.bytes)],
        ['Passages', it.status === 'indexed' ? fmt(it.passages) : 'none'],
        ['Project', s.projects.find((p) => p.id === it.projectId)?.name ?? '(removed project)'],
        ['Added', dS(it.createdAt)],
        ['Status', <Chip t={STATUS[it.status][0]} tone={STATUS[it.status][1]} />],
      ]} />
      <p className={cx('as-lab')}>Places</p>
      <div>{it.places.map((p) => <span key={p} className={cx('as-chip')}>{placeName(p, s.menus, '(removed menu)')}</span>)}</div>
      {it.status === 'no_text' ? <Note>No text was found in this file: it is a scan, or empty. The bot cannot quote it.</Note> : null}
      {it.status === 'unreadable' ? <Note>This file could not be read: an old .doc, or text that does not map to letters. Save it as .docx or PDF and upload it again.</Note> : null}
      <p className={cx('as-lab')}>Text the bot can quote</p>
      {load.state === 'loading' ? <Empty>Reading…</Empty> : null}
      {load.state === 'refused' ? <Note>{load.error}</Note> : null}
      {load.state === 'ok' ? (
        load.value.text.trim() === ''
          ? <Empty>No text.</Empty>
          : <div className={cx('as-text')} data-testid="cms-as-item-text">{load.value.text}</div>
      ) : null}
      {/* 0235: pictures go on notes; a file's drawer says where to put them instead. */}
      {/* Keyed by the note, so another note's drawer never starts from this one's draft. */}
      {it.kind === 'note' ? <PicturesEditor key={it.id} itemId={it.id} title={it.title} /> : (
        <>
          <p className={cx('as-lab')}>Pictures</p>
          <p className={cx('sub')} data-testid="cms-as-pics-notes-only">Pictures go on notes. Write a note about this file and add the pictures to it.</p>
        </>
      )}
    </Drawer>
  );
}
