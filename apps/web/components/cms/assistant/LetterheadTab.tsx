'use client';

/**
 * HIS TAB 07, ANSWERS AND LETTERHEAD (the client's assistant v2): whether this website's answers are written by AI
 * from its library, what that may cost in a month, how a long answer is delivered, and the letterhead its PDFs are
 * printed on. Read from and saved to /api/admin/cms/assistant/outputs (0245), with one Save; the database says what
 * is wrong with a field.
 *
 * ONE PER WEBSITE, LIVE: the website picked above the tabs (`?website=`); saved here, its visitors get it at once.
 *
 * Nothing on the letterhead is filled in for the admin: an empty field is left off the PDF, so the PDF never prints
 * a company name, an address or a line nobody wrote. The footer starts as "Prepared by {bot} from your library.",
 * which is true of every answer, and may be changed or emptied.
 */
import { useEffect, useId, useState } from 'react';

import type { AssistantLetterhead, AssistantLongAs, AssistantOutputs, AssistantOutputsInput } from '../../../lib/assistant-contract';
import { getJson, send, type Load } from '../api';
import { Btn, Empty, Note, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { atWebsite } from './model';
import { Hb, Unsaved } from './parts';

const PATH = '/api/admin/cms/assistant/outputs';

/** The form: numbers being typed are kept as typed, and read only on Save. */
interface Draft { aiAnswers: boolean; longAs: AssistantLongAs; longPages: string; capUsd: string; letterhead: AssistantLetterhead }

const draftOf = (o: AssistantOutputs): Draft => ({
  aiAnswers: o.aiAnswers, longAs: o.longAs, longPages: String(o.longPages), capUsd: String(o.capUsd), letterhead: { ...o.letterhead },
});
const same = (a: Draft, b: Draft): boolean => a.aiAnswers === b.aiAnswers && a.longAs === b.longAs && a.longPages === b.longPages
  && a.capUsd === b.capUsd && (Object.keys(a.letterhead) as (keyof AssistantLetterhead)[]).every((k) => a.letterhead[k] === b.letterhead[k]);

function inputOf(d: Draft): { value: AssistantOutputsInput } | { error: string } {
  const longPages = /^\s*\d+\s*$/.test(d.longPages) ? Number(d.longPages) : null;
  if (longPages === null) return { error: 'Long from: a whole number of pages, from 1 to 5000.' };
  const capUsd = /^\s*\d+(\.\d{1,2})?\s*$/.test(d.capUsd) ? Number(d.capUsd) : null;
  if (capUsd === null) return { error: 'The monthly cap is an amount in US dollars, like 10 or 12.50.' };
  const lh = d.letterhead;
  const trimmed: AssistantLetterhead = {
    ...lh, company: lh.company.trim(), tagline: lh.tagline.trim(), address: lh.address.trim(), web: lh.web.trim(),
    accent: lh.accent.trim().toLowerCase(), footer: lh.footer.trim(), signOff: lh.signOff.trim(), confidential: lh.confidential.trim(),
  };
  return { value: { aiAnswers: d.aiAnswers, longAs: d.longAs, longPages, capUsd, letterhead: trimmed } };
}

const LONG: readonly [AssistantLongAs, string, string][] = [
  ['ask', 'Ask me', 'The visitor chooses “Keep in chat” or “Get PDF” at the end of a long answer.'],
  ['chat', 'Chat', 'A long answer stays in the chat, with its PDF under it.'],
  ['pdf', 'PDF', 'The chat shows the first paragraph; the whole answer is offered as a PDF.'],
];

const money = (n: number): string => `US$${n.toFixed(n < 1 && n > 0 ? 4 : 2)}`;

export function LetterheadTab({ website }: { website: string }): React.ReactElement {
  const { toast } = useLayer();
  const id = useId();
  const [load, setLoad] = useState<Load<AssistantOutputs>>({ state: 'loading' });
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const at = atWebsite(PATH, website);
  useEffect(() => {
    setD(null);
    void getJson<AssistantOutputs>(at).then(setLoad);
  }, [at]);

  if (load.state === 'loading') return <Empty>Reading the answers and letterhead…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')}><Note>{load.error}</Note></div>;
  const o = load.value;
  const saved = draftOf(o);
  const v = d ?? saved;
  const dirty = d !== null && !same(d, saved);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]): void => setD({ ...v, [k]: x });
  const setLh = <K extends keyof AssistantLetterhead>(k: K, x: AssistantLetterhead[K]): void => setD({ ...v, letterhead: { ...v.letterhead, [k]: x } });

  const save = async (): Promise<void> => {
    const x = inputOf(v);
    if ('error' in x) { toast(x.error); return; }
    setBusy(true);
    const r = await send<AssistantOutputs>(at, 'PUT', x.value);
    setBusy(false);
    if (r.error !== null || r.value === null) { toast(r.error ?? 'Nothing was changed.'); return; }
    setLoad({ state: 'ok', value: r.value });
    setD(null);
    toast('Answers and letterhead saved');
  };

  const line = (k: 'company' | 'tagline' | 'address' | 'web' | 'footer' | 'signOff' | 'confidential', label: string, hint?: string): React.ReactElement => (
    <div>
      <label className={cx('fl')} htmlFor={`${id}-${k}`}>{label}</label>
      <input id={`${id}-${k}`} type="text" value={v.letterhead[k]} onChange={(e) => setLh(k, e.target.value)} data-lh={k} />
      {hint === undefined ? null : <p className={cx('sub')} style={{ margin: '2px 0 0' }}>{hint}</p>}
    </div>
  );
  const accentOk = /^#[0-9a-f]{6}$/i.test(v.letterhead.accent);

  return (
    <div data-testid="cms-as-outputs">
      <Hb n="07" t="Answers and letterhead" line="AI-written answers, long answers as a PDF, and the paper they are printed on" />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        These are this website’s own. Saved here, its visitors get them at once: there is nothing to publish.
      </p>
      <div className={cx('as-g3')}>
        <div className={cx('card as-t1')} data-card data-testid="cms-out-ai">
          <h3>Answers</h3>
          <div className={cx('row')} style={{ gap: 8 }}>
            <Sw on={v.aiAnswers} onChange={(x) => set('aiAnswers', x)} label="Write answers with AI" />
            <span>Write answers with AI</span>
          </div>
          <p className={cx('sub')} style={{ margin: '4px 0 10px' }} data-testid="cms-out-ai-says">
            {v.aiAnswers
              ? 'On: AI writes each answer from the passages found in this website’s library, and every paragraph names its sources. When AI cannot answer (no AI service, the cap reached, or an answer it could not support), the exact passages are quoted and the reply says so.'
              : 'Off: every answer quotes the library word for word, with its sources.'}
          </p>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-cap`}>Monthly cap for AI answers (US$)</label>
            <input id={`${id}-cap`} type="text" inputMode="decimal" value={v.capUsd} onChange={(e) => set('capUsd', e.target.value)} data-out="capUsd" />
          </div>
          <p className={cx('sub')} style={{ margin: '4px 0 0' }} data-testid="cms-out-month">
            {o.month.calls === 0
              ? 'No AI answers yet this month.'
              : `This month: ${money(o.month.spentUsd)} over ${o.month.calls} answer${o.month.calls === 1 ? '' : 's'}${o.month.unpriced > 0 ? `, ${o.month.unpriced} with no price on file` : ''}.`}
            {o.capReached ? ' The cap is reached: answers are quoted until next month, or until the cap is raised.' : ''}
          </p>
        </div>
        <div className={cx('card as-t2')} data-card data-testid="cms-out-long">
          <h3>Long answers</h3>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-long`}>Long answers as</label>
            <select id={`${id}-long`} value={v.longAs} onChange={(e) => { const x = LONG.find(([k]) => k === e.target.value); if (x !== undefined) set('longAs', x[0]); }} data-out="longAs">
              {LONG.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <p className={cx('sub')} style={{ margin: '2px 0 0' }} data-testid="cms-out-long-says">{LONG.find(([k]) => k === v.longAs)?.[2] ?? ''}</p>
          </div>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-pages`}>Also long when it cites a document of this many pages or more</label>
            <input id={`${id}-pages`} type="text" inputMode="numeric" value={v.longPages} onChange={(e) => set('longPages', e.target.value)} data-out="longPages" />
          </div>
          <p className={cx('sub')} style={{ margin: '4px 0 0' }}>An AI-written answer of more than 250 words or 4 paragraphs is always long.</p>
          <h4 className={cx('as-h4')}>The PDF</h4>
          <div>
            <label className={cx('fl')} htmlFor={`${id}-paper`}>Paper</label>
            <select id={`${id}-paper`} value={v.letterhead.paper} onChange={(e) => setLh('paper', e.target.value === 'Letter' ? 'Letter' : 'A4')} data-lh="paper">
              <option value="A4">A4</option>
              <option value="Letter">US Letter</option>
            </select>
          </div>
          <div className={cx('row')} style={{ marginTop: 8, gap: 8 }}>
            <Sw on={v.letterhead.pageNumbers} onChange={(x) => setLh('pageNumbers', x)} label="Page numbers" /><span>Page numbers</span>
          </div>
          <div className={cx('row')} style={{ marginTop: 8, gap: 8 }}>
            <Sw on={v.letterhead.sourcesTable} onChange={(x) => setLh('sourcesTable', x)} label="Sources table" /><span>Sources table (title, page, link)</span>
          </div>
        </div>
        <div className={cx('card as-t3')} data-card data-testid="cms-out-letterhead">
          <h3>Letterhead</h3>
          <p className={cx('sub')} style={{ margin: '0 0 6px' }}>Left empty, a line is not printed. With a company name, the voice’s “Put it in a PDF” gives this PDF.</p>
          {line('company', 'Company')}
          {line('tagline', 'Tagline')}
          {line('address', 'Address')}
          {line('web', 'Website')}
          <div>
            <label className={cx('fl')} htmlFor={`${id}-accent`}>Accent colour</label>
            <div className={cx('row')} style={{ gap: 8 }}>
              <input id={`${id}-accent`} type="text" placeholder="#1b3a5c" value={v.letterhead.accent} onChange={(e) => setLh('accent', e.target.value)} data-lh="accent" />
              <input type="color" aria-label="Pick the accent colour" value={accentOk ? v.letterhead.accent.toLowerCase() : '#333333'}
                onChange={(e) => setLh('accent', e.target.value.toLowerCase())} />
            </div>
          </div>
          {line('footer', 'Footer', '{bot} becomes the bot’s name.')}
          {line('signOff', 'Sign-off')}
          {line('confidential', 'Confidential line')}
        </div>
      </div>
      <div className={cx('row')} style={{ marginTop: 12, gap: 8 }}>
        <Btn c={dirty ? 'vi' : 'g'} onClick={() => void save()} disabled={!dirty || busy} testId="cms-out-save">Save answers and letterhead</Btn>
        <Unsaved on={dirty} />
      </div>
    </div>
  );
}
