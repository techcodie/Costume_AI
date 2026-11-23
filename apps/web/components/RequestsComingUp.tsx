/**
 * COMING UP — the open requests that have a due date, nearest first: what is
 * late and what is due this week, on the workshop's inbox and on Tailor
 * Requests.
 *
 * Built from the same cards the page shows, and only once they have been read:
 * before that it renders nothing rather than a quiet week. A done request is
 * never late, so it is not listed; an open one with no due date cannot be
 * placed in time, so it is counted under the list rather than dropped from it.
 * The order is this strip's own sort — by day, then by the request's id, so
 * two jobs due the same day keep their places between reads.
 *
 * `folded` draws it as one line that opens (Tailor Requests, where preview36
 * puts the cards straight under the tabs — the designer's pages as
 * preview36, 24 November 2026); the workshop's desk keeps it open.
 */
import Link from 'next/link';

import { daysFromToday, dueWords, type RequestCard } from '../lib/tailor-requests';

const SHOWN = 5;

export function RequestsComingUp({ requests, hrefOf, showVendor, partialOf, folded = false }: {
  requests: readonly RequestCard[];
  hrefOf: (c: RequestCard) => string;
  /** The workshop's name on each row; off on a workshop's own desk, where every job is theirs. */
  showVendor: boolean;
  /** The list is the newest N of more: the counts say they cover those N. Null when the list is whole. */
  partialOf: number | null;
  /** One line — "Coming up" and the counts — that opens to the rows. Absent, it is drawn open, as before. */
  folded?: boolean;
}): React.ReactElement | null {
  const open = requests.filter((c) => c.status !== 'done');
  const dated = open
    .flatMap((c) => {
      const days = c.dueOn === null ? null : daysFromToday(c.dueOn);
      return days === null ? [] : [{ c, days }];
    })
    .sort((a, b) => a.days - b.days || a.c.id.localeCompare(b.c.id));
  if (dated.length === 0) return null;
  const overdue = dated.filter((x) => x.days < 0).length;
  const week = dated.filter((x) => x.days >= 0 && x.days <= 7).length;
  const undated = open.length - dated.length;
  const summary = [
    overdue === 0 ? null : `${overdue} overdue`,
    `${week} due in the next 7 days`,
    undated === 0 ? null : `${undated} open without a due date`,
  ].filter((x): x is string => x !== null).join(' · ');
  const head = (
    <div className="trq__soon-head">
      <h3 id="coming-up-title">Coming up</h3>
      <p data-testid="coming-up-summary">{summary}{partialOf === null ? '' : ` — among the newest ${partialOf}`}</p>
    </div>
  );
  const rows = (
    <>
      <ol className="trq__soon-list">
        {dated.slice(0, SHOWN).map(({ c }) => {
          const due = dueWords(c.dueOn, c.status);
          return (
            <li key={c.id} className={`is-${due.tone}`} data-testid="coming-up-row" data-request={c.id} data-tone={due.tone}>
              <span className={`trq__when is-${due.tone}`}>{due.text}</span>
              <Link href={hrefOf(c)}>{c.subject}</Link>
              <small>{c.project.title}{showVendor ? ` · ${c.vendor.name}` : ''}</small>
            </li>
          );
        })}
      </ol>
      {dated.length > SHOWN ? <p className="tsend__hint" data-testid="coming-up-more">And {dated.length - SHOWN} more open with a due date.</p> : null}
    </>
  );
  if (folded) {
    return (
      <details className="trq__soon is-folded" data-testid="coming-up">
        <summary data-testid="coming-up-open">{head}</summary>
        {rows}
      </details>
    );
  }
  return (
    <section className="trq__soon" aria-labelledby="coming-up-title" data-testid="coming-up">
      {head}
      {rows}
    </section>
  );
}
