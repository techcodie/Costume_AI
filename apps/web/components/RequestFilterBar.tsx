'use client';

/**
 * NARROWING AN INBOX — words to look for, one production, and the status the
 * tiles above chose — on Tailor Requests and on the workshop's inbox.
 *
 * Every count here is over the requests the page has read: a production chip
 * counts that production's cards, and "Showing N of M" is the cards on screen
 * of the cards read. The chips appear only when more than one production is
 * there to choose between; a production is chosen by its id, so two
 * productions with one title are still two chips.
 */
import { STATUS_LABEL, isFiltered, type RequestCard, type RequestFilter } from '../lib/tailor-requests';

export function RequestFilterBar({ requests, shown, filter, onChange, clearStatus, placeholder }: {
  /** Every request the page read, before any narrowing. */
  requests: readonly RequestCard[];
  /** How many pass the filter. */
  shown: number;
  filter: RequestFilter;
  onChange: (next: RequestFilter) => void;
  /** How the status is let go of: the desk's lives in the address, Tailor Requests' in the page. */
  clearStatus: () => void;
  placeholder: string;
}): React.ReactElement {
  const productions = new Map<string, { title: string; n: number }>();
  for (const c of requests) {
    const p = productions.get(c.project.id);
    productions.set(c.project.id, { title: c.project.title, n: (p?.n ?? 0) + 1 });
  }
  const chips = [...productions.entries()].sort((a, b) => a[1].title.localeCompare(b[1].title) || a[0].localeCompare(b[0]));
  return (
    <div className="trq__filterbar" data-testid="request-filters">
      <label className="trq__search">
        <span className="visually-hidden">Search requests</span>
        <input type="search" className="phx__input" value={filter.q} placeholder={placeholder} data-testid="request-search"
          onChange={(e) => onChange({ ...filter, q: e.target.value })} />
      </label>
      {chips.length < 2 ? null : (
        <div className="tsend__chips" role="group" aria-label="Production" data-testid="request-productions">
          <button type="button" className={`tsend__chip${filter.projectId === null ? ' is-on' : ''}`} aria-pressed={filter.projectId === null}
            data-testid="request-production" data-project="all" onClick={() => onChange({ ...filter, projectId: null })}>
            All productions <span className="tsend__n">{requests.length}</span>
          </button>
          {chips.map(([id, p]) => (
            <button key={id} type="button" className={`tsend__chip${filter.projectId === id ? ' is-on' : ''}`} aria-pressed={filter.projectId === id}
              data-testid="request-production" data-project={id} onClick={() => onChange({ ...filter, projectId: filter.projectId === id ? null : id })}>
              {p.title} <span className="tsend__n">{p.n}</span>
            </button>
          ))}
        </div>
      )}
      {!isFiltered(filter) ? null : (
        <p className="trq__showing" data-testid="request-showing">
          Showing {shown} of {requests.length}
          {filter.status === null ? null : (
            <span className="tsend__badge" data-testid="request-status-filter">
              {STATUS_LABEL[filter.status]}
              <button type="button" className="trq__unfilter" onClick={clearStatus}>
                <span aria-hidden="true">×</span><span className="visually-hidden">Show every status</span>
              </button>
            </span>
          )}
          <button type="button" className="button button--ghost button--sm" data-testid="request-clear"
            onClick={() => { onChange({ ...filter, projectId: null, q: '' }); if (filter.status !== null) clearStatus(); }}>
            Clear filters
          </button>
        </p>
      )}
    </div>
  );
}
