'use client';

/**
 * HIS TAB 08, HUMAN ASSISTANT (the client's assistant v2, 22 December 2026): the calm voice at the bottom of the chat.
 * Her name, her greeting and her quiet line, the English she speaks, her voice, speed, pitch and pause, the seconds she
 * waits in silence before she checks in, and what she may do. Read from and saved to /api/admin/cms/assistant/human
 * (0243), with one Save, as the assistant's other tabs save; the database says what is wrong with a field.
 *
 * ONE PER WEBSITE (0243, as 0242's settings): the website picked above the tabs (`?website=`). Her settings are live:
 * saved here, that website's visitors hear them next, with nothing to publish (the tab says so).
 *
 * "Hear her" reads her greeting in the browser's voice with what is on the form, saved or not, so a change is heard
 * before it is saved. The server's natural voice, when it is on, is tested in Settings ▸ Feature flags.
 *
 * 0246 · HER VOICE ON THIS WEBSITE: the browser's own (free), or the natural voice (a speech service, a little per
 * answer), which is used where the platform's switch is on and for people signed in to this app.
 */
import { useEffect, useId, useRef, useState } from 'react';

import { getJson, send, type Load } from '../api';
import { Btn, Empty, Note, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import type { AssistantVoiceSource } from '../../../lib/assistant-contract';
import { fillName, HUMAN_DEFAULTS, LANG_NAMES, type HumanSettings } from '../../../lib/human-assistant';
import { Speaker } from '../../../lib/speaker';
import { atWebsite } from './model';
import { Hb, Unsaved } from './parts';

const PATH = '/api/admin/cms/assistant/human';

type Saved = HumanSettings & { updatedAt: string };

/** The form: numbers being typed are kept as typed, and read only on Save. */
interface Draft {
  name: string; greeting: string; quietLine: string; lang: HumanSettings['lang']; voice: string;
  rate: number; pitch: number; pauseMs: string; patienceSeconds: string;
  mayOpen: boolean; mayReport: boolean; mayTeam: boolean; showText: boolean;
  voiceSource: AssistantVoiceSource;
}

/** Her fields, and only hers: what the server read back carries `updatedAt` too, which a save does not send. */
const draftOf = (s: HumanSettings): Draft => ({
  name: s.name, greeting: s.greeting, quietLine: s.quietLine, lang: s.lang, voice: s.voice, rate: s.rate, pitch: s.pitch,
  pauseMs: String(s.pauseMs), patienceSeconds: String(s.patienceSeconds),
  mayOpen: s.mayOpen, mayReport: s.mayReport, mayTeam: s.mayTeam, showText: s.showText,
  voiceSource: s.voiceSource ?? 'browser',
});

/** 0246: her two voices, in words an admin reads. */
const VOICE_SOURCES: readonly [AssistantVoiceSource, string][] = [
  ['browser', 'The browser’s own voice (free)'],
  ['natural', 'The natural voice (a speech service, costs a little per answer)'],
];
const same = (a: Draft, b: Draft): boolean => (Object.keys(a) as (keyof Draft)[]).every((k) => a[k] === b[k]);

/** The draft as the API takes it; a sentence for a number that is not one. */
function settingsOf(d: Draft): { value: HumanSettings } | { error: string } {
  const whole = (s: string): number | null => (/^\s*\d+\s*$/.test(s) ? Number(s) : null);
  const pauseMs = whole(d.pauseMs);
  if (pauseMs === null) return { error: 'The pause between sentences is a whole number of milliseconds, from 0 to 3000.' };
  const patienceSeconds = whole(d.patienceSeconds);
  if (patienceSeconds === null) return { error: 'The seconds she waits in silence are a whole number from 3 to 120.' };
  return { value: { ...d, name: d.name.trim(), greeting: d.greeting.trim(), quietLine: d.quietLine.trim(), pauseMs, patienceSeconds } };
}

/** What she understands, in his words: the commands lib/assistant-commands.ts hears. */
const UNDERSTANDS: readonly [string, string][] = [
  ['Say that again', 'repeats her last line'],
  ['Slower · Faster', 'changes how fast she speaks'],
  ['Stop', 'she stops and waits for Speak; tapping Speak while she talks stops her at once'],
  ['Put it in a PDF', 'the last answer as a PDF on this website’s letterhead when Answers and letterhead has a company name; otherwise the chat as a printable PDF'],
  ['Read the summary', 'the last answer, short'],
  ['What did I ask?', 'the questions asked so far'],
  ['Take me to …', 'opens a menu by its name, also in Hinglish (“budget kholo”); a name in no menu, she says so and opens nothing'],
  ['Talk to your team · Book a demo', 'asks “Shall I…? Say yes or no”, then opens the contact page'],
  ['Switch to chat', 'closes her panel'],
  ['What can I do here?', 'the page’s opening and its quick questions'],
];

/** The English voices this browser has, for the Voice list. */
function useBrowserVoices(): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
    const synth = window.speechSynthesis;
    const read = (): void => {
      const all = synth.getVoices().filter((v) => /^en([-_]|$)/i.test(v.lang)).map((v) => v.name);
      setNames([...new Set(all)].sort((a, b) => a.localeCompare(b)));
    };
    read();
    synth.addEventListener('voiceschanged', read);
    return () => synth.removeEventListener('voiceschanged', read);
  }, []);
  return names;
}

export function HumanAssistantTab({ website }: { website: string }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [load, setLoad] = useState<Load<Saved>>({ state: 'loading' });
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [hearing, setHearing] = useState(false);
  const voices = useBrowserVoices();
  const speaker = useRef<Speaker | null>(null);
  const style = useRef<Draft | null>(null);

  const at = atWebsite(PATH, website);
  useEffect(() => {
    void getJson<Saved>(at).then(setLoad);
    return () => speaker.current?.stop();
  }, [at]);

  if (load.state === 'loading') return <Empty>Reading the human assistant…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const saved = draftOf(load.value);
  const v = d ?? saved;
  style.current = v;
  const dirty = d !== null && !same(d, saved);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]): void => setD({ ...v, [k]: x });

  const save = async (): Promise<void> => {
    const x = settingsOf(v);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const r = await send<Saved>(at, 'PUT', x.value);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was changed.'); return; }
    setLoad({ state: 'ok', value: r.value });
    setD(null);
    toast('Human assistant saved');
  };

  const hear = (): void => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) { toast('This browser cannot speak.'); return; }
    if (speaker.current === null) {
      speaker.current = new Speaker({
        onNote: (n) => { if (n !== null) toast(n); },
        serverVoice: () => false,
        style: () => {
          const s = style.current;
          if (s === null) return null;
          const pause = Number(s.pauseMs);
          return { lang: s.lang, voiceName: s.voice, rate: s.rate, pitch: s.pitch, pauseMs: Number.isFinite(pause) ? Math.min(3000, Math.max(0, pause)) : 600 };
        },
      });
    }
    setHearing(true);
    speaker.current.say(fillName(v.greeting, v.name.trim() === '' ? HUMAN_DEFAULTS.name : v.name.trim()), { onDone: () => setHearing(false) });
  };

  const text = (k: 'name', label: string): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}</label>
      <input id={`${id}-${k}`} type="text" value={v[k]} onChange={(e) => set(k, e.target.value)} data-h={k} />
    </div>
  );
  const area = (k: 'greeting' | 'quietLine', label: string, hint: string): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}</label>
      <textarea id={`${id}-${k}`} rows={3} value={v[k]} onChange={(e) => set(k, e.target.value)} data-h={k} />
      <p className={cx('sub')} style={{ margin: '2px 0 0' }}>{hint}</p>
    </div>
  );
  const slider = (k: 'rate' | 'pitch', label: string, min: number, max: number): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}: <b data-testid={`cms-ha-${k}-value`}>{v[k].toFixed(2)}</b></label>
      <input id={`${id}-${k}`} type="range" min={min} max={max} step={0.05} value={v[k]} onChange={(e) => set(k, Math.round(Number(e.target.value) * 100) / 100)}
        data-h={k} style={{ width: '100%' }} />
    </div>
  );
  const number = (k: 'pauseMs' | 'patienceSeconds', label: string): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}</label>
      <input id={`${id}-${k}`} type="text" inputMode="numeric" value={v[k]} onChange={(e) => set(k, e.target.value)} data-h={k} />
    </div>
  );
  const may = (k: 'mayOpen' | 'mayReport' | 'mayTeam' | 'showText', label: string): React.ReactElement => (
    <div className={cx('row')} style={{ marginTop: 8, gap: 8 }} data-may={k}>
      <Sw on={v[k]} onChange={(x) => set(k, x)} label={label} />
      <span>{label}</span>
    </div>
  );
  // A voice saved on another computer, and not on this one, is still shown as the one chosen.
  const voiceNames = v.voice !== '' && !voices.includes(v.voice) ? [v.voice, ...voices] : voices;

  return (
    <div data-testid="cms-as-human">
      <Hb n="08" t="Human assistant" line="A calm voice at the bottom of the chat that answers and takes spoken commands" />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }} data-testid="cms-ha-live">
        These are this website’s own. Saved here, she changes at once for its visitors: there is nothing to publish.
      </p>
      <div className={cx('as-g3')}>
        <div className={cx('card as-t1')} data-card data-testid="cms-ha-who">
          <h3>Who she is</h3>
          {text('name', 'Name')}
          {area('greeting', 'Greeting', '{name} becomes her name.')}
          {area('quietLine', 'What she says when it goes quiet', 'Said once, after the seconds of silence below.')}
          {number('patienceSeconds', 'Seconds of silence before she checks in (3 to 120)')}
        </div>
        <div className={cx('card as-t2')} data-card data-testid="cms-ha-voice">
          <h3>How she sounds</h3>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-lang`}>Speaks</label>
            <select id={`${id}-lang`} value={v.lang} onChange={(e) => { const l = e.target.value; if (l === 'en-IN' || l === 'en-GB' || l === 'en-US') set('lang', l); }} data-h="lang">
              {(Object.keys(LANG_NAMES) as HumanSettings['lang'][]).map((l) => <option key={l} value={l}>{LANG_NAMES[l]}</option>)}
            </select>
          </div>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-voice`}>Voice</label>
            <select id={`${id}-voice`} value={v.voice} onChange={(e) => set('voice', e.target.value)} data-h="voice">
              <option value="">Automatic (a clear, calm voice)</option>
              {voiceNames.map((n) => <option key={n} value={n}>{voices.includes(n) ? n : `${n} (not on this computer)`}</option>)}
            </select>
            <p className={cx('sub')} style={{ margin: '2px 0 0' }}>A named voice is used where the visitor’s browser has it; anywhere else, the clearest one it has.</p>
          </div>
          {slider('rate', 'Speed', 0.6, 1.2)}
          {slider('pitch', 'Pitch', 0.8, 1.2)}
          {number('pauseMs', 'Pause between sentences (milliseconds, 0 to 3000)')}
          <label className={cx('fl')} id={`${id}-source-h`}>Her voice on this website</label>
          <div role="radiogroup" aria-labelledby={`${id}-source-h`} style={{ display: 'grid', gap: 4, marginTop: 4 }} data-testid="cms-ha-source">
            {VOICE_SOURCES.map(([value, label]) => (
              <label key={value} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="radio" name={`${id}-source`} checked={v.voiceSource === value} onChange={() => set('voiceSource', value)} data-h={`voiceSource-${value}`} /> {label}
              </label>
            ))}
          </div>
          <p className={cx('sub')} style={{ margin: '2px 0 0' }} data-testid="cms-ha-source-note">
            The natural voice speaks only where it is switched on in Settings ▸ Feature flags, and only to people signed in to this app.
            Everyone else, including visitors on another website, hears the browser’s voice.
          </p>
          <p style={{ marginTop: 10 }}>
            <Btn c="vi" onClick={hear} disabled={hearing} testId="cms-ha-hear">{hearing ? 'Speaking…' : 'Hear her'}</Btn>
          </p>
          <p className={cx('sub')} style={{ margin: '4px 0 0' }}>Reads her greeting with what is on this form, in this browser’s voice. The natural voice is tested in Settings ▸ Feature flags.</p>
        </div>
        <div className={cx('card as-t3')} data-card data-testid="cms-ha-may">
          <h3>What she may do</h3>
          {may('mayOpen', 'Open a menu when asked')}
          {may('mayReport', 'Make a PDF report of the chat')}
          {may('mayTeam', 'Connect to the team or book a demo')}
          {may('showText', 'Show what she says as text in the chat')}
          <h4 className={cx('as-h4')}>She understands</h4>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }} data-testid="cms-ha-understands">
            {UNDERSTANDS.map(([say, does]) => <li key={say}><b>{say}</b>: {does}</li>)}
          </ul>
          <p className={cx('sub')} style={{ marginTop: 6 }}>Anything else is asked as a question, and answered from the library.</p>
        </div>
      </div>
      <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-ha-save">Save human assistant</Btn>
        <Unsaved on={dirty} />
      </div>
    </div>
  );
}
