'use client';

/**
 * A WEBSITE'S VOICE NOTES (0246; sir's tab 10, "Audio recording", "Largest recording (MB, at most 25)", "Longest
 * recording (minutes)"), as one card under Websites beside its chats and files, for the website picked above it:
 * who may send a voice note in the chat (signed-in members, anonymous visitors), the largest and the longest.
 *
 * His defaults: 5 MB and 10 minutes, members yes, anonymous visitors no. A voice note is turned into words by the
 * speech service and counts against the website's daily questions and monthly limit, which the card says.
 * The server checks every value again (app.cms_assistant_voice_prefs_save).
 */
import { useEffect, useId, useState } from 'react';

import type { AssistantVoicePrefs } from '../../../lib/assistant-chats-contract';
import { getJson } from '../api';
import { Btn, Chip, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { atWebsite, PATH } from './model';
import type { Write } from './parts';

interface Draft { maxMB: string; maxMinutes: string; forVisitors: boolean; forMembers: boolean }

const draftOf = (p: AssistantVoicePrefs): Draft => ({
  maxMB: String(p.maxMB), maxMinutes: String(p.maxMinutes), forVisitors: p.forVisitors, forMembers: p.forMembers,
});

const whole = (v: string, lo: number, hi: number): number | null => {
  const n = Number(v.trim());
  return v.trim() !== '' && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

export function VoiceNotesCard({ websiteId, home, write }: { websiteId: string; home: boolean; write: Write }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [saved, setSaved] = useState<AssistantVoicePrefs | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void getJson<AssistantVoicePrefs>(atWebsite(`${PATH}/voice-notes`, websiteId)).then((r) => {
      if (!live) return;
      if (r.state === 'ok') { setSaved(r.value); setProblem(null); } else if (r.state === 'refused') setProblem(r.error);
    });
    return () => { live = false; };
  }, [websiteId]);

  if (saved === null) {
    return <div className={cx('card')} data-card data-testid="cms-as-voice-notes"><h3>Voice notes</h3><p className={cx('sub')}>{problem ?? 'Reading…'}</p></div>;
  }
  const base = draftOf(saved);
  const v = d ?? base;
  const dirty = d !== null && (Object.keys(base) as (keyof Draft)[]).some((k) => d[k] !== base[k]);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]): void => setD({ ...v, [k]: x });

  const save = async (): Promise<void> => {
    const maxMB = whole(v.maxMB, 1, 25);
    const maxMinutes = whole(v.maxMinutes, 1, 60);
    if (maxMB === null) { toast('The largest voice note is a whole number of MB, from 1 to 25.'); return; }
    if (maxMinutes === null) { toast('The longest voice note is a whole number of minutes, from 1 to 60.'); return; }
    const body: AssistantVoicePrefs = { maxMB, maxMinutes, forVisitors: v.forVisitors, forMembers: v.forMembers };
    setBusy(true);
    const r = await write<AssistantVoicePrefs>('/voice-notes', 'PUT', body);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'The voice-note settings could not be saved. Try again.'); return; }
    setSaved(r.value);
    setD(null);
    toast('Voice notes saved');
  };

  const who = (k: 'forMembers' | 'forVisitors', label: string): React.ReactElement => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }} data-v={k}>
      <Sw on={v[k]} onChange={(on) => set(k, on)} label={label} />
      <span style={{ fontSize: 13 }}>{label}</span>
    </div>
  );

  return (
    <div className={cx('card')} data-card data-testid="cms-as-voice-notes">
      <h3>Voice notes</h3>
      <p className={cx('sub')}>
        A voice note (mp3, wav, m4a, or a recording made in the chat) is turned into words by the speech service, and its words are asked as a question.
        What it costs counts against the monthly cap in Answers and letterhead{home ? '' : ', and each one is one of this website’s questions for the day'}.
      </p>
      <label className={cx('fl')}>Who may send one</label>
      {who('forMembers', 'People signed in to this app')}
      {who('forVisitors', 'Anonymous visitors')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
        <div>
          <label className={cx('fl')} htmlFor={`${id}-mb`}>Largest voice note (MB, 1–25)</label>
          <input id={`${id}-mb`} type="text" inputMode="numeric" value={v.maxMB} onChange={(e) => set('maxMB', e.target.value)} data-v="maxMB" />
        </div>
        <div>
          <label className={cx('fl')} htmlFor={`${id}-min`}>Longest voice note (minutes, 1–60)</label>
          <input id={`${id}-min`} type="text" inputMode="numeric" value={v.maxMinutes} onChange={(e) => set('maxMinutes', e.target.value)} data-v="maxMinutes" />
        </div>
      </div>
      <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-as-voice-notes-save">Save voice notes</Btn>
        {dirty ? <Chip t="Unsaved changes" tone="a" /> : null}
      </div>
    </div>
  );
}
