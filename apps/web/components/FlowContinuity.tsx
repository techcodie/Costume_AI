/**
 * OPEN QUESTIONS, AT THE FOOT OF THE COSTUME FLOW — sir's 10 December layout.
 *
 * The same panel the Costume workspace shows (`ContinuityQuestions`), with the
 * same read and the same split (lib/costume-boundary.ts). A split here is a
 * `costume_split` in the operation log, exactly as there; then the questions
 * are read again and the chart above is rebuilt from the server, so the new
 * costume appears in the grid and the change list in the same moment the
 * question goes away.
 *
 * Like the workspace's, it only ever asks (continuity-asks-only.spec.ts).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { postCostumeBoundary, readContinuity } from '../lib/costume-boundary';
import { ContinuityQuestions, type ContinuityQuestion } from './ContinuityQuestions';

/**
 * Up to this many questions are shown open, as in sir's design. A long script
 * can raise a hundred, which would bury the chart's foot under one list, so
 * past this the list is folded behind a line that says how many there are.
 */
const OPEN_UP_TO = 6;

export function FlowContinuity({ scriptId }: { scriptId: string }): React.ReactElement {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'loaded' | 'failed'>('idle');
  const [read, setRead] = useState<{ questions: ContinuityQuestion[]; costumesTotal: number }>(
    { questions: [], costumesTotal: 0 },
  );
  /** Which costume is being split — one row says so, not every row. */
  const [splitting, setSplitting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const got = await readContinuity(scriptId);
    if (got === null) { setState('failed'); return; }
    setRead(got);
    setState('loaded');
  }, [scriptId]);

  useEffect(() => { void load(); }, [load]);

  const split = useCallback(async (q: ContinuityQuestion) => {
    setSplitting(q.costumeKey);
    setNotice(null);
    const refused = await postCostumeBoundary(scriptId, 'costume_split', q.character, q.splitAtSceneId);
    if (refused !== null) {
      setNotice(refused);
    } else {
      await load();
      // The chart above is drawn on the server; it is rebuilt, not patched.
      router.refresh();
    }
    setSplitting(null);
  }, [scriptId, load, router]);

  const panel = (
    <ContinuityQuestions
      questions={read.questions}
      costumesTotal={read.costumesTotal}
      state={state}
      busyKey={splitting}
      onSplit={(q) => { void split(q); }}
    />
  );

  return (
    <section className="costume-flow__questions" data-testid="flow-continuity">
      <div className="costume-flow__eyebrow">OPEN QUESTIONS</div>
      {notice !== null ? (
        <p className="costume-flow__note" role="alert" data-testid="flow-continuity-error">
          The split was not recorded: {notice}
        </p>
      ) : null}
      {state === 'loaded' && read.questions.length > OPEN_UP_TO ? (
        <details className="costume-flow__fold" data-testid="flow-continuity-fold">
          <summary className="costume-flow__fold-line">
            {read.questions.length} costumes cross a story day — show the questions
          </summary>
          {panel}
        </details>
      ) : panel}
    </section>
  );
}
