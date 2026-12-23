'use client';

/**
 * HIS TAB 09, RAG OPTIONS, as "Answer options" (the client's assistant v2; 0247). A calm list of what this website's
 * assistant uses to answer, each a plain sentence with the client's own name for it as a small grey tag. Only what is
 * built is listed, and only what can be turned off has a switch; the rest say "Always on". AI-written answers are
 * set in their own tab (Answers and letterhead, 0245) and are shown here as they stand, with a way there.
 *
 * Not listed, because nothing here does them yet: reading scanned PDFs or photos, hybrid search, query rewriting,
 * reranking, hierarchical and graph search, and the assistant acting on its own.
 *
 * Saved to PUT /api/admin/cms/assistant/options with one Save; LIVE, as every tab of a website's own settings.
 */
import '../../../app/cms-assistant-rules.css';

import { useState } from 'react';

import { ASSISTANT_OPTION_KEYS, type AssistantOptionKey, type AssistantOptions, type AssistantRulesAdmin } from '../../../lib/assistant-contract';
import { Btn, Chip, Empty, Sw } from '../bits';
import { cx } from '../format';
import { useLayer } from '../layer';
import { Hb, Unsaved, type TabProps } from './parts';

/** What is always on: the sentence, and the client's name for it. */
const ALWAYS: readonly [string, string, string][] = [
  ['basic', 'Answers come from the passages of your library that best match the question’s words.', 'Basic RAG'],
  ['cited', 'Every answer shows where it comes from: the item, and the page of a PDF.', 'Cited answers'],
  ['lanes', 'A lane reads only the menus it was given, and an item answers only where it was placed.', 'Lane-scoped RAG'],
  ['roles', 'Items for members or staff (Add data) are left out before the search for anyone who may not see them.', 'Role-aware RAG'],
];

/** What can be switched: the sentence, and the client's name for it where his file has one. */
const SWITCHED: Readonly<Record<AssistantOptionKey, readonly [string, string | null]>> = {
  pageFirst: ['The page the visitor is on is read first, before the rest of your library.', null],
  menuSuggestions: ['An answer suggests up to three menus of the site under “You could also visit”.', 'Menu-tag matching'],
  menuLinks: ['Linked menus (Menu links) are read together and suggested together.', 'Cross-menu links'],
  followUps: ['A follow-up such as “and in red?” is read with the last few questions. Only AI-written answers read them.', 'Conversation-aware RAG'],
  visitorFiles: ['A visitor may add a PDF, a Word file or a text file to their chat, read for that chat only.', 'Reference-file RAG'],
  voiceNotes: ['A visitor may add a voice note to their chat; it is turned into words and searched like a document.', 'Transcript RAG'],
  pastedLinks: ['A link pasted into the chat is read, that one page only; the site is not crawled.', 'Web-page RAG'],
};

const same = (a: AssistantOptions, b: AssistantOptions): boolean => ASSISTANT_OPTION_KEYS.every((k) => a[k] === b[k]);

export function AnswerOptionsTab({ s, write, openLetterhead }: TabProps & { openLetterhead: () => void }): React.ReactElement {
  const { toast } = useLayer();
  const [d, setD] = useState<AssistantOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const r = s.rules;
  if (r === undefined) return <Empty>Reading the answer options…</Empty>;
  const v = d ?? r.options;
  const dirty = d !== null && !same(d, r.options);

  const save = async (): Promise<void> => {
    setBusy(true);
    const out = await write<AssistantRulesAdmin>('/options', 'PUT', { options: v });
    setBusy(false);
    if (out.error !== null) { toast(out.error); return; }
    setD(null);
    toast('Answer options saved');
  };

  return (
    <div data-testid="cms-as-options">
      <Hb n="09" t="Answer options" line="What this website’s assistant uses to answer" />
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>
        These are this website’s own. Saved here, its visitors get them at once: there is nothing to publish.
      </p>
      <div className={cx('card')} data-card>
        <ul className={cx('as-optlist')}>
          {ALWAYS.map(([k, line, tag]) => (
            <li key={k} className={cx('as-opt')} data-option={k}>
              <span className={cx('as-opt-line')}>{line} <span className={cx('as-tag')}>{tag}</span></span>
              <Chip t="Always on" tone="g" />
            </li>
          ))}
          <li className={cx('as-opt')} data-option="aiAnswers">
            <span className={cx('as-opt-line')}>
              Answers are written by AI from the passages found, and quote them word for word when AI cannot answer.{' '}
              <span className={cx('as-tag')}>Answers and letterhead</span>
            </span>
            <span className={cx('row')} style={{ gap: 8 }}>
              <Chip t={r.aiAnswers ? 'On' : 'Off'} tone={r.aiAnswers ? 'g' : 'a'} />
              <Btn c="g sm" onClick={openLetterhead} testId="cms-as-options-letterhead">Change it there</Btn>
            </span>
          </li>
          {ASSISTANT_OPTION_KEYS.map((k) => {
            const [line, tag] = SWITCHED[k];
            return (
              <li key={k} className={cx('as-opt')} data-option={k}>
                <span className={cx('as-opt-line')}>{line}{tag === null ? null : <> <span className={cx('as-tag')}>{tag}</span></>}</span>
                <span data-testid={`cms-as-option-${k}`} data-on={v[k] ? 'yes' : 'no'}>
                  <Sw on={v[k]} onChange={(x) => setD({ ...v, [k]: x })} label={line} />
                </span>
              </li>
            );
          })}
        </ul>
        <div className={cx('row')} style={{ gap: 8, marginTop: 12 }}>
          <Btn c="vi" onClick={() => void save()} disabled={busy || !dirty} testId="cms-as-options-save">{busy ? 'Saving…' : 'Save'}</Btn>
          <Unsaved on={dirty} />
        </div>
      </div>
    </div>
  );
}
