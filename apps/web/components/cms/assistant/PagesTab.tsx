'use client';

/**
 * His tab 04, Page openings: what the bot says first on each page of the site — the page, the address it matches
 * (that page and every page under it; the longest match wins, and "/" is every other page), the menu it belongs
 * to, the opening line and the quick questions. Each card saves on its own; "Try in chat" opens tab 01 on it.
 */
import { useId, useState } from 'react';

import type { AssistantMenu, AssistantPage, AssistantPageInput } from '../../../lib/assistant-contract';
import { Btn } from '../bits';
import { cx, hue } from '../format';
import { ConfirmBox, Modal, useLayer } from '../layer';
import { byPosition, quickList } from './model';
import { Hb, Unsaved, type TabProps, type Write } from './parts';

interface PageDraft { name: string; match: string; menuId: string; opening: string; quick: string }

const draftOf = (p: AssistantPage): PageDraft => ({ name: p.name, match: p.match, menuId: p.menuId ?? '', opening: p.opening, quick: p.quick.join('\n') });
const sameDraft = (a: PageDraft, b: PageDraft): boolean =>
  a.name === b.name && a.match === b.match && a.menuId === b.menuId && a.opening === b.opening && quickList(a.quick).join('\n') === quickList(b.quick).join('\n');

function inputOf(d: PageDraft): { value: AssistantPageInput } | { error: string } {
  const name = d.name.trim();
  if (name === '') return { error: 'Give the page a name.' };
  const match = d.match.trim();
  if (!match.startsWith('/')) return { error: 'The address it matches starts with /, as /design-studio does. / alone is every other page.' };
  const opening = d.opening.trim();
  if (opening === '') return { error: 'Write the opening line.' };
  return { value: { name, match, menuId: d.menuId === '' ? null : d.menuId, opening, quick: quickList(d.quick) } };
}

/** His card's fields. Quick questions are one text box, a line each, as his are: nothing in it is a list row. */
function PageFields({ d, set, menus }: { d: PageDraft; set: (k: keyof PageDraft, v: string) => void; menus: readonly AssistantMenu[] }): React.ReactElement {
  const id = useId();
  return (
    <>
      <div className={cx('as-g2')} style={{ gap: '0 10px' }}>
        <div><label className={cx('fl')} htmlFor={`${id}-n`}>Page</label>
          <input id={`${id}-n`} type="text" value={d.name} onChange={(e) => set('name', e.target.value)} data-f="name" /></div>
        <div><label className={cx('fl')} htmlFor={`${id}-m`}>Menu it belongs to</label>
          <select id={`${id}-m`} value={d.menuId} onChange={(e) => set('menuId', e.target.value)} data-f="menu">
            <option value="">None</option>
            {byPosition(menus).map((m) => <option key={m.id} value={m.id}>{m.path}</option>)}
          </select></div>
      </div>
      <label className={cx('fl')} htmlFor={`${id}-a`}>Address it opens on</label>
      <input id={`${id}-a`} type="text" value={d.match} placeholder="/design-studio" onChange={(e) => set('match', e.target.value)} data-f="match" aria-describedby={`${id}-ah`} />
      <div id={`${id}-ah`} className={cx('sub')} style={{ marginTop: 4 }}>This page and every page under it. / alone is every page no other opening matches.</div>
      <label className={cx('fl')} htmlFor={`${id}-o`}>Opening line</label>
      <textarea id={`${id}-o`} rows={2} value={d.opening} onChange={(e) => set('opening', e.target.value)} data-f="opening" />
      <label className={cx('fl')} htmlFor={`${id}-q`}>Quick questions, one per line</label>
      <textarea id={`${id}-q`} rows={3} value={d.quick} onChange={(e) => set('quick', e.target.value)} data-f="quick" />
    </>
  );
}

function PageCard({ p, s, write, onTry, last }: { p: AssistantPage; s: TabProps['s']; write: Write; onTry: (id: string) => void; last: boolean }): React.ReactElement {
  const { open, toast } = useLayer();
  const [d, setD] = useState<PageDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const saved = draftOf(p);
  const v = d ?? saved;
  const dirty = d !== null && !sameDraft(d, saved);
  const save = async (): Promise<void> => {
    const x = inputOf(v);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const r = await write<AssistantPage>(`/pages/${p.id}`, 'PUT', x.value);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Page saved');
  };
  const remove = (): void => {
    if (last) { toast('Keep at least one page'); return; }
    open(
      <ConfirmBox msg={`Remove the opening for “${p.name}”? That page falls back to the opening for /.`} label="Remove page"
        onYes={async () => {
          const r = await write(`/pages/${p.id}`, 'DELETE');
          if (r.error !== null) return r.error;
          toast('Page removed');
          return null;
        }} />,
    );
  };
  return (
    <div className={cx(`card as-t${(hue(p.id) % 5) + 1}`)} data-card data-testid="cms-as-page" data-page={p.id}>
      <PageFields d={v} set={(k, x) => setD({ ...v, [k]: x })} menus={s.menus} />
      <div className={cx('row')} style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        <Btn c="vi" onClick={() => { if (dirty) toast('Showing the saved opening. Save to try your changes.'); onTry(p.id); }} testId="cms-as-page-try">Try in chat</Btn>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-page-save">Save</Btn>
        <Btn c="no" onClick={remove} testId="cms-as-page-remove">Remove page</Btn>
        <Unsaved on={dirty} />
      </div>
    </div>
  );
}

function AddPage({ menus, write }: { menus: readonly AssistantMenu[]; write: Write }): React.ReactElement {
  const { close, settle, toast } = useLayer();
  const [d, setD] = useState<PageDraft>({ name: '', match: '', menuId: '', opening: 'Hi, I am {bot}. How can I help on this page?', quick: '' });
  const [busy, setBusy] = useState(false);
  const add = async (): Promise<void> => {
    const x = inputOf(d);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const finish = settle();
    const r = await write<AssistantPage>('/pages', 'POST', x.value);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    toast('Page added');
    finish();
  };
  return (
    <Modal title="Add a page" sub="What the bot says first when the chat opens on it" testId="cms-as-page-new"
      foot={<><Btn onClick={close}>Cancel</Btn><Btn c="vi" onClick={() => void add()} disabled={busy} testId="cms-as-page-new-save">Add page</Btn></>}>
      <PageFields d={d} set={(k, v) => setD((o) => ({ ...o, [k]: v }))} menus={menus} />
    </Modal>
  );
}

export function PagesTab({ s, write, onTry }: TabProps & { onTry: (pageId: string) => void }): React.ReactElement {
  const { open } = useLayer();
  const pages = byPosition(s.pages);
  return (
    <>
      <Hb n="04" t="Page openings" line="What the bot says first on each page of the site" />
      <p className={cx('as-lead')}>
        When the chat opens on a page, the bot greets the customer with that page’s line and offers its quick questions. On Video analysis, for example, it asks where they are stuck and offers the video tour. It does not analyse any video. <code>{'{bot}'}</code> becomes the bot’s name.
      </p>
      <div className={cx('as-g2')}>
        {pages.map((p) => <PageCard key={p.id} p={p} s={s} write={write} onTry={onTry} last={pages.length <= 1} />)}
      </div>
      {pages.length === 0 ? <p className={cx('sub')}>No page openings yet. Add one for / first: it is what the bot says on every page without its own.</p> : null}
      <p style={{ marginTop: 12 }}><Btn onClick={() => open(<AddPage menus={s.menus} write={write} />)} testId="cms-as-page-add">Add a page</Btn></p>
    </>
  );
}
