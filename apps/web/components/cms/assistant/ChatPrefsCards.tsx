'use client';

/**
 * A WEBSITE'S SAVED CHATS, ITS VISITORS' FILES, AND ITS CHAT'S LOOK (0244; lib/assistant-chats-contract.ts), as two
 * cards under Websites, for the website picked above them:
 *
 *   Chats and files   one chat per page or one for the whole website; how many days a chat is kept; whether a
 *                     visitor's file answers on the page it was added on or on every page; whether the page's own
 *                     words are searched first or alone; and the largest file a visitor and a member may add.
 *   Look              the chat's colour, font, corners, side and light or dark, with "Use my website's look", and a
 *                     small picture of the chat that changes as they are set.
 *
 * One Save for both: the server checks every value again (app.cms_assistant_chat_prefs_save).
 */
import { useEffect, useId, useState } from 'react';

import type { AssistantChatPrefs, AssistantLook } from '../../../lib/assistant-chats-contract';
import { SYSTEM_FONTS } from '../../../lib/assistant-chats';
import { getJson } from '../api';
import { Btn, Chip, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { atWebsite, PATH } from './model';
import type { Write } from './parts';

type Draft = Omit<AssistantChatPrefs, 'keepDays' | 'visitorFileMB' | 'memberFileMB' | 'look'> & {
  keepDays: string; visitorFileMB: string; memberFileMB: string;
  accentOn: boolean; accent: string; font: string;
  corners: '' | NonNullable<AssistantLook['corners']>; side: NonNullable<AssistantLook['side']>; theme: NonNullable<AssistantLook['theme']>; useSite: boolean;
};

const draftOf = (p: AssistantChatPrefs): Draft => ({
  chatsPer: p.chatsPer, filesOn: p.filesOn, answerFrom: p.answerFrom,
  keepDays: String(p.keepDays), visitorFileMB: String(p.visitorFileMB), memberFileMB: String(p.memberFileMB),
  accentOn: p.look.accent !== undefined, accent: p.look.accent ?? '#9a2a12', font: p.look.font ?? '', corners: p.look.corners ?? '',
  side: p.look.side ?? 'right', theme: p.look.theme ?? 'light', useSite: p.look.useSite !== false,
});

const whole = (v: string, lo: number, hi: number): number | null => {
  const n = Number(v.trim());
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

/** The chat as the look would draw it: its window, a question, an answer and the question box. */
function Preview({ d }: { d: Draft }): React.ReactElement {
  const accent = d.accentOn ? d.accent : '#9a2a12';
  const radius = d.corners === 'none' ? 2 : d.corners === 'small' ? 10 : 22;
  const dark = d.theme === 'dark';
  const font = d.font.trim() === '' ? `'Inter', ${SYSTEM_FONTS}` : `${d.font}, ${SYSTEM_FONTS}`;
  const bubble = { padding: '7px 10px', borderRadius: Math.min(radius, 14), fontSize: 12, maxWidth: '80%' } as const;
  return (
    <div style={{ display: 'flex', justifyContent: d.side === 'left' ? 'flex-start' : 'flex-end', padding: 10, borderRadius: 10, background: '#e9e7f2' }}
      data-testid="cms-as-look-preview" data-side={d.side} data-theme={d.theme}>
      <div style={{ width: 230, borderRadius: radius, overflow: 'hidden', fontFamily: font, background: dark ? '#17162a' : '#fff', color: dark ? '#ecebf7' : '#1b1838',
        boxShadow: '0 14px 30px -18px rgba(22,20,58,.6)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px' }}>
          <span style={{ width: 24, height: 24, borderRadius: '50%', background: accent, flex: 'none' }} />
          <b style={{ fontSize: 13 }}>Assistant</b>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 12px', background: dark ? '#201f36' : '#faf9ff' }}>
          <span style={{ ...bubble, alignSelf: 'flex-end', background: accent, color: '#fff' }}>Do you ship abroad?</span>
          <span style={{ ...bubble, alignSelf: 'flex-start', background: dark ? '#2a2946' : '#f0eff9' }}>We ship to 30 countries. [1]</span>
        </div>
        <div style={{ margin: 10, padding: '7px 10px', borderRadius: Math.min(radius, 999), fontSize: 11.5, color: dark ? '#b5b3d3' : '#6b6a85',
          boxShadow: `inset 0 0 0 1px ${dark ? '#37355a' : '#ebe9f8'}` }}>Ask a question…</div>
      </div>
    </div>
  );
}

export function ChatPrefsCards({ websiteId, home, write }: { websiteId: string; home: boolean; write: Write }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [saved, setSaved] = useState<AssistantChatPrefs | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void getJson<AssistantChatPrefs>(atWebsite(`${PATH}/chat-prefs`, websiteId)).then((r) => {
      if (!live) return;
      if (r.state === 'ok') { setSaved(r.value); setProblem(null); } else if (r.state === 'refused') setProblem(r.error);
    });
    return () => { live = false; };
  }, [websiteId]);

  if (saved === null) {
    return <div className={cx('card')} data-card><h3>Chats and files</h3><p className={cx('sub')}>{problem ?? 'Reading…'}</p></div>;
  }
  const base = draftOf(saved);
  const v = d ?? base;
  const dirty = d !== null && (Object.keys(base) as (keyof Draft)[]).some((k) => d[k] !== base[k]);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]): void => setD({ ...v, [k]: x });

  const save = async (): Promise<void> => {
    const keepDays = whole(v.keepDays, 1, 365), visitorFileMB = whole(v.visitorFileMB, 1, 50), memberFileMB = whole(v.memberFileMB, 1, 100);
    if (keepDays === null) { toast('Keep chats for a whole number of days, from 1 to 365.'); return; }
    if (visitorFileMB === null) { toast('A visitor\'s largest file is a whole number of MB, from 1 to 50.'); return; }
    if (memberFileMB === null) { toast('A member\'s largest file is a whole number of MB, from 1 to 100.'); return; }
    const look: AssistantLook = { side: v.side, theme: v.theme, useSite: v.useSite };
    if (v.accentOn) look.accent = v.accent;
    if (v.font.trim() !== '') look.font = v.font.trim();
    if (v.corners !== '') look.corners = v.corners;
    const body: AssistantChatPrefs = { chatsPer: v.chatsPer, keepDays, filesOn: v.filesOn, answerFrom: v.answerFrom, visitorFileMB, memberFileMB, look };
    setBusy(true);
    const r = await write<AssistantChatPrefs>('/chat-prefs', 'PUT', body);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The settings could not be saved. Try again.'); return; }
    setSaved(r.value);
    setD(null);
    toast('Chats and look saved');
  };

  const radio = <K extends 'chatsPer' | 'filesOn' | 'answerFrom'>(k: K, options: [Draft[K], string][]): React.ReactElement => (
    <div role="radiogroup" aria-labelledby={`${id}-${k}-h`} style={{ display: 'grid', gap: 4, marginTop: 4 }}>
      {options.map(([value, label]) => (
        <label key={value} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
          <input type="radio" name={`${id}-${k}`} checked={v[k] === value} onChange={() => set(k, value)} data-f={`${k}-${value}`} /> {label}
        </label>
      ))}
    </div>
  );

  return (
    <div className={cx('as-g2')} data-testid="cms-as-chat-prefs">
      <div className={cx('card')} data-card>
        <h3>Chats and files</h3>
        <p className={cx('sub')}>Every visitor&apos;s questions are saved, so the chat is there when they come back.</p>
        <label className={cx('fl')} id={`${id}-chatsPer-h`}>Chats</label>
        {radio('chatsPer', [['page', 'One chat for each page'], ['site', 'One chat for the whole website']])}
        <label className={cx('fl')} htmlFor={`${id}-keep`}>Keep chats for (days, 1–365)</label>
        <input id={`${id}-keep`} type="text" inputMode="numeric" value={v.keepDays} onChange={(e) => set('keepDays', e.target.value)} data-f="keepDays" />
        <label className={cx('fl')} id={`${id}-filesOn-h`}>A visitor&apos;s files answer questions</label>
        {radio('filesOn', [['page', 'Only on the page they were added on'], ['site', 'On every page of the website']])}
        <label className={cx('fl')} id={`${id}-answerFrom-h`}>The page the visitor is on</label>
        {radio('answerFrom', [['first', 'Answer from this page first, then the library'], ['only', 'Answer from this page only']])}
        <label className={cx('fl')} htmlFor={`${id}-vmb`}>Largest file a visitor may add (MB, 1–50)</label>
        <input id={`${id}-vmb`} type="text" inputMode="numeric" value={v.visitorFileMB} onChange={(e) => set('visitorFileMB', e.target.value)} data-f="visitorFileMB" />
        <label className={cx('fl')} htmlFor={`${id}-mmb`}>Largest file a signed-in member may add (MB, 1–100)</label>
        <input id={`${id}-mmb`} type="text" inputMode="numeric" value={v.memberFileMB} onChange={(e) => set('memberFileMB', e.target.value)} data-f="memberFileMB" />
        <p className={cx('sub')}>PDF, Word (.docx) and text files. Scanned pages and photos can&apos;t be read yet.</p>
      </div>
      <div className={cx('card')} data-card>
        <h3>Look</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <Sw on={v.useSite} onChange={(on) => set('useSite', on)} label="Use my website's look" />
          <span style={{ fontSize: 13 }}>Use my website&apos;s look{home ? '' : ' (its buttons\' colour and roundness, and its font)'}</span>
        </div>
        <p className={cx('sub')}>What you set below wins over the website&apos;s own look.</p>
        <label className={cx('fl')}>Colour</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sw on={v.accentOn} onChange={(on) => set('accentOn', on)} label="Set the colour" />
          <input type="color" value={v.accent} disabled={!v.accentOn} onChange={(e) => set('accent', e.target.value.toLowerCase())} aria-label="Colour" data-f="accent" />
          <span className={cx('sub')}>{v.accentOn ? v.accent : 'Not set'}</span>
        </div>
        <label className={cx('fl')} htmlFor={`${id}-font`}>Font (a font name; left empty, the chat&apos;s own)</label>
        <input id={`${id}-font`} type="text" value={v.font} placeholder="e.g. Georgia" onChange={(e) => set('font', e.target.value)} data-f="font" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <label className={cx('fl')}>Corners
            <select value={v.corners} onChange={(e) => set('corners', e.target.value as Draft['corners'])} data-f="corners">
              <option value="">As the website</option><option value="none">Square</option><option value="small">Small</option><option value="round">Round</option>
            </select>
          </label>
          <label className={cx('fl')}>Side
            <select value={v.side} onChange={(e) => set('side', e.target.value as Draft['side'])} data-f="side">
              <option value="right">Right</option><option value="left">Left</option>
            </select>
          </label>
          <label className={cx('fl')}>Theme
            <select value={v.theme} onChange={(e) => set('theme', e.target.value as Draft['theme'])} data-f="theme">
              <option value="light">Light</option><option value="dark">Dark</option>
            </select>
          </label>
        </div>
        <div style={{ marginTop: 10 }}><Preview d={v} /></div>
        <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
          <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-chat-prefs-save">Save chats and look</Btn>
          {dirty ? <Chip t="Unsaved changes" tone="a" /> : null}
        </div>
      </div>
    </div>
  );
}
