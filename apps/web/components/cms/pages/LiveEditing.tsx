'use client';

/**
 * SIR'S LIVE EDITING (Costume CMS, 14 December: VIEWS.live, lvMap), at
 * /admin/live?page=<id>: his sitemap on the left, the page as visitors see it
 * on the right, at Desktop, Tablet (820 px) or Mobile (390 px), and every word
 * on it a place to type (components/site/LiveBlocks.tsx).
 *
 * His bar: the page's title and address, the screen sizes, Unsaved changes or
 * the page's status, Undo, Discard, Save draft, Publish, and Form editor. His
 * sitemap groups the pages by the menu that opens them: Top menu, Side menu,
 * Utility links, then the pages no menu opens, then Content pages.
 *
 * Where it departs from his file: only words are changed here. His in-place
 * picture replacing, his hover controls to move, copy or delete a block, his
 * formatting bar, and his "+ Page" and "build" for a menu item with no page
 * are the Page designer's, the Form editor's and Menus and pages' jobs, each
 * of which already does them; his sitemap's list of a page's sections is not
 * drawn.
 *
 * SIR'S DESIGNED PAGES (0228): the Home page, About us and Innovations are
 * drawn by the app in his own design, so a block page standing in for them
 * would be a different page. For those, the right-hand side is the page itself
 * in a frame (`<path>?words=edit`), and its texts are the places to type
 * (components/site/Words.tsx); the bar here drives it by message. Saving keeps
 * the design and changes only its words.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

import { CODED_PAGE_OF, asBlocks, asTheme, themeStyle, type Block } from '../../../lib/site-blocks';
import { asWords, designedHref, designedPageOf, type DesignedPage, type WordsMessage } from '../../../lib/site-words';
import { CmsBlocks, type SiteRecords } from '../../site/CmsBlocks';
import { changesLine, holdStill, useLive } from '../../site/LiveBlocks';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Note } from '../bits';
import { cx } from '../format';
import { ConfirmBox, useLayer } from '../layer';

interface MapPage { id: string; title: string; slug: string; status: string; kind: string; menu: 'top' | 'side' | 'utility' | null; label: string | null; shown: boolean | null }
interface PageFull { id: string; title: string; slug: string; status: string; theme: unknown; blocks: unknown }
type Dev = 'd' | 't' | 'm';

const GROUPS: [string, (p: MapPage) => boolean][] = [
  ['Top menu', (p) => p.menu === 'top'],
  ['Side menu', (p) => p.menu === 'side'],
  ['Utility links', (p) => p.menu === 'utility'],
  ['Other pages', (p) => p.menu === null && p.kind === 'page'],
  ['Content pages', (p) => p.menu === null && p.kind !== 'page'],
];

export function LiveEditing({ initialPage, records }: { initialPage: string | null; records: SiteRecords }): React.ReactElement {
  const router = useRouter();
  const { open } = useLayer();
  const [map, reloadMap] = useRead<{ pages: MapPage[] }>('/api/admin/cms/live/pages');
  const [id, setId] = useState<string | null>(initialPage);
  const [q, setQ] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (id !== null || map.state !== 'ok') return;
    setId(map.value.pages.find((p) => p.title === 'About us')?.id ?? map.value.pages[0]?.id ?? null);
  }, [id, map]);

  if (map.state === 'loading') return <Empty>Reading the sitemap…</Empty>;
  if (map.state === 'refused') return <div className={cx('card')}><Note>{map.error}</Note></div>;
  const pages = map.value.pages;

  const go = (next: string): void => {
    const move = (): void => { setDirty(false); setId(next); router.replace(`/admin/live?page=${encodeURIComponent(next)}`, { scroll: false }); };
    if (!dirty) { move(); return; }
    open(<ConfirmBox msg="Your changes on this page are not saved. Open the other page without them?" label="Open without saving" onYes={async () => { move(); return null; }} />);
  };
  const ql = q.trim().toLowerCase();
  const shown = pages.filter((p) => ql === '' || p.title.toLowerCase().includes(ql) || p.slug.toLowerCase().includes(ql));
  const live = pages.filter((p) => p.status === 'Published' || designedPageOf(p.slug) !== null).length;

  return (
    <div className={cx('lv-wrap')} data-testid="lv">
      <aside className={cx('lv-map')} aria-label="Sitemap">
        <div className={cx('row')} style={{ marginBottom: 6 }}>
          <b style={{ font: '700 13px var(--cms-fh)', letterSpacing: '.06em', textTransform: 'uppercase' }}>Sitemap</b>
        </div>
        <input type="text" className={cx('in')} placeholder="Find a page" aria-label="Find a page" value={q} onChange={(e) => setQ(e.target.value)} data-testid="lv-q" />
        <div className={cx('sub')} style={{ margin: '6px 4px 4px' }} data-testid="lv-count">{`${pages.length} pages, ${live} published`}</div>
        {GROUPS.map(([g, inGroup]) => {
          const list = shown.filter(inGroup);
          if (list.length === 0) return null;
          return (
            <div key={g}>
              <h4 className={cx('sm-h')}>{g}</h4>
              {list.map((p) => (
                <button key={p.id} type="button" className={cx(p.id === id ? 'sm-n on' : 'sm-n')} aria-current={p.id === id ? 'page' : undefined}
                  onClick={() => go(p.id)} data-testid="lv-page" data-page={p.id}>
                  {/* A designed page is on the site whatever its CMS status: the app draws it. */}
                  <i className={cx(p.status === 'Published' || designedPageOf(p.slug) !== null ? 'sm-d ok' : 'sm-d dr')} aria-hidden="true" />
                  <span>{p.label ?? p.title}{p.shown === false ? ' (hidden)' : ''}</span>
                </button>
              ))}
            </div>
          );
        })}
        {shown.length === 0 ? <p className={cx('sub')} style={{ padding: 8 }}>No page matches.</p> : null}
      </aside>
      <div style={{ minWidth: 0 }}>
        {id === null ? <Empty>There are no CMS pages yet. Add one in Menus and pages or Content pages.</Empty>
          : <LivePane key={id} id={id} records={records} onDirty={setDirty} onSaved={reloadMap} />}
      </div>
    </div>
  );
}

function LivePane({ id, records, onDirty, onSaved }: { id: string; records: SiteRecords; onDirty: (d: boolean) => void; onSaved: () => void }): React.ReactElement {
  const [load, reload] = useRead<PageFull>(`/api/admin/cms/live/pages/${encodeURIComponent(id)}`);
  if (load.state === 'loading') return <Empty>Opening the page…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const designed = designedPageOf(load.value.slug);
  if (designed !== null) return <DesignedLive title={load.value.title} designed={designed} onDirty={onDirty} onSaved={onSaved} />;
  return <LiveSite page={load.value} start={asBlocks(load.value.blocks)} records={records} onDirty={onDirty} onSaved={() => { onSaved(); reload(); }} />;
}

function LiveSite({ page, start, records, onDirty, onSaved }: {
  page: PageFull; start: Block[]; records: SiteRecords; onDirty: (d: boolean) => void; onSaved: () => void;
}): React.ReactElement {
  const { toast } = useLayer();
  const live = useLive(start);
  const [dev, setDev] = useState<Dev>('d');
  const [status, setStatus] = useState(page.status);
  const [busy, setBusy] = useState(false);
  const changed = live.changes > 0;
  useEffect(() => { onDirty(changed); }, [changed, onDirty]);

  const save = async (to: 'Published' | 'Draft'): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/admin/cms/live/pages/${encodeURIComponent(page.id)}`, 'PUT', { blocks: live.blocks, status: to });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    live.saved();
    setStatus(to);
    toast(to === 'Published' ? 'Published. Live on the site' : 'Saved as draft');
    onSaved();
  };
  return (
    <>
      <div className={cx('lv-top')}>
        <div className={cx('lv-row')}>
          <b style={{ font: '700 16px var(--cms-fh)', letterSpacing: '.05em', textTransform: 'uppercase' }} data-testid="lv-title">{page.title}</b>
          <small className={cx('sub')}>{page.slug}</small>
          <div className={cx('seg')} role="group" aria-label="Screen size">
            {([['d', 'Desktop'], ['t', 'Tablet'], ['m', 'Mobile']] as const).map(([k, name]) => (
              <button key={k} type="button" className={dev === k ? cx('on') : undefined} aria-pressed={dev === k} onClick={() => setDev(k)} data-testid={`lv-dev-${k}`}>{name}</button>
            ))}
          </div>
          <span className={cx('sp')} />
          <span data-testid="lv-state">{changed ? <Chip t={changesLine(live.changes)} tone="a" /> : <Chip t={status} />}</span>
          <Btn c="g sm" onClick={live.undo} disabled={!live.canUndo} testId="lv-undo">Undo</Btn>
          <Btn c="g sm" onClick={live.discard} disabled={!changed} testId="lv-discard">Discard</Btn>
          <Btn c="g sm" onClick={() => void save('Draft')} disabled={busy} testId="lv-draft">Save draft</Btn>
          <Btn c="vi sm" onClick={() => void save('Published')} disabled={busy} testId="lv-publish">Publish</Btn>
          <Link className={cx('btn g sm')} href={`/admin/pages/${page.id}`} data-testid="lv-form">Form editor</Link>
        </div>
      </div>
      <p className={cx('lv-hint')}>Click any text and type. Pictures, and adding, moving or removing sections, are changed in the Page designer; formatted text in the Form editor.</p>
      <BlockPageWhere page={page} status={status} />
      <div className={cx('lv-stage')}>
        <div className={cx(`lv-site lv-${dev}`)} data-testid="lv-site" data-dev={dev} onClickCapture={holdStill}>
          <div className={cx('pepv')} data-look="" style={themeStyle(asTheme(page.theme)) as CSSProperties}>
            {live.keyed.length === 0 ? <Empty>This page has no sections yet. Add them in the Page designer.</Empty>
              : <CmsBlocks blocks={live.keyed} site records={records} edit={live.edit} />}
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * Where a block page shows on the site, said above it: it is not one of the pages the app draws (those open as
 * themselves), so it is either the text of a coded page (the legal pages) or a page of its own at /p/<address>,
 * which the site links to only once a menu does. Without this, its starter words read as the site's own page.
 */
function BlockPageWhere({ page, status }: { page: PageFull; status: string }): React.ReactElement {
  const slug = page.slug.replace(/^\//, '');
  const coded = CODED_PAGE_OF[slug];
  return (
    <div className={cx('card')} data-testid="lv-where" data-where={coded === undefined ? 'own' : 'coded'}>
      <Note>{coded === undefined
        ? `The site has no page of its own for ${page.title}. This page is written here: once published it is at /p/${slug}, and visitors find it when a menu links to it (Site ▸ Menus and pages).${status === 'Published' ? ' It is published.' : ''}`
        : `These are the words of ${coded} on the site. Until this page is published, ${coded} says it is being prepared.${status === 'Published' ? ' It is published.' : ''}`}</Note>
    </div>
  );
}

interface StoredWords { words: unknown; draft: unknown; publishedAt: string | null }
interface FrameState { changes: number; canUndo: boolean; texts: number; orphans: number }

/**
 * A designed page: the page itself, in a frame, its texts places to type. What the frame says arrives as messages
 * (lib/site-words.ts WordsMessage), from this origin and from this frame only.
 */
function DesignedLive({ title, designed, onDirty, onSaved }: {
  title: string; designed: DesignedPage; onDirty: (d: boolean) => void; onSaved: () => void;
}): React.ReactElement {
  const { toast } = useLayer();
  const frame = useRef<HTMLIFrameElement>(null);
  const [stored, reloadStored] = useRead<StoredWords>(`/api/admin/cms/live/words/${encodeURIComponent(designed.key)}`);
  const [dev, setDev] = useState<Dev>('d');
  const [state, setState] = useState<FrameState | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef<'Published' | 'Draft' | null>(null);
  const changed = (state?.changes ?? 0) > 0;
  useEffect(() => { onDirty(changed); }, [changed, onDirty]);

  const tell = useCallback((m: WordsMessage): void => {
    frame.current?.contentWindow?.postMessage(m, window.location.origin);
  }, []);

  const store = useCallback(async (to: 'Published' | 'Draft', words: Record<string, string>): Promise<void> => {
    const r = await send(`/api/admin/cms/live/words/${encodeURIComponent(designed.key)}`, 'PUT', { words, status: to });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    tell({ type: 'cms-words:saved', words });
    toast(to === 'Published' ? 'Published. Live on the site' : 'Saved as draft');
    reloadStored();
    onSaved();
  }, [designed.key, tell, toast, reloadStored, onSaved]);

  useEffect(() => {
    const onMessage = (e: MessageEvent): void => {
      if (e.origin !== window.location.origin || e.source === null || e.source !== frame.current?.contentWindow) return;
      const m = e.data as WordsMessage | null;
      if (m === null || typeof m !== 'object' || !('page' in m) || m.page !== designed.key) return;
      if (m.type === 'cms-words:state') {
        setUnavailable(null);
        setState({ changes: m.changes, canUndo: m.canUndo, texts: m.texts, orphans: m.orphans });
      } else if (m.type === 'cms-words:unavailable') {
        setUnavailable(m.reason);
      } else if (m.type === 'cms-words:collected') {
        const to = saving.current;
        saving.current = null;
        if (to === null) return;
        if (m.empty > 0) { setBusy(false); toast('A text cannot be empty. Type its words, or Undo to put the design’s words back.'); return; }
        void store(to, m.words);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [designed.key, store, toast]);

  const save = (to: 'Published' | 'Draft'): void => {
    if (state === null) return;
    setBusy(true);
    saving.current = to;
    tell({ type: 'cms-words:collect' });
  };

  const hasDraft = stored.state === 'ok' && stored.value.draft !== null && stored.value.draft !== undefined;
  const publishedCount = stored.state === 'ok' ? Object.keys(asWords(stored.value.words)).length : 0;
  const ready = state !== null && unavailable === null;
  return (
    <>
      <div className={cx('lv-top')}>
        <div className={cx('lv-row')}>
          <b style={{ font: '700 16px var(--cms-fh)', letterSpacing: '.05em', textTransform: 'uppercase' }} data-testid="lv-title">{title}</b>
          <small className={cx('sub')} data-testid="lv-path">{designedHref(designed)}</small>
          <div className={cx('seg')} role="group" aria-label="Screen size">
            {([['d', 'Desktop'], ['t', 'Tablet'], ['m', 'Mobile']] as const).map(([k, name]) => (
              <button key={k} type="button" className={dev === k ? cx('on') : undefined} aria-pressed={dev === k} onClick={() => setDev(k)} data-testid={`lv-dev-${k}`}>{name}</button>
            ))}
          </div>
          <span className={cx('sp')} />
          <span data-testid="lv-state">{state === null && unavailable === null ? <Chip t="Opening…" /> : changed ? <Chip t={changesLine(state?.changes ?? 0)} tone="a" /> : <Chip t={hasDraft ? 'Draft' : 'Published'} />}</span>
          <Btn c="g sm" onClick={() => tell({ type: 'cms-words:undo' })} disabled={!ready || !(state?.canUndo ?? false)} testId="lv-undo">Undo</Btn>
          <Btn c="g sm" onClick={() => tell({ type: 'cms-words:discard' })} disabled={!ready || !changed} testId="lv-discard">Discard</Btn>
          <Btn c="g sm" onClick={() => save('Draft')} disabled={!ready || busy} testId="lv-draft">Save draft</Btn>
          <Btn c="vi sm" onClick={() => save('Published')} disabled={!ready || busy} testId="lv-publish">Publish</Btn>
          <a className={cx('btn g sm')} href={designedHref(designed)} target="_blank" rel="noopener" data-testid="lv-open">Open the page</a>
        </div>
      </div>
      <p className={cx('lv-hint')} data-testid="lv-designed-hint">
        This is the page itself, in its design. Click a text with a dotted outline and type; Enter finishes a text. While you edit, nothing else on the page acts: links do not open, and its buttons and fields do nothing, so nothing is ordered, sent or changed from here. Some tabs and dialogs still open, so the words inside them can be reached.
        {designed.anchor === undefined ? '' : ` It opens at its section of ${designed.title}; the words are ${designed.title}’s, saved with that page.`}
        {' Listings, people, prices and counts are the app’s own records, not the page’s words: they change where they are kept.'}
        {designed.note === undefined ? '' : ` ${designed.note}`}
        {hasDraft ? ' A saved draft is shown here; visitors see the published words until you publish.' : ''}
        {publishedCount > 0 ? ` ${publishedCount === 1 ? '1 text has' : `${publishedCount} texts have`} published words of their own.` : ''}
        {(state?.orphans ?? 0) > 0 ? ` ${state?.orphans === 1 ? '1 saved text is' : `${state?.orphans ?? 0} saved texts are`} no longer on the page, because the design’s words for it changed; it is kept, not shown.` : ''}
      </p>
      {unavailable === null ? null : <div className={cx('card')} data-testid="lv-unavailable"><Note>{unavailable}</Note></div>}
      {stored.state === 'refused' ? <div className={cx('card')}><Note>{stored.error}</Note></div> : null}
      <div className={cx('lv-stage')}>
        <div className={cx(`lv-site lv-${dev}`)} data-testid="lv-site" data-dev={dev} data-designed={designed.key}>
          <iframe ref={frame} src={designedHref(designed, '?words=edit')} title={`${title}, as visitors see it, with its texts ready to type in`}
            style={{ display: 'block', width: '100%', height: 'max(560px, calc(100vh - 250px))', border: 0 }} data-testid="lv-frame" />
        </div>
      </div>
    </>
  );
}
