/**
 * EVERY VERSION OF THE BREAKDOWN SENT FOR APPROVAL — on the production's Scenes tab (0233).
 *
 * Where sir asked "where will it be saved?": here, one row per version, newest
 * first by its number, each opening the document exactly as it was sent. Rows
 * are keyed by the version's id. A failed read says so; it is never drawn as
 * "nothing sent".
 */
import Link from 'next/link';

import { utcDateTime } from '../../lib/format';
import { apiFetch, readSession } from '../../lib/proxy';
import { decisionLine, newestDecision, sentToWords, stateWords, type StudioApprovals } from '../../lib/breakdown-approval';

export async function ApprovalHistory({ projectId }: { projectId: string }): Promise<React.ReactElement> {
  const session = await readSession();
  let read: StudioApprovals | null = null;
  if (session !== null) {
    try {
      const r = await apiFetch<StudioApprovals>(session, `/v1/breakdown-approvals?projectId=${encodeURIComponent(projectId)}`);
      read = r.ok ? r.body : null;
    } catch {
      read = null;
    }
  }
  const versions = read === null ? [] : [...read.versions].sort((a, b) => b.version - a.version);
  return (
    <section className="prj__stack" id="breakdown-approvals" aria-labelledby="breakdown-approvals-title" data-testid="approval-history">
      <h2 className="prj__h" id="breakdown-approvals-title">Breakdown sent for approval</h2>
      {read === null ? (
        <p className="prj__note" role="alert" data-testid="approval-history-unreadable">
          The versions sent for approval could not be read. Nothing here is guessed; reload to try again.
        </p>
      ) : versions.length === 0 ? (
        <p className="prj__muted" data-testid="approval-history-none">
          No version of the breakdown has been sent to the director yet. Send one from Scene Studio.
        </p>
      ) : (
        <div className="table-scroll">
          <table className="prj__table">
            <thead>
              <tr><th scope="col">Version</th><th scope="col">Script</th><th scope="col">Sent</th><th scope="col">To</th><th scope="col">Decision</th><th scope="col">Document</th></tr>
            </thead>
            <tbody>
              {versions.map((v) => {
                const last = newestDecision(v.decisions);
                return (
                  <tr key={v.id} data-testid="approval-history-row" data-approval={v.id} data-state={v.state}>
                    <th scope="row">{v.version}</th>
                    <td>{v.scriptFilename ?? 'untitled script'}{v.scriptDeleted ? ' (since deleted)' : ''} · {v.sceneCount} scenes</td>
                    <td>{utcDateTime(v.sentAt)} by {v.sentBy.name}</td>
                    <td>{sentToWords(v)}</td>
                    <td data-testid="approval-history-state">
                      <b>{stateWords(v.state)}</b>
                      {last === null ? null : <> — {decisionLine(last)}</>}
                      {last !== null && last.comment !== null ? <>: <q>{last.comment}</q></> : null}
                      {v.newer === null ? null : <> · replaced by version {v.newer.version}</>}
                    </td>
                    <td><Link className="link" href={`/breakdown/approvals/${v.id}`}>Open version {v.version}</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
