/**
 * WHAT HAS BEEN SPENT, shown where spending happens.
 *
 * Until this existed the only record of any charge was
 * `.local/spend-ledger.jsonl` — a file on one developer's machine. A user saw
 * an estimate before every run and could never see a total. The ceiling
 * protected them; the receipt did not exist for them.
 *
 * It renders beside the buttons that spend, not on a settings page, because the
 * moment the figure is worth knowing is the moment before pressing.
 *
 * ── THREE STATES, AND ZERO IS NOT THE DEFAULT ──
 *
 *   nothing recorded   "nothing spent yet", which is a true statement about a
 *                      ledger that exists and is empty
 *   a total            the figure, with what it covers
 *   UNKNOWN charges    a model with no price on file billed something nobody
 *                      can price. Reported ALONGSIDE the total rather than
 *                      folded into it — see spend/usage.ts
 *
 * ── THE FIGURE IS ORG-WIDE, AND THE LABEL NOW SAYS SO ──
 *
 * `GET /v1/spend` is `orgRoute(spendFor(tx))`. There is no script filter and no
 * project filter, because `usage_events` carries neither column — only
 * `org_id`, `kind`, tokens, `cost_usd` and `ts`.
 *
 * This component renders inside `/costume`, which IS script-scoped: it shows
 * one selected draft, and every other number on the page belongs to that draft.
 * So the same panel was mixing two scopes with nothing to tell them apart. On
 * the development org it read "15 images" for a script that has 10 — the other
 * 5 belong to the second draft in the same project.
 *
 * The label is the fix, not a filter. Filtering needs `script_id` on
 * `usage_events`, which is a migration and a backfill of rows whose script can
 * only be guessed at now. Until then the honest move is to say which question
 * the number answers, because a right number under a wrong label is a wrong
 * number to the person reading it. Recorded in `docs/what-is-built.md`.
 *
 * ── AND THE UNACCOUNTED LINE ──
 *
 * The API reports the total spent beside the total recorded on domain rows. A
 * gap means money was spent whose work did not land: §4, a write that fails
 * after the model ran has already spent it, and this project has lost $0.0168
 * that way. That gap has never been visible anywhere. It is shown when it is
 * non-zero and hidden when it is not, because a permanently-zero field teaches
 * a reader to ignore it.
 */
'use client';

import { useEffect, useState } from 'react';

import { apiUsd } from '../lib/money';
import { MoneyFigure } from './MoneyFigure';

export interface SpendTotal {
  totalUsd: number | null;
  unpricedEvents: number;
  byKind: { kind: string; events: number; usd: number | null }[];
  recordedOnRowsUsd: number | null;
  unaccountedUsd: number | null;
  since: string | null;
}

const KIND: Record<string, string> = {
  analysis: 'scene analysis',
  look: 'costume looks',
  image: 'images',
};

export function SpendMeter(): React.ReactElement | null {
  const [spend, setSpend] = useState<SpendTotal | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void fetch('/api/spend')
      .then((r) => (r.ok ? r.json() as Promise<SpendTotal> : Promise.reject(new Error(String(r.status)))))
      .then((body) => { if (live) { setSpend(body); setFailed(false); } })
      // A failed read is not "nothing spent". Same rule as the budget panel.
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  if (failed) {
    return (
      <p className="spend spend--failed" data-testid="spend-unavailable">
        Spend to date could not be loaded — this is a failed request, not a total of zero.
      </p>
    );
  }
  if (spend === null) return null;

  return (
    /*
      DATA ATTRIBUTES, NO VISIBLE CHANGE. Three pages render this meter and
      one of them (/costume) puts it above rupees; the attributes let that
      page's audit prove every dollar figure is marked as API spend in USD
      without this component's text moving under the other two.
    */
    <div className="spend" data-testid="spend-meter" data-money="api-spend" data-currency="USD" data-scope="org">
      <span className="spend__label">SPENT TO DATE · ALL SCRIPTS IN THIS ORGANISATION</span>
      {spend.totalUsd === null ? (
        <span className="spend__total" data-testid="spend-total">
          nothing spent yet
        </span>
      ) : (
        <span className="spend__total" data-testid="spend-total">
          <MoneyFigure usd={apiUsd(spend.totalUsd)} kind="api-spend" />
        </span>
      )}
      {spend.byKind.length > 0 ? (
        <span className="spend__breakdown">
          {spend.byKind.map((k) => (
            <span key={k.kind}>
              {k.events} {KIND[k.kind] ?? k.kind}
              {k.usd === null
                ? ' · cost UNKNOWN'
                : <> · <MoneyFigure usd={apiUsd(k.usd)} kind="api-spend" /></>}
            </span>
          ))}
        </span>
      ) : null}
      {spend.unpricedEvents > 0 ? (
        <span className="spend__unknown" data-testid="spend-unpriced">
          ⚠ {spend.unpricedEvents} charge{spend.unpricedEvents === 1 ? '' : 's'} could not be
          priced — a model with no price on file. The total above is LOWER than what was billed.
        </span>
      ) : null}
      {spend.unaccountedUsd !== null && spend.unaccountedUsd > 0 ? (
        <span className="spend__unknown" data-testid="spend-unaccounted">
          ⚠ <MoneyFigure usd={apiUsd(spend.unaccountedUsd)} kind="api-spend" /> was spent on
          work that did not save. The money
          leaves when the model answers, not when the write commits.
        </span>
      ) : null}
    </div>
  );
}
