'use client';

/**
 * HIS TAB 10, CUSTOMER RULES (the client's assistant v2; 0247). Two parts:
 *
 *   The rules, as visitors read them   the admin's own words, one step a line, starting from the client's own steps
 *                                      (with the claims about what this assistant does not do yet left out).
 *   What the chat does                 written by the app from this website's real settings — the files a visitor may
 *                                      add and their limits, how long chats are kept, who can see what — so it is
 *                                      never out of date. Shown here as a visitor, a member or staff would read it.
 *
 * Both are what the chat's "How this chat works" link opens (components/studio/AssistantRules.tsx). His eight step
 * cards with their own limits are not drawn: the limits a visitor meets are the real ones, set where they work
 * (Settings, Human assistant), and listed here from there.
 */
import '../../../app/cms-assistant-rules.css';

import { useEffect, useId, useState } from 'react';

import type { AssistantAudience, AssistantRulesAdmin, AssistantRulesPage } from '../../../lib/assistant-contract';
import { getJson, type Load } from '../api';
import { Btn, Empty, Note } from '../bits';
import { cx, fmt } from '../format';
import { useLayer } from '../layer';
import { atWebsite, PATH } from './model';
import { Hb, Unsaved, type TabProps } from './parts';

const MAX = 4000;
const READERS: readonly [AssistantAudience, string][] = [['visitor', 'A visitor'], ['member', 'A member'], ['staff', 'Staff']];

export function CustomerRulesTab({ s, write }: TabProps): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [d, setD] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reader, setReader] = useState<AssistantAudience>('visitor');
  const [preview, setPreview] = useState<Load<AssistantRulesPage>>({ state: 'loading' });
  const r = s.rules;
  // Read again whenever the saved settings change: the state is read again after every save on the page.
  const savedKey = r === undefined ? '' : `${r.text}|${JSON.stringify(r.options)}|${s.items.length}`;
  const at = atWebsite(`${PATH}/rules/preview?customerIs=${reader}`, s.website.id);
  useEffect(() => {
    let live = true;
    setPreview({ state: 'loading' });
    void getJson<AssistantRulesPage>(at).then((l) => { if (live) setPreview(l); });
    return () => { live = false; };
  }, [at, savedKey]);

  if (r === undefined) return <Empty>Reading the customer rules…</Empty>;
  const v = d ?? r.text;
  const dirty = d !== null && d.trim() !== r.text;

  const save = async (text: string): Promise<void> => {
    if (text.length > MAX) { toast('The rules are 4,000 characters at most.'); return; }
    setBusy(true);
    const out = await write<AssistantRulesAdmin>('/rules', 'PUT', { text });
    setBusy(false);
    if (out.error !== null) { toast(out.error); return; }
    setD(null);
    toast('Customer rules saved');
  };

  return (
    <div data-testid="cms-as-rules">
      <Hb n="10" t="Customer rules" line="What a customer reads under “How this chat works”" />
      <div className={cx('as-g2')}>
        <div className={cx('card as-t3')} data-card>
          <h3>The rules, as visitors read them</h3>
          <p className={cx('sub')} style={{ margin: '0 0 8px' }}>One step a line, in the order a customer meets them. Saved here, the chat shows them at once.</p>
          <label className={cx('as-sr')} htmlFor={`${id}-text`}>The rules, one step a line</label>
          <textarea id={`${id}-text`} rows={9} value={v} onChange={(e) => setD(e.target.value)} data-testid="cms-as-rules-text" />
          <div className={cx('row')} style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <span className={cx('sub')} data-testid="cms-as-rules-count">{fmt(v.length)} / 4,000</span>
            <span className={cx('sp')} />
            <Btn c="g sm" onClick={() => setD(r.defaultText)} disabled={busy || v === r.defaultText} testId="cms-as-rules-reset">Put back the first wording</Btn>
            <Btn c="vi" onClick={() => void save(v)} disabled={busy || !dirty} testId="cms-as-rules-save">{busy ? 'Saving…' : 'Save'}</Btn>
            <Unsaved on={dirty} />
          </div>
        </div>
        <div className={cx('card as-t1')} data-card data-testid="cms-as-rules-preview">
          <h3>How the customer sees it</h3>
          {s.website.home ? (
            <div className={cx('row')} style={{ gap: 8, marginBottom: 6 }}>
              <label className={cx('sub')} htmlFor={`${id}-reader`}>Read as</label>
              <select id={`${id}-reader`} value={reader} style={{ width: 'auto' }} data-testid="cms-as-rules-reader"
                onChange={(e) => { const x = READERS.find(([k]) => k === e.target.value); if (x !== undefined) setReader(x[0]); }}>
                {READERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
          ) : <p className={cx('sub')} style={{ margin: '0 0 6px' }}>Everyone on another website reads it as a visitor.</p>}
          {preview.state === 'loading' ? <p className={cx('sub')}>Reading…</p> : null}
          {preview.state === 'refused' ? <Note>{preview.error}</Note> : null}
          {preview.state !== 'ok' ? null : (
            <>
              {preview.value.steps.length === 0 ? <p className={cx('sub')}>No steps: the customer sees only the list below.</p> : (
                <ol className={cx('as-ul')} data-testid="cms-as-rules-steps">
                  {/* Read-only, replaced whole on each read. */}
                  {preview.value.steps.map((step, i) => <li key={`step-${i}`}>{step}</li>)}
                </ol>
              )}
              <h4 className={cx('as-h4')}>What the chat does</h4>
              <p className={cx('sub')} style={{ margin: '0 0 4px' }}>Written by the app from this website’s settings, so it changes when they do.</p>
              <ul className={cx('as-ul')} data-testid="cms-as-rules-facts">
                {preview.value.facts.map((f) => <li key={f.key} data-fact={f.key}>{f.text}</li>)}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
