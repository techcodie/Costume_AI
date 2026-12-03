/**
 * THE GETTING-STARTED CHECKLIST, on Home.
 *
 * ── BUILT ONLY FROM STATE THE APP REALLY HAS ──
 *
 * Every row is a fact the server returned on this request:
 *
 *   - a script exists           the draft list
 *   - the six breakdown stages  `GET /v1/scripts/:id/stages`, the API's own
 *                               labels and its own `detail` wording, which
 *                               already carries its denominator
 *   - characters measured       the roster: N of M with measurements
 *   - budget rates entered      `GET /v1/projects/:id/rate-card` → canEstimate
 *
 * Nothing the app cannot know is on it — whether a sheet was printed, whether
 * a fitting happened. A read that FAILED renders as "could not be checked",
 * never as not done: an unread stage and an unfinished one send a person to
 * different places.
 *
 * Each stage links where `StageBar` already sends it (`STAGE_WHERE`), so the
 * checklist and the stage bar can never point the same stage at two pages.
 *
 * FOLDED BY DEFAULT (Update 2, Prompt 2b, C.7): one line — "Getting started ·
 * N of M done", a thin bar and Show steps — so Home is calm on every visit
 * after the first. Opening it is remembered.
 *
 * Hideable, and brought back from Help. Both flags are browser storage, read
 * inside try/catch: a private window must still show the checklist.
 */
'use client';

import { useEffect, useState } from 'react';

import { CHECKLIST_HIDDEN_KEY, SHOW_CHECKLIST_EVENT } from './HelpPanel';
import { NavIcon } from './NavIcon';
import { STAGE_WHERE } from './StageBar';

export interface ChecklistData {
  hasScript: boolean;
  /** Null when no script exists, or the read failed (`stagesFailed`). */
  stages: { key: string; label: string; done: boolean; detail: string }[] | null;
  stagesFailed: boolean;
  /** Null when the roster could not be read. */
  measured: { measured: number; total: number } | null;
  /** Null when the rate card could not be read. */
  ratesEntered: boolean | null;
  /** The draft the stages belong to, carried on stage links. */
  scriptId: string | null;
}

type Row = {
  key: string;
  label: string;
  state: 'done' | 'todo' | 'unknown';
  detail: string;
  href: string;
};

function rows(d: ChecklistData): Row[] {
  const withScript = (href: string): string => (
    d.scriptId === null ? href : `${href}?script=${encodeURIComponent(d.scriptId)}`
  );
  const out: Row[] = [{
    key: 'script',
    label: 'Upload a script',
    state: d.hasScript ? 'done' : 'todo',
    detail: d.hasScript ? 'A script is uploaded.' : 'Nothing else can start until there is one.',
    href: '/scene',
  }];
  if (d.stages !== null) {
    for (const s of d.stages) {
      out.push({
        key: `stage-${s.key}`,
        label: s.label,
        state: s.done ? 'done' : 'todo',
        detail: s.detail,
        href: withScript(STAGE_WHERE[s.key]?.href ?? '/costume'),
      });
    }
  } else if (d.hasScript && d.stagesFailed) {
    out.push({
      key: 'stages', label: 'Breakdown steps', state: 'unknown',
      detail: 'Could not be checked — the stage list did not load. Reload to try again.',
      href: '/scene',
    });
  }
  out.push(d.measured === null ? {
    key: 'measured', label: 'Measure the cast', state: 'unknown',
    detail: 'Could not be checked — the cast list did not load.', href: '/measurements',
  } : {
    key: 'measured',
    label: 'Measure the cast',
    state: d.measured.total > 0 && d.measured.measured === d.measured.total ? 'done' : 'todo',
    detail: d.measured.total === 0
      ? 'No characters yet — they come from the script.'
      : `${d.measured.measured} of ${d.measured.total} characters measured.`,
    href: '/measurements',
  });
  out.push(d.ratesEntered === null ? {
    key: 'rates', label: 'Enter budget rates', state: 'unknown',
    detail: 'Could not be checked — the rate card did not load.', href: '/budget/plan',
  } : {
    key: 'rates',
    label: 'Enter budget rates',
    state: d.ratesEntered ? 'done' : 'todo',
    detail: d.ratesEntered
      ? 'Rates are entered, so costumes can be estimated.'
      : 'No rates yet, so nothing can be estimated.',
    href: '/budget/plan',
  });
  return out;
}

const OPEN_KEY = 'costumeai.checklist.open';

export function GettingStarted({ data }: { data: ChecklistData }): React.ReactElement | null {
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(CHECKLIST_HIDDEN_KEY) === '1');
      setOpen(window.localStorage.getItem(OPEN_KEY) === '1');
    } catch { /* shown, folded */ }
    const show = (): void => { setHidden(false); setOpen(true); };
    window.addEventListener(SHOW_CHECKLIST_EVENT, show);
    return () => window.removeEventListener(SHOW_CHECKLIST_EVENT, show);
  }, []);

  const remember = (next: boolean): void => {
    setOpen(next);
    try { window.localStorage.setItem(OPEN_KEY, next ? '1' : '0'); } catch { /* not remembered */ }
  };

  const list = rows(data);
  const done = list.filter((r) => r.state === 'done').length;

  if (hidden) {
    return (
      <p className="home__hidden-note" data-testid="checklist-hidden">
        The getting-started checklist is hidden. Bring it back from <b>Help</b>.
      </p>
    );
  }

  const percent = list.length === 0 ? 0 : Math.round((done / list.length) * 100);
  return (
    <section
      className={`panel home__checklist${open ? '' : ' is-folded'}`}
      id="getting-started"
      aria-labelledby="checklist-title"
      data-testid="checklist"
      data-tour="checklist"
      data-open={open ? 'true' : 'false'}
    >
      <div className="home__checklist-head">
        <h2 className="home__checklist-title" id="checklist-title">
          Getting started · <span data-testid="checklist-count">{done} of {list.length} done</span>
        </h2>
        <span className="home__progress" role="progressbar" aria-valuemin={0} aria-valuemax={list.length}
          aria-valuenow={done} aria-label="Getting started">
          <span className="home__progress-fill" style={{ width: `${percent}%` }} />
        </span>
        <button
          type="button"
          className="button button--ghost button--small"
          data-testid="checklist-toggle"
          aria-expanded={open}
          aria-controls="checklist-steps"
          onClick={() => remember(!open)}
        >
          {open ? 'Hide steps' : 'Show steps'}
        </button>
      </div>
      {open ? (<>
      <ol className="home__checklist-list" id="checklist-steps">
        {list.map((r) => (
          <li key={r.key} className="home__check" data-testid="checklist-item" data-item={r.key} data-state={r.state}>
            <span className={`home__check-mark is-${r.state}`} aria-hidden="true">
              {r.state === 'done' ? <NavIcon name="check" /> : null}
            </span>
            <span className="visually-hidden">
              {r.state === 'done' ? 'Done: ' : r.state === 'unknown' ? 'Not checked: ' : 'To do: '}
            </span>
            <span className="home__check-body">
              <a className="home__step-link" href={r.href}>{r.label}</a>
              <span className="home__check-detail">{r.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="button button--ghost button--small home__hide"
        data-testid="checklist-hide"
        onClick={() => {
          setHidden(true);
          try { window.localStorage.setItem(CHECKLIST_HIDDEN_KEY, '1'); } catch { /* not remembered */ }
        }}
      >
        Hide checklist
      </button>
      </>) : null}
    </section>
  );
}
