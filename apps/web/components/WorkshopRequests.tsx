/**
 * "WHAT DESIGNERS HAVE SENT YOU" (the tailor's Tailor Requests tile; D34) —
 * preview36 completion. On a tailor's own account, Tailor Requests opens with
 * what each studio sent the desks this account keeps, read AS each workshop
 * (GET /v1/me/workshop-requests). Each request opens in its desk. A desk whose
 * read failed says so; it is never drawn as an empty inbox.
 */
import { STATUS_LABEL, type RequestCard } from '../lib/tailor-requests';
import type { Session } from '../lib/api';
import { apiFetch } from '../lib/proxy';

interface DeskRequests { linkId: string; studio: string; workshop: string; unreadable: boolean; requests: RequestCard[] }

const day = (iso: string | null): string => (iso === null ? '' : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }));

export async function WorkshopRequests({ session }: { session: Session }): Promise<React.ReactElement> {
  const r = await apiFetch<{ desks?: DeskRequests[] }>(session, '/v1/me/workshop-requests').catch(() => null);
  const desks = r !== null && r.ok && Array.isArray(r.body.desks) ? r.body.desks : null;
  return (
    <section className="hws__panel" aria-label="Sent to your workshop" data-testid="workshop-requests">
      <h2 className="hws__panel-title">Sent to your workshop</h2>
      {desks === null ? <p className="tprof__error" role="alert" data-testid="workshop-requests-unread">What designers sent you could not be read. Nothing here is guessed; reload to try again.</p>
        : desks.length === 0 ? (
          <p className="prj__muted" data-testid="workshop-requests-none">
            No desk is kept on your account yet. When a production sends you its desk link, open it while signed in and keep it on your account.
          </p>
        ) : (
          <div className="hws__stack">
            {desks.map((d) => (
              <div key={d.linkId} data-testid="workshop-desk" data-link={d.linkId}>
                <p className="phw__crumbs"><b>{d.workshop}</b> <span aria-hidden="true">·</span> <span>from {d.studio}</span></p>
                {d.unreadable ? <p className="tprof__error" role="alert" data-testid="workshop-desk-unread">This desk could not be read just now.</p>
                  : d.requests.length === 0 ? <p className="prj__muted" data-testid="workshop-desk-none">Nothing sent to this desk yet.</p> : (
                    <ul className="phw__grid">
                      {d.requests.map((q) => (
                        <li key={q.id}>
                          <a className="phw__card" href={`/api/workshop-desks/open?desk=${encodeURIComponent(d.linkId)}&next=${encodeURIComponent(`/tailor/requests/${q.id}`)}`}
                            data-testid="workshop-request" data-request={q.id}>
                            <span className={`trq__pill is-${q.status}`}>{STATUS_LABEL[q.status]}</span>
                            <b className="phw__title">{q.subject}</b>
                            <span className="phw__sub">{q.project.title}{q.sender.kind === 'member' ? ` · ${q.sender.name}` : ''}</span>
                            {q.updatedAt === null ? null : <span className="phw__sub">{day(q.updatedAt)}</span>}
                            <span className="phw__go">Open in the desk →</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            ))}
          </div>
        )}
    </section>
  );
}
