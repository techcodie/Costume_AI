'use client';

/**
 * HIS TABS 13 AND 15, SHARE AND DEMO (the client's assistant v2; 0248): how an answer is shared, and the website's
 * demo page. Read from and saved to /api/admin/cms/assistant/share and …/tutorials, for the website picked above the
 * tabs (`?website=`); the database says what is wrong with a field.
 *
 *   Share         the team's email and WhatsApp number, which buttons show under an answer, and the message layout
 *                 ({title}, {text}, {link}) every shared answer is written in
 *   Demo page     its heading, introduction and time slots (one per line); a request lands in Leads
 *   Tutorials     videos below the form (YouTube or Vimeo addresses; nothing is uploaded): added, changed, moved and
 *                 removed, each by its id — never by its place in the list
 *
 * ONE PER WEBSITE, LIVE: saved here, its visitors get it at once, as the letterhead.
 */
import { useEffect, useId, useState } from 'react';

import {
  ASSISTANT_SHARE_BUTTONS, type AssistantShareAdmin, type AssistantShareButton, type AssistantShareInput, type AssistantTutorial,
  type AssistantTutorialInput,
} from '../../../lib/assistant-contract';
import { BUTTON_NAMES } from '../../../lib/assistant-share';
import { getJson, send, type Load } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx } from '../format';
import { ConfirmBox, useLayer } from '../layer';
import { atWebsite } from './model';
import { Hb, Unsaved } from './parts';

const PATH = '/api/admin/cms/assistant';

/** The form: the slots as the lines being typed, read into a list only on Save. */
interface Draft { teamEmail: string; teamWhatsapp: string; buttons: AssistantShareButton[]; layout: string; heading: string; intro: string; slots: string }

const draftOf = (a: AssistantShareAdmin): Draft => ({
  teamEmail: a.share.teamEmail, teamWhatsapp: a.share.teamWhatsapp, buttons: [...a.share.buttons], layout: a.share.layout,
  heading: a.demo.heading, intro: a.demo.intro, slots: a.demo.slots.join('\n'),
});
const same = (a: Draft, b: Draft): boolean => a.teamEmail === b.teamEmail && a.teamWhatsapp === b.teamWhatsapp && a.layout === b.layout
  && a.heading === b.heading && a.intro === b.intro && a.slots === b.slots && a.buttons.join() === b.buttons.join();
const slotsOf = (text: string): string[] => text.split('\n').map((s) => s.trim()).filter((s) => s !== '');
const inputOf = (d: Draft): AssistantShareInput => ({
  teamEmail: d.teamEmail.trim(), teamWhatsapp: d.teamWhatsapp.trim(), buttons: d.buttons, layout: d.layout,
  demo: { heading: d.heading.trim(), intro: d.intro.trim(), slots: slotsOf(d.slots) },
});

const NO_TUTORIAL: AssistantTutorialInput = { title: '', duration: '', menu: '', url: '', description: '' };
const tutorialInput = (t: AssistantTutorialInput): AssistantTutorialInput => ({
  title: t.title.trim(), duration: t.duration.trim(), menu: t.menu, url: t.url.trim(), description: t.description.trim(),
});

export function ShareDemoTab({ website }: { website: string }): React.ReactElement {
  const { toast, open } = useLayer();
  const id = useId();
  const [load, setLoad] = useState<Load<AssistantShareAdmin>>({ state: 'loading' });
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<AssistantTutorialInput>(NO_TUTORIAL);
  /* The tutorial being changed, by its id, and what is typed for it. */
  const [editing, setEditing] = useState<{ id: string; v: AssistantTutorialInput } | null>(null);
  const at = (path: string): string => atWebsite(`${PATH}${path}`, website);
  useEffect(() => {
    setD(null);
    setEditing(null);
    void getJson<AssistantShareAdmin>(atWebsite(`${PATH}/share`, website)).then(setLoad);
  }, [website]);

  if (load.state === 'loading') return <Empty>Reading the share settings and the demo page…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const a = load.value;
  const saved = draftOf(a);
  const v = d ?? saved;
  const dirty = d !== null && !same(d, saved);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]): void => setD({ ...v, [k]: x });
  const tick = (b: AssistantShareButton, on: boolean): void =>
    set('buttons', ASSISTANT_SHARE_BUTTONS.filter((x) => (x === b ? on : v.buttons.includes(x))));
  /* A tutorial's write: the tab as the server has it afterwards, or the server's sentence. */
  const write = async (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<string | null> => {
    const r = await send<AssistantShareAdmin>(at(path), method, body);
    if (r.error !== null || r.value === null) return r.error ?? 'Nothing was changed.';
    setLoad({ state: 'ok', value: r.value });
    return null;
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    const r = await send<AssistantShareAdmin>(at('/share'), 'PUT', inputOf(v));
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was changed.'); return; }
    setLoad({ state: 'ok', value: r.value });
    setD(null);
    toast('Share and demo page saved');
  };
  const add = async (): Promise<void> => {
    setBusy(true);
    const problem = await write('/tutorials', 'POST', tutorialInput(adding));
    setBusy(false);
    if (problem !== null) { toast(problem); return; }
    setAdding(NO_TUTORIAL);
    toast('Tutorial added');
  };
  const change = async (): Promise<void> => {
    if (editing === null) return;
    setBusy(true);
    const problem = await write(`/tutorials/${encodeURIComponent(editing.id)}`, 'PUT', tutorialInput(editing.v));
    setBusy(false);
    if (problem !== null) { toast(problem); return; }
    setEditing(null);
    toast('Tutorial saved');
  };
  const move = async (t: AssistantTutorial, direction: 'up' | 'down'): Promise<void> => {
    setBusy(true);
    const problem = await write(`/tutorials/${encodeURIComponent(t.id)}/move`, 'POST', { direction });
    setBusy(false);
    if (problem !== null) toast(problem);
  };
  const remove = (t: AssistantTutorial): void => open(
    <ConfirmBox msg={`Remove the tutorial “${t.title}” from the demo page?`} label="Remove tutorial"
      onYes={async () => {
        const problem = await write(`/tutorials/${encodeURIComponent(t.id)}`, 'DELETE');
        if (problem !== null) return problem;
        if (editing?.id === t.id) setEditing(null);
        toast('Tutorial removed');
        return null;
      }} />,
  );

  const fields = (t: AssistantTutorialInput, put: (t: AssistantTutorialInput) => void, key: string): React.ReactElement => (
    <div className={cx('as-g2')} data-testid={`cms-share-tutorial-fields-${key}`}>
      <div>
        <label className={cx('fl')} htmlFor={`${id}-${key}-title`}>Title</label>
        <input id={`${id}-${key}-title`} type="text" value={t.title} onChange={(e) => put({ ...t, title: e.target.value })} data-tut="title" />
      </div>
      <div>
        <label className={cx('fl')} htmlFor={`${id}-${key}-url`}>Video address (YouTube or Vimeo)</label>
        <input id={`${id}-${key}-url`} type="url" placeholder="https://www.youtube.com/watch?v=…" value={t.url} onChange={(e) => put({ ...t, url: e.target.value })} data-tut="url" />
      </div>
      <div>
        <label className={cx('fl')} htmlFor={`${id}-${key}-duration`}>Duration</label>
        <input id={`${id}-${key}-duration`} type="text" placeholder="3:30" value={t.duration} onChange={(e) => put({ ...t, duration: e.target.value })} data-tut="duration" />
      </div>
      <div>
        <label className={cx('fl')} htmlFor={`${id}-${key}-menu`}>Menu</label>
        <select id={`${id}-${key}-menu`} value={t.menu} onChange={(e) => put({ ...t, menu: e.target.value })} data-tut="menu">
          <option value="">No menu</option>
          {/* A menu removed since is still offered, so saving the tutorial does not change it unasked. */}
          {(a.menus.includes(t.menu) || t.menu === '' ? a.menus : [t.menu, ...a.menus]).map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <label className={cx('fl')} htmlFor={`${id}-${key}-desc`}>One-line description</label>
        <input id={`${id}-${key}-desc`} type="text" value={t.description} onChange={(e) => put({ ...t, description: e.target.value })} data-tut="description" />
      </div>
    </div>
  );

  return (
    <div data-testid="cms-as-share">
      <Hb n="13" t="Share and demo" line="How answers are shared, and the demo page “Book a demo” opens" />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        These are this website’s own. Saved here, its visitors get them at once: there is nothing to publish.
      </p>
      <div className={cx('as-g2')}>
        <div className={cx('card as-t1')} data-card data-testid="cms-share-card">
          <h3>Share</h3>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-email`}>Team email</label>
            <input id={`${id}-email`} type="email" placeholder="team@example.com" value={v.teamEmail} onChange={(e) => set('teamEmail', e.target.value)} data-share="teamEmail" />
          </div>
          <div style={{ marginTop: 8 }}>
            <label className={cx('fl')} htmlFor={`${id}-wa`}>Team WhatsApp number, with the country code</label>
            <input id={`${id}-wa`} type="tel" placeholder="+91 98765 43210" value={v.teamWhatsapp} onChange={(e) => set('teamWhatsapp', e.target.value)} data-share="teamWhatsapp" />
            <p className={cx('sub')} style={{ margin: '2px 0 0' }}>Left empty, WhatsApp lets the customer pick whom to send the answer to.</p>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: '10px 0 0' }} data-testid="cms-share-buttons">
            <legend className={cx('fl')}>Buttons under an answer</legend>
            {ASSISTANT_SHARE_BUTTONS.map((b) => (
              <label key={b} className={cx('row')} style={{ gap: 6, marginTop: 4 }}>
                <input type="checkbox" className={cx('ck')} checked={v.buttons.includes(b)} onChange={(e) => tick(b, e.target.checked)} data-button={b} />
                {BUTTON_NAMES[b]}
              </label>
            ))}
            <p className={cx('sub')} style={{ margin: '4px 0 0' }}>
              Send to our team goes to the team email, or else the WhatsApp number; a signed-in member of this app writes to Customer care instead. With neither set, it is not shown to visitors.
            </p>
          </fieldset>
          <div style={{ marginTop: 10 }}>
            <label className={cx('fl')} htmlFor={`${id}-layout`}>Message layout</label>
            <textarea id={`${id}-layout`} rows={4} value={v.layout} onChange={(e) => set('layout', e.target.value)} data-share="layout" />
            <p className={cx('sub')} style={{ margin: '2px 0 0' }}>{'{title}'} is the question, {'{text}'} the answer with its sources, and {'{link}'} the page the customer was on. {'{text}'} is required.</p>
          </div>
        </div>
        <div className={cx('card as-t2')} data-card data-testid="cms-demo-card">
          <h3>Demo page</h3>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-heading`}>Heading</label>
            <input id={`${id}-heading`} type="text" value={v.heading} onChange={(e) => set('heading', e.target.value)} data-share="heading" />
          </div>
          <div style={{ marginTop: 8 }}>
            <label className={cx('fl')} htmlFor={`${id}-intro`}>Introduction</label>
            <textarea id={`${id}-intro`} rows={3} value={v.intro} onChange={(e) => set('intro', e.target.value)} data-share="intro" />
          </div>
          <div style={{ marginTop: 8 }}>
            <label className={cx('fl')} htmlFor={`${id}-slots`}>Time slots, one per line</label>
            <textarea id={`${id}-slots`} rows={4} placeholder={'Monday 11 am\nWednesday 4 pm'} value={v.slots} onChange={(e) => set('slots', e.target.value)} data-share="slots" />
            <p className={cx('sub')} style={{ margin: '2px 0 0' }}>Left empty, the customer says when would suit them.</p>
          </div>
          <p className={cx('sub')} style={{ margin: '10px 0 0' }} data-testid="cms-demo-leads">
            Each request lands in Leads as a “Demo request” from the “Demo page”, with {a.site.home ? 'this app’s' : `${a.site.name}’s`} name, the time and what they want to see.
          </p>
          <p style={{ margin: '8px 0 0' }}>
            <a href={a.demoHref} target="_blank" rel="noopener noreferrer" data-testid="cms-demo-open">Open the demo page ↗</a>
          </p>
        </div>
      </div>
      <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-share-save">Save share and demo page</Btn>
        <Unsaved on={dirty} />
      </div>

      <div className={cx('card')} style={{ marginTop: 14 }} data-card data-testid="cms-tutorials">
        <h3>Video tutorials</h3>
        <p className={cx('sub')} style={{ margin: '0 0 8px' }}>Shown below the demo form, in this order; visitors can filter them by menu. Nothing is uploaded: paste a YouTube or Vimeo address.</p>
        {a.tutorials.length === 0 ? <p className={cx('sub')} data-testid="cms-tutorials-none">No tutorials yet.</p> : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {a.tutorials.map((t, i) => (
              <li key={t.id} data-testid="cms-tutorial" data-tutorial={t.id} style={{ borderTop: i === 0 ? 'none' : '1px dashed var(--cms-ln)', paddingTop: i === 0 ? 0 : 8 }}>
                {editing?.id === t.id ? (
                  <>
                    {fields(editing.v, (x) => setEditing({ id: t.id, v: x }), 'edit')}
                    <div className={cx('row')} style={{ gap: 6, marginTop: 6 }}>
                      <Btn c="vi" onClick={() => void change()} disabled={busy} testId="cms-tutorial-save">Save tutorial</Btn>
                      <Btn onClick={() => setEditing(null)} testId="cms-tutorial-cancel">Cancel</Btn>
                    </div>
                  </>
                ) : (
                  <div className={cx('row')} style={{ gap: 8, alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0 }}>
                      <b data-testid="cms-tutorial-title">{t.title}</b>
                      <div className={cx('sub')}>{[t.duration, t.menu === '' ? 'No menu' : t.menu].filter((x) => x !== '').join(' · ')}</div>
                      <div className={cx('sub')} style={{ overflowWrap: 'anywhere' }}>{t.url}</div>
                      {t.description === '' ? null : <div>{t.description}</div>}
                    </div>
                    <div className={cx('row')} style={{ gap: 4 }}>
                      <Btn onClick={() => void move(t, 'up')} disabled={busy || i === 0} title="Move up" testId="cms-tutorial-up">↑</Btn>
                      <Btn onClick={() => void move(t, 'down')} disabled={busy || i === a.tutorials.length - 1} title="Move down" testId="cms-tutorial-down">↓</Btn>
                      <Btn onClick={() => setEditing({ id: t.id, v: { title: t.title, duration: t.duration, menu: t.menu, url: t.url, description: t.description } })} testId="cms-tutorial-edit">Edit</Btn>
                      <Btn c="no" onClick={() => remove(t)} testId="cms-tutorial-remove">Remove</Btn>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
        <h4 className={cx('as-h4')}>Add a tutorial</h4>
        {fields(adding, setAdding, 'add')}
        <div className={cx('row')} style={{ marginTop: 8 }}>
          <Btn c="vi" onClick={() => void add()} disabled={busy || adding.title.trim() === '' || adding.url.trim() === ''} testId="cms-tutorial-add">Add tutorial</Btn>
        </div>
      </div>
    </div>
  );
}
