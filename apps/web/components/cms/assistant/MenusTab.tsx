'use client';

/**
 * His tab 03, Menus and links: each menu of the site the bot can link to under "You could also visit" — its path,
 * the keywords customers type, and its link. Each row saves on its own. "Test a question" asks the server which
 * menus the bot would offer, so the answer is the bot's own rather than a guess made in the browser. That differs
 * from his panel in one case: his ranked menus by keywords alone, while his bot offers menus only beside an
 * answer; here a question the library cannot answer says so instead of listing menus the bot would not show.
 */
import { useState } from 'react';

import type { AssistantMenu, AssistantTryReply } from '../../../lib/assistant-contract';
import { send } from '../api';
import { Btn, Chip } from '../bits';
import { cx } from '../format';
import { ConfirmBox, useLayer } from '../layer';
import { atWebsite, byPosition, normalisePath, PATH } from './model';
import { Hb, Unsaved, type TabProps, type Write } from './parts';

/** A menu as typed; the row shows the saved menu until something is typed. */
interface MenuDraft { path: string; keywords: string; href: string }

/** The bot sends customers to a page of this site, as his links all are. */
function linkProblem(href: string): string | null {
  return href.startsWith('/') ? null : 'A link is a page of this site, starting with /.';
}

function MenuRow({ m, write }: { m: AssistantMenu; write: Write }): React.ReactElement {
  const { open, toast } = useLayer();
  const [d, setD] = useState<MenuDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const v: MenuDraft = d ?? { path: m.path, keywords: m.keywords, href: m.href };
  const set = (k: keyof MenuDraft, x: string): void => setD({ ...v, [k]: x });
  const dirty = d !== null && (d.path !== m.path || d.keywords !== m.keywords || d.href !== m.href);
  const save = async (): Promise<void> => {
    const path = normalisePath(v.path);
    if (path === '') { toast('Type the menu path first'); return; }
    const bad = linkProblem(v.href.trim());
    if (bad !== null) { toast(bad); return; }
    setBusy(true);
    const r = await write<AssistantMenu>(`/menus/${m.id}`, 'PUT', { path, keywords: v.keywords.trim().replace(/\s+/g, ' '), href: v.href.trim() });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Menu saved');
  };
  const remove = (): void => open(
    <ConfirmBox msg={`Remove the menu “${m.path}”? It is taken off every library item, lane and page that uses it.`} label="Remove menu"
      onYes={async () => {
        const r = await write(`/menus/${m.id}`, 'DELETE');
        if (r.error !== null) return r.error;
        toast('Menu removed');
        return null;
      }} />,
  );
  return (
    <tr data-testid="cms-as-menu" data-menu={m.id}>
      <td><input type="text" aria-label="Menu path" value={v.path} onChange={(e) => set('path', e.target.value)} style={{ minWidth: 170 }} data-f="path" /></td>
      <td><input type="text" aria-label="Keywords" value={v.keywords} onChange={(e) => set('keywords', e.target.value)} style={{ minWidth: 170 }} data-f="keywords" /></td>
      <td><input type="text" aria-label="Link" value={v.href} onChange={(e) => set('href', e.target.value)} style={{ minWidth: 120 }} data-f="href" /></td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <Btn c={dirty ? 'vi sm' : 'g sm'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-menu-save">Save</Btn>{' '}
        <button type="button" className={cx('btn no sm')} aria-label="Remove menu" onClick={remove} data-testid="cms-as-menu-remove">×</button>
        <Unsaved on={dirty} />
      </td>
    </tr>
  );
}

export function MenusTab({ s, write }: TabProps): React.ReactElement {
  const { toast } = useLayer();
  const [path, setPath] = useState('');
  const [keywords, setKeywords] = useState('');
  const [href, setHref] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [test, setTest] = useState<AssistantTryReply | null>(null);
  const [testing, setTesting] = useState(false);
  const menus = byPosition(s.menus);

  const add = async (): Promise<void> => {
    const p = normalisePath(path);
    if (p === '') { toast('Type the menu path first'); return; }
    if (href.trim() === '') { toast('Give the menu its link'); return; }
    const bad = linkProblem(href.trim());
    if (bad !== null) { toast(bad); return; }
    setBusy(true);
    const r = await write<AssistantMenu>('/menus', 'POST', { path: p, keywords: keywords.trim().replace(/\s+/g, ' '), href: href.trim() });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setPath('');
    setKeywords('');
    setHref('');
    toast('Menu added');
  };

  /* Asked as a customer on "Ask anything" would ask it: every menu is in play. */
  const runTest = async (): Promise<void> => {
    const question = q.trim();
    if (question === '') { toast('Type a question first'); return; }
    const wide = byPosition(s.lanes).find((l) => l.everything);
    setTesting(true);
    const r = await send<AssistantTryReply>(atWebsite(`${PATH}/try`, s.website.id), 'POST', { question, ...(wide === undefined ? {} : { laneId: wide.id }) });
    setTesting(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'No answer came back. Try again.'); return; }
    setTest(r.value);
  };

  let result: React.ReactNode = null;
  if (test !== null) {
    if (test.kind === 'greet' || test.kind === 'confused') {
      result = <p className={cx('sub')}>{test.kind === 'greet' ? 'That reads as a hello, so the bot greets and offers no menu.' : 'That reads as a customer who is lost, so the bot offers your team or a demo instead of a menu.'}</p>;
    } else if (test.kind !== 'answer') {
      // His bot offers menus only beside an answer (his send() returns before menusFor when nothing is found).
      result = <p className={cx('sub')}>Nothing in the library answers this yet, and the bot offers menus only beside an answer. Add data for it in Add data.</p>;
    } else if (test.visit.length === 0) {
      result = <p className={cx('sub')}>No menu matches. Add keywords that customers use.</p>;
    } else {
      result = (
        <>
          <div className={cx('sub')} style={{ marginBottom: 6 }}>The bot would offer:</div>
          {test.visit.map((v) => (
            <div key={`${v.href}|${v.path}`} className={cx('as-fl')} data-testid="cms-as-test-menu">
              <div><b>{v.path}</b><div className={cx('sub')}>{v.href}</div></div>
            </div>
          ))}
        </>
      );
    }
  }

  return (
    <>
      <Hb n="03" t="Menus and links" line="Keywords decide which menu the bot links to under “You could also visit”" />
      <div className={cx('as-g2')}>
        <div className={cx('card')} data-card>
          <div className={cx('tw as-lib')}>
            <table>
              <thead><tr><th>Menu path</th><th>Keywords</th><th>Link</th><th><span className={cx('as-sr')}>Actions</span></th></tr></thead>
              <tbody>
                {menus.length === 0
                  ? <tr><td colSpan={4} className={cx('sub')}>No menus yet. Add the menus of the site the bot should link to.</td></tr>
                  : menus.map((m) => <MenuRow key={m.id} m={m} write={write} />)}
              </tbody>
            </table>
          </div>
          <div className={cx('as-add')} data-testid="cms-as-menu-new">
            <input type="text" aria-label="New menu path" placeholder="New menu path, e.g. Design Studio › Components" value={path} onChange={(e) => setPath(e.target.value)} />
            <input type="text" aria-label="New menu keywords" placeholder="Keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            <input type="text" aria-label="New menu link" placeholder="Link, e.g. /design-studio" value={href} onChange={(e) => setHref(e.target.value)} />
            <Btn onClick={() => void add()} disabled={busy} testId="cms-as-menu-add">Add menu</Btn>
          </div>
          <p className={cx('sub')} style={{ marginTop: 6 }}>Separate keywords with spaces. Use the words customers type. Type › or &gt; between the group and the page.</p>
        </div>
        <div className={cx('card as-t2')} data-card data-testid="cms-as-menu-test">
          <h3>Test a question</h3>
          <div className={cx('row')} style={{ gap: 8 }}>
            <input type="text" aria-label="Question to test" placeholder="Where can I rent a costume?" value={q} style={{ flex: 1, minWidth: 0, width: 'auto' }}
              onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void runTest(); } }} />
            <Btn c="vi" onClick={() => void runTest()} disabled={testing} testId="cms-as-menu-test-go">Test</Btn>
          </div>
          <div style={{ marginTop: 10 }} data-testid="cms-as-menu-test-result">{result}</div>
          {test !== null && test.trace.words.length > 0 ? <p className={cx('sub')}>Words searched: {test.trace.words.join(', ')}</p> : null}
          <p className={cx('note')} style={{ marginTop: 10 }}>
            The bot shows up to three menus. A menu ranks higher when more keywords match, and when the passage used for the answer is placed under it.
          </p>
          {s.lanes.some((l) => l.everything) ? null : <p className={cx('sub')}><Chip t="No lane reads everything" tone="a" /> The test is asked with no lane picked, so it may not offer every menu.</p>}
        </div>
      </div>
    </>
  );
}
