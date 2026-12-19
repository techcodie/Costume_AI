'use client';

/**
 * His tab 05, Bot messages: every fixed line the customer can see, in his three groups, with a preview of the one
 * you are on. `{bot}` becomes the bot's name. Saved together with Settings' basics, as the contract's one PUT takes
 * both; this tab sends the basics as they are saved.
 */
import { useState } from 'react';

import type { AssistantMessageKey, AssistantMessages } from '../../../lib/assistant-contract';
import { Btn } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { fill, MESSAGE_GROUPS, MESSAGE_LABEL, sameMessages, SIRS_MESSAGES } from './model';
import { Hb, Unsaved, type TabProps } from './parts';

/** The short lines (button words, the label above links) get a short box. */
const SHORT: readonly AssistantMessageKey[] = ['team', 'demo', 'visit'];

export function MessagesTab({ s, write }: TabProps): React.ReactElement {
  const { toast } = useLayer();
  const [d, setD] = useState<AssistantMessages | null>(null);
  const [cur, setCur] = useState<AssistantMessageKey>('nudge');
  const [busy, setBusy] = useState(false);
  const v = d ?? s.messages;
  const dirty = d !== null && !sameMessages(d, s.messages);
  const bot = s.settings.bot;

  const save = async (): Promise<void> => {
    const empty = MESSAGE_GROUPS.flatMap(([, rows]) => rows).find(([k]) => v[k].trim() === '');
    if (empty !== undefined) { toast(`Write the “${empty[1]}” line first`); return; }
    setBusy(true);
    const r = await write<{ ok: true }>('/settings', 'PUT', { settings: s.settings, messages: v });
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    setD(null);
    toast('Messages saved');
  };

  return (
    <>
      <Hb n="05" t="Bot messages" line="Fixed lines the customer sees · click one to preview it" />
      <div className={cx('as-g2')}>
        <div data-testid="cms-as-messages">
          {MESSAGE_GROUPS.map(([group, rows], gi) => (
            <div key={group} className={cx(`card as-t${gi + 1}`)} data-card style={{ marginBottom: 14 }}>
              <h3>{group}</h3>
              {rows.map(([k, label]) => (
                <div key={k}>
                  <label className={cx('as-ml')} htmlFor={`cms-as-msg-${k}`}>{label}</label>
                  <textarea id={`cms-as-msg-${k}`} rows={SHORT.includes(k) ? 1 : 2} value={v[k]} data-msg={k}
                    onFocus={() => setCur(k)} onChange={(e) => { setCur(k); setD({ ...v, [k]: e.target.value }); }} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className={cx('as-sticky')}>
          <div className={cx('card')} data-card>
            <h3>Preview</h3>
            <p className={cx('sub')} data-testid="cms-as-preview-label">{MESSAGE_LABEL[cur]}</p>
            <div className={cx('as-bubble')} data-testid="cms-as-preview" data-msg={cur}>{fill(v[cur], bot)}</div>
            {cur === 'nudge' || cur === 'confused' ? (
              <div className={cx('row')} style={{ marginTop: 8, gap: 6 }} data-testid="cms-as-preview-buttons">
                <span className={cx('btn ok sm')}>{v.team}</span><span className={cx('btn ok sm')}>{v.demo}</span>
              </div>
            ) : null}
            <p className={cx('sub')} style={{ marginTop: 10 }}>{'{menu}'} becomes the menu name, {'{bot}'} the bot’s name.</p>
            <div className={cx('row')} style={{ gap: 8, flexWrap: 'wrap' }}>
              <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-messages-save">Save messages</Btn>
              <Btn onClick={() => { setD({ ...SIRS_MESSAGES }); toast('The original wording is back in the boxes. Press Save messages to keep it.'); }} testId="cms-as-messages-reset">Reset all messages</Btn>
              <Unsaved on={dirty} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
