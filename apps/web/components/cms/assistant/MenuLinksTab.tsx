'use client';

/**
 * HIS TAB 11, MENU LINKS (the client's assistant v2; 0247): join two menus with a name and the reason they belong
 * together. A lane that reads one reads the other, and a menu suggested under "You could also visit" brings the menu
 * linked to it. "Test a question" asks the server which menus the words match and which their links add, so it can
 * never disagree with the bot.
 *
 * Where this departs from his file: his "why they belong together" becomes searchable data under both menus. Here it
 * is kept for the admin and is not searched yet; the page says so rather than letting it look like library data.
 *
 * The database refuses a menu linked to itself and a pair linked twice, in either order; this page says so first.
 */
import '../../../app/cms-assistant-rules.css';

import { useId, useState } from 'react';

import type { AssistantLinkTest, AssistantMenu, AssistantMenuLink } from '../../../lib/assistant-contract';
import { send } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx } from '../format';
import { ConfirmBox, useLayer } from '../layer';
import { atWebsite, PATH } from './model';
import { Hb, type TabProps } from './parts';

interface Draft { a: string; b: string; name: string; reason: string }
const EMPTY: Draft = { a: '', b: '', name: '', reason: '' };

/** What is wrong with a link before it is sent, in the words the server would use; null when nothing is. */
function problemOf(d: Draft, links: readonly AssistantMenuLink[], self: string | null): string | null {
  if (d.a === '' || d.b === '') return 'Pick two menus.';
  if (d.a === d.b) return 'Pick two different menus: a menu is not linked to itself.';
  if (d.name.trim() === '') return 'Give the link a name.';
  if (d.name.trim().length > 80) return 'A link’s name is 80 characters at most.';
  if (d.reason.trim().length > 1000) return 'Why they belong together is 1,000 characters at most.';
  const twice = links.some((l) => l.id !== self && ((l.a === d.a && l.b === d.b) || (l.a === d.b && l.b === d.a)));
  return twice ? 'These two menus are already linked.' : null;
}

function LinkForm({ menus, value, onChange, idBase }: { menus: readonly AssistantMenu[]; value: Draft; onChange: (d: Draft) => void; idBase: string }): React.ReactElement {
  const pick = (k: 'a' | 'b', label: string): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${idBase}-${k}`}>{label}</label>
      <select id={`${idBase}-${k}`} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} data-link-field={k}>
        <option value="">Choose a menu</option>
        {menus.map((m) => <option key={m.id} value={m.id}>{m.path}</option>)}
      </select>
    </div>
  );
  return (
    <div className={cx('as-linkform')}>
      {pick('a', 'Menu A')}
      {pick('b', 'Menu B')}
      <div>
        <label className={cx('fl')} htmlFor={`${idBase}-name`}>Name of the link</label>
        <input id={`${idBase}-name`} type="text" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} data-link-field="name" />
      </div>
      <div className={cx('as-linkwide')}>
        <label className={cx('fl')} htmlFor={`${idBase}-reason`}>Why they belong together</label>
        <textarea id={`${idBase}-reason`} rows={2} value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} data-link-field="reason" />
      </div>
    </div>
  );
}

function LinkRow({ link, s, write }: { link: AssistantMenuLink } & TabProps): React.ReactElement {
  const { open, toast } = useLayer();
  const idBase = useId();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const path = (id: string): string => s.menus.find((m) => m.id === id)?.path ?? '(removed menu)';
  const links = s.rules?.links ?? [];

  const save = async (d: Draft): Promise<void> => {
    const p = problemOf(d, links, link.id);
    if (p !== null) { toast(p); return; }
    setBusy(true);
    const r = await write<AssistantMenuLink>(`/links/${link.id}`, 'PUT', { a: d.a, b: d.b, name: d.name.trim(), reason: d.reason.trim() });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setEdit(null);
    toast('Link saved');
  };
  const remove = (): void => open(
    <ConfirmBox msg={`Remove the link “${link.name}”? The two menus are read and suggested on their own again.`} label="Remove"
      onYes={async () => {
        const r = await write(`/links/${link.id}`, 'DELETE');
        if (r.error !== null) return r.error;
        toast('Link removed');
        return null;
      }} />,
  );

  return (
    <li className={cx('as-link')} data-testid="cms-as-link" data-link={link.id}>
      {edit === null ? (
        <>
          <div className={cx('as-link-main')}>
            <b data-testid="cms-as-link-name">{link.name}</b>
            <span className={cx('as-link-pair')}><span className={cx('as-chip')}>{path(link.a)}</span>↔<span className={cx('as-chip')}>{path(link.b)}</span></span>
            {link.reason === '' ? null : <p className={cx('sub')} style={{ margin: '4px 0 0' }}>{link.reason}</p>}
          </div>
          <span className={cx('row')} style={{ gap: 6 }}>
            <Btn c="g sm" onClick={() => setEdit({ a: link.a, b: link.b, name: link.name, reason: link.reason })} testId="cms-as-link-edit">Change</Btn>
            <button type="button" className={cx('btn no sm')} aria-label={`Remove the link ${link.name}`} onClick={remove} data-testid="cms-as-link-remove">×</button>
          </span>
        </>
      ) : (
        <div style={{ width: '100%' }}>
          <LinkForm menus={s.menus} value={edit} onChange={setEdit} idBase={idBase} />
          <div className={cx('row')} style={{ gap: 6, marginTop: 8 }}>
            <Btn c="vi sm" onClick={() => void save(edit)} disabled={busy} testId="cms-as-link-save">{busy ? 'Saving…' : 'Save'}</Btn>
            <Btn c="g sm" onClick={() => setEdit(null)} disabled={busy}>Cancel</Btn>
          </div>
        </div>
      )}
    </li>
  );
}

export function MenuLinksTab({ s, write }: TabProps): React.ReactElement {
  const { toast } = useLayer();
  const idBase = useId();
  const [d, setD] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const [test, setTest] = useState<{ q: string; out: AssistantLinkTest } | null>(null);
  const [testing, setTesting] = useState(false);
  const r = s.rules;
  if (r === undefined) return <Empty>Reading the menu links…</Empty>;
  const path = (id: string): string => s.menus.find((m) => m.id === id)?.path ?? '(removed menu)';

  const add = async (): Promise<void> => {
    const p = problemOf(d, r.links, null);
    if (p !== null) { toast(p); return; }
    setBusy(true);
    const out = await write<AssistantMenuLink>('/links', 'POST', { a: d.a, b: d.b, name: d.name.trim(), reason: d.reason.trim() });
    setBusy(false);
    if (out.error !== null) { toast(out.error); return; }
    setD(EMPTY);
    toast('Link added');
  };

  const runTest = async (): Promise<void> => {
    const q = question.trim();
    if (q === '') { toast('Type a question first'); return; }
    setTesting(true);
    const out = await send<AssistantLinkTest>(atWebsite(`${PATH}/links/test`, s.website.id), 'POST', { question: q });
    setTesting(false);
    if (out.error !== null || out.value === null) { toast(out.error ?? 'Nothing came back. Try again.'); return; }
    setTest({ q, out: out.value });
  };

  return (
    <div data-testid="cms-as-links">
      <Hb n="11" t="Menu links" line="Join two menus, with a note, so one question can read both" />
      {r.options.menuLinks ? null : <Note>Menu links are switched off in Answer options: they are kept, and not followed until they are switched on again.</Note>}
      <div className={cx('as-g2')}>
        <div className={cx('card')} data-card>
          <h3>Links</h3>
          {r.links.length === 0 ? <p className={cx('sub')} data-testid="cms-as-links-none">No links yet. Add one below.</p> : (
            <ul className={cx('as-links')}>
              {r.links.map((l) => <LinkRow key={l.id} link={l} s={s} write={write} />)}
            </ul>
          )}
          <h4 className={cx('as-h4')}>Add a link</h4>
          {s.menus.length < 2 ? <p className={cx('sub')}>A link joins two menus: add them in Menus and links first.</p> : (
            <>
              <LinkForm menus={s.menus} value={d} onChange={setD} idBase={idBase} />
              <div className={cx('row')} style={{ marginTop: 8 }}>
                <Btn c="vi" onClick={() => void add()} disabled={busy} testId="cms-as-link-add">{busy ? 'Adding…' : 'Add a link'}</Btn>
              </div>
            </>
          )}
        </div>
        <div>
          <div className={cx('card as-t2')} data-card>
            <h3>What a link does</h3>
            <ul className={cx('as-ul')}>
              <li>A lane that reads menu A also reads menu B, and the other way round.</li>
              <li>When an answer suggests one of them under “You could also visit”, the other is suggested right after it (three menus at most).</li>
              <li>Why they belong together is kept here for you; the bot does not search it.</li>
              {s.website.home ? null : <li>This website uses a link once both of its menus are in the published version.</li>}
            </ul>
          </div>
          <div className={cx('card as-t1')} data-card style={{ marginTop: 14 }} data-testid="cms-as-link-test">
            <h3>Test a question</h3>
            <div className={cx('row')} style={{ gap: 8 }}>
              <input type="text" aria-label="A question to test" placeholder="e.g. Which fabric suits this scene?" value={question} style={{ flex: 1, minWidth: 0, width: 'auto' }}
                onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void runTest(); } }} data-testid="cms-as-link-question" />
              <Btn c="vi" onClick={() => void runTest()} disabled={testing} testId="cms-as-link-run">{testing ? 'Testing…' : 'Test'}</Btn>
            </div>
            {test === null ? <p className={cx('sub')} style={{ marginTop: 6 }}>Shows which menus a question matches, by their keywords, and which menus their links add.</p> : (
              <div data-testid="cms-as-link-result" style={{ marginTop: 8 }}>
                <div className={cx('as-trace')}>
                  <b>Menus that answer:</b>{' '}
                  <span data-testid="cms-as-link-answering">{test.out.answering.length === 0 ? 'none: no menu’s keywords match these words' : test.out.answering.map((m) => m.path).join(', ')}</span>
                </div>
                <div className={cx('as-trace')}>
                  <b>Added by links:</b>{' '}
                  <span data-testid="cms-as-link-added">{test.out.added.length === 0 ? 'none' : test.out.added.map((m) => `${path(m.id)} (${m.link})`).join(', ')}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
