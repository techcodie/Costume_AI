/**
 * ONE VERSION OF THE COSTUME BREAKDOWN, AS IT WAS SENT FOR APPROVAL (0233) —
 * the document itself, printed by both of the pages that open one:
 *
 *   /breakdown/approvals/<id>           the studio, and a director signed in
 *   /breakdown/approvals/link/<token>   a director without an account, by link
 *
 * One component, so the two cannot print the same version two ways. What
 * differs between them comes in as props: the way back, whether the newer
 * version can be opened from here, and where a decision is posted.
 *
 * What it prints is frozen — the stored document, by the same table as the
 * Master Costume Breakdown — never rebuilt from today's script.
 */
import Link from 'next/link';

import { numbersAnyScene, utcDateTime } from '../../lib/format';
import { HeadingFraction } from '../../lib/breakdown-export';
import {
  LINK_ONLY_LISTED, NOBODY_RECORDED, changeLines, decisionLine, newestDecision, provenanceGroups, recipientEntries, stateWords,
  type FrozenBreakdown, type OneVersion,
} from '../../lib/breakdown-approval';
import { BreakdownCaveats, BreakdownLegend, BreakdownTable } from './BreakdownSheet';
import { ApprovalDecision } from './ApprovalDecision';
import { SamplePrintNote } from '../SamplePrintNote';
import { PrintButtonClient } from '../../app/measurements/specs/[id]/print/PrintButtonClient';

export function ApprovalDocument({ one, doc, nav, newerHref, decideAction, pdfHref }: {
  one: OneVersion;
  doc: FrozenBreakdown;
  /** The no-print line above the document: the way back, or what a director's link is. */
  nav: React.ReactNode;
  /** The newer version's page, or null where it cannot be opened from here (a link names one version only). */
  newerHref: string | null;
  /** Where the decision is posted; the signed-in route when undefined. */
  decideAction?: string;
  /** This version as a PDF file, drawn on the server (lib/approval-pdf-response.ts). */
  pdfHref: string;
}): React.ReactElement {
  const { summary } = one;
  const latest = newestDecision(summary.decisions);
  const anyStoryDay = doc.scenes.some((s) => s.storyDay !== null);
  const changes = one.changesSincePrevious === null ? null : changeLines(one.changesSincePrevious, numbersAnyScene(doc.scenes));
  const decides = one.viewer === 'director' || one.viewer === 'link';
  // The same entries the PDF prints (lib/breakdown-approval.ts), so the two cannot list the recipients two ways.
  const recipients = recipientEntries(summary);

  return (
    <main className="print-sheet bd" data-testid="approval-doc" data-approval={summary.id} data-state={summary.state} data-version={summary.version}>
      <nav className="no-print bd__back">{nav}</nav>
      {/* The document to keep and send on: the same version, numbered "Page x of y", named for the production and
          version. Printing the page stays for whoever wants paper now; a browser's print adds its own headers. */}
      <div className="no-print print-sheet__toolbar approval-pdf" data-testid="approval-pdf">
        <a className="button" href={pdfHref} download data-testid="approval-pdf-download">Download PDF</a>
        <span className="print-sheet__note">A4, every page numbered, version {summary.version} as it was sent.</span>
      </div>
      <PrintButtonClient />

      <header className="print-sheet__header">
        {/* The studio's printed name as it was when the version was sent: the letterhead is part of what was sent. */}
        <div className="print-sheet__org" data-testid="approval-letterhead">{doc.studioName}</div>
        <SamplePrintNote demo={doc.sample} />
        <h1 className="print-sheet__title">Costume breakdown — for approval</h1>

        <dl className="print-sheet__meta">
          <dt>Production</dt>
          <dd data-testid="approval-production">{doc.projectTitle}</dd>

          <dt>Version</dt>
          <dd data-testid="approval-version">{summary.version}</dd>

          <dt>Sent</dt>
          <dd>{utcDateTime(summary.sentAt)} by {summary.sentBy.name}</dd>

          <dt>To</dt>
          <dd data-testid="approval-to">
            {/* A send names at least one person (checkSend), so an empty list is a record gone missing: said, never filled in. */}
            {recipients.length === 0 ? NOBODY_RECORDED : (
              <>
                {recipients.map((r, i) => (
                  <span key={`${r.kind}:${r.id}`} {...(r.kind === 'person' ? { 'data-person': r.id } : { 'data-link': r.id })}>
                    {i > 0 ? '; ' : ''}{r.text}
                  </span>
                ))}
                {/* A link is told of itself only, so the list says it is not everyone the version went to. */}
                {one.viewer === 'link' ? <span data-testid="approval-to-link-only">{LINK_ONLY_LISTED}</span> : null}
              </>
            )}
          </dd>

          <dt>Script</dt>
          <dd>
            {doc.scriptFilename ?? 'untitled script'}
            {summary.scriptDeleted ? ' — since deleted; this version keeps what was sent' : null}
          </dd>

          <dt>Scenes</dt>
          <dd data-testid="approval-scene-count">{doc.scenes.length}</dd>

          {/* docs/story-day.md §8(c): the day count never appears without the fraction. */}
          <dt>Story days</dt>
          <dd>
            {doc.storyDayCount === null ? 'none — the script never stated a time' : `${doc.storyDayCount}`}
            <HeadingFraction timed={doc.headingsTimed} />
          </dd>

          <dt>Page count basis</dt>
          <dd>{doc.allEighthsMeasured ? 'eighths measured from the document' : 'eighths ESTIMATED from line counts on at least one scene'}</dd>

          <dt>Read</dt>
          <dd>{utcDateTime(doc.builtAt)} · parser {doc.parserVersion ?? 'unknown'}</dd>
        </dl>

        {summary.message === null ? null : (
          <p className="print-sheet__block" data-testid="approval-message">
            <b>Message from {summary.sentBy.name}:</b> “{summary.message}”
          </p>
        )}

        {summary.newer === null ? null : (
          <p className="bd__caveats" role="note" data-testid="approval-superseded">
            <b>A newer version has been sent:</b>{' '}
            {newerHref === null
              ? <>version {summary.newer.version}. Ask the costume team for the link to it.</>
              : <><Link className="link" href={newerHref}>version {summary.newer.version}</Link>.</>}
            {' '}This one is kept as it was and can no longer be decided.
          </p>
        )}

        {/* THE DECISIONS, PRINTED. Who decided, in which role, when, and what they said — every round, oldest first. */}
        <section className="bd__caveats" aria-labelledby="approval-decisions-title" data-testid="approval-decisions">
          <h2 className="bd__caveats-title" id="approval-decisions-title">Decision</h2>
          <p data-testid="approval-state" data-state={summary.state}>
            <b>{stateWords(summary.state)}</b>
            {latest === null ? null : <> — {decisionLine(latest)}</>}
          </p>
          {summary.decisions.length === 0 ? null : (
            <ol>
              {[...summary.decisions].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((d) => (
                <li key={d.id} data-testid="approval-decision" data-decision={d.id} data-kind={d.kind} data-via-link={d.viaLink ? 'true' : 'false'}>
                  {decisionLine(d)}
                  {d.comment === null ? null : <>: <q data-testid="approval-decision-comment">{d.comment}</q></>}
                </li>
              ))}
            </ol>
          )}
        </section>

        {one.canDecide ? <ApprovalDecision approvalId={summary.id} version={summary.version} {...(decideAction === undefined ? {} : { action: decideAction })} /> : null}
        {!one.canDecide && decides && one.decideRefusal !== null ? (
          <p className="no-print print-sheet__note" data-testid="approval-decide-refused">{one.decideRefusal}</p>
        ) : null}

        <section className="print-sheet__block" aria-labelledby="approval-changes-title" data-testid="approval-changes">
          <h2 className="print-sheet__section-title" id="approval-changes-title">
            {one.previous === null ? 'The first version sent' : `Changes since version ${one.previous.version}`}
          </h2>
          {one.previous === null ? (
            <p className="print-sheet__note">This is the first version of this production’s breakdown sent for approval.</p>
          ) : changes === null || one.changesSincePrevious === null ? (
            <p className="print-sheet__note" data-testid="approval-changes-uncompared">
              Version {one.previous.version} was saved in another format, so the two are not compared here.
            </p>
          ) : (
            <>
              <p className="print-sheet__note" data-testid="approval-changes-count">
                {changes.length === 0
                  ? `No scene changed: all ${one.changesSincePrevious.unchanged} scenes read as they did in version ${one.previous.version}.`
                  : `${changes.length} of ${doc.scenes.length + one.changesSincePrevious.removed.length} scenes differ from version ${one.previous.version}; ${one.changesSincePrevious.unchanged} are as they were. Scenes are matched by their identity, never by their place in the list.`}
              </p>
              {changes.length === 0 ? null : (
                <ul>
                  {changes.map((c) => <li key={c.key} data-testid="approval-change" data-kind={c.kind}>{c.text}</li>)}
                </ul>
              )}
            </>
          )}
        </section>

        {one.provenance === null ? null : (
          <section className="bd__caveats" aria-labelledby="approval-made-title" data-testid="approval-provenance">
            <h2 className="bd__caveats-title" id="approval-made-title">How this breakdown was made</h2>
            {provenanceGroups(one.provenance).map((g) => (
              <div key={g.key} data-testid="approval-provenance-group" data-group={g.key}>
                <p><strong>{g.title}</strong></p>
                <ul>{g.lines.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            ))}
          </section>
        )}

        <BreakdownCaveats data={doc} />
        <BreakdownLegend anyStoryDay={anyStoryDay} />
      </header>

      <BreakdownTable data={doc} sceneSheetFor={null} />

      <footer className="print-sheet__footer">
        {doc.studioName} · {doc.projectTitle} · costume breakdown version {summary.version}, as sent on {utcDateTime(summary.sentAt)} ·
        {' '}later changes to the script or to Scene Studio do not change this version; a new one is sent instead.
      </footer>
    </main>
  );
}
