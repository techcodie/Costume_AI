/**
 * THE CONNECTED RAIL (Update 5, Prompt 15b; D53).
 *
 * Whatever a person looks at, the things related to it are one click away:
 * each section is its noun, its REAL count, up to six chips that open the
 * records, and "See all" — the list, filtered to this record.
 *
 * ── LAYOUT ──
 *
 * From 1280 px a right rail, sticky and 300 px wide; below that a "Connected"
 * section at the foot of the page. One element in both: the grid in
 * `ConnectedLayout` places it beside the page, and it falls beneath when the
 * grid becomes one column — so a narrow screen reads the page first.
 *
 * ── A FAILED READ IS NOT AN EMPTY RAIL ──
 *
 * A section the API names in `failed` is drawn in its place as "Could not be
 * read", with no count; the others still render. If the whole read fails, the
 * panel alone says "Could not be read — Retry" and the page around it stands
 * (15j: one failed panel never blanks a page). A section with nothing in it
 * says "None yet" — the read answered, and the answer was none.
 */
import Link from 'next/link';
import { Suspense } from 'react';

import { HUB_SECTIONS, type Rail, type RailItem, type RailSection, type SectionLabel } from '../lib/connections';
import type { EntityKey } from '../lib/entities';
import { money } from '../lib/money';
import { apiFetch, readSession } from '../lib/proxy';
import { EntityChip } from './EntityChip';
import { PanelBoundary } from './PanelBoundary';
import { PanelRetry } from './PanelRetry';
import { RecordVisit } from './RecordVisit';

type Read = { state: 'ok'; rail: Rail } | { state: 'unreadable' } | { state: 'gone' };

async function readRail(kind: EntityKey, id: string): Promise<Read> {
  const session = await readSession();
  if (session === null) return { state: 'unreadable' };
  try {
    const r = await apiFetch<Rail>(session, `/v1/connections/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`);
    if (r.status === 404) return { state: 'gone' };
    if (!r.ok || !Array.isArray(r.body.sections) || !Array.isArray(r.body.failed)) return { state: 'unreadable' };
    return { state: 'ok', rail: r.body };
  } catch {
    return { state: 'unreadable' };
  }
}

function Item({ item, testid }: { item: RailItem; testid: string }): React.ReactElement {
  if (item.kind === null || item.id === null) {
    return (
      <li className="conn__item" data-item={item.key}>
        <span className="conn__fact" data-testid={`${testid}-fact`}>{item.label}</span>
        {item.detail === null ? null : <span className="conn__detail">{item.detail}</span>}
      </li>
    );
  }
  return (
    <li className="conn__item" data-item={item.key}>
      <EntityChip
        kind={item.kind} identity={item.id} label={item.label} parent={item.parent}
        link={item.view === null ? undefined : { view: item.view }} testid={`${testid}-chip`}
      />
      {item.detail === null ? null : <span className="conn__detail">{item.detail}</span>}
    </li>
  );
}

function Totals({ section, label }: { section: RailSection; label: SectionLabel }): React.ReactElement | null {
  const totals = section.totals ?? [];
  if (totals.length === 0) return null;
  return (
    <dl className="conn__totals" data-testid={`conn-${section.key}-totals`}>
      {totals.map((t) => (
        <div key={t.currency} className="conn__total" data-currency={t.currency}>
          {label.money === 'planned-actual' || label.money === 'planned'
            ? <><dt>Planned</dt><dd data-testid={`conn-${section.key}-planned-${t.currency}`}>{t.planned === null ? '—' : money(t.planned, t.currency)}</dd></>
            : null}
          {label.money === 'planned-actual' || label.money === 'actual'
            ? <><dt>{label.money === 'actual' ? 'Paid' : 'Actual'}</dt><dd data-testid={`conn-${section.key}-actual-${t.currency}`}>{t.actual === null ? '—' : money(t.actual, t.currency)}</dd></>
            : null}
        </div>
      ))}
    </dl>
  );
}

function SectionBlock({ hubId, label, section, failed }: {
  hubId: string; label: SectionLabel; section: RailSection | undefined; failed: boolean;
}): React.ReactElement {
  const testid = `conn-${label.key}`;
  if (failed || section === undefined) {
    return (
      <section className="conn__section conn__section--failed" data-testid={testid} data-section={label.key} data-state="failed">
        <h3 className="conn__title">{label.title}</h3>
        <p className="conn__unread" role="status">Could not be read</p>
      </section>
    );
  }
  return (
    <section className="conn__section" data-testid={testid} data-section={label.key} data-state="ok" data-count={section.count}>
      <h3 className="conn__title">
        {label.title}
        <span className="conn__count" data-testid={`${testid}-count`}>
          {section.of === undefined ? section.count : `${section.count} of ${section.of}`}
        </span>
      </h3>
      <Totals section={section} label={label} />
      {section.items.length === 0 && (section.totals ?? []).length === 0
        ? <p className="conn__none">None yet</p>
        : section.items.length === 0 ? null : (
          <ul className="conn__items">
            {section.items.map((item) => <Item key={item.key} item={item} testid={testid} />)}
          </ul>
        )}
      {label.seeAll === undefined || section.count === 0 ? null : (
        <Link className="conn__all" href={label.seeAll(hubId)} data-testid={`${testid}-all`}>See all →</Link>
      )}
    </section>
  );
}

async function RailBody({ kind, id }: { kind: EntityKey; id: string }): Promise<React.ReactElement | null> {
  const labels = HUB_SECTIONS[kind] ?? [];
  const read = await readRail(kind, id);
  if (read.state === 'gone') return null;
  if (read.state === 'unreadable') {
    return (
      <div className="conn__unread conn__unread--all" role="status" data-testid="conn-unreadable">
        Could not be read <PanelRetry />
      </div>
    );
  }
  const failed = new Set(read.rail.failed);
  const byKey = new Map(read.rail.sections.map((s) => [s.key, s]));
  return (
    <>
      {labels.map((label) => (
        <SectionBlock key={label.key} hubId={id} label={label} section={byKey.get(label.key)} failed={failed.has(label.key)} />
      ))}
    </>
  );
}

function RailSkeleton(): React.ReactElement {
  return <div className="conn__loading" aria-busy="true" data-testid="conn-loading">Reading what is connected…</div>;
}

/** The rail itself. Streams in after the page: its read never holds the page back. */
export function ConnectedPanel({ kind, id, heading = 'Connected' }: {
  kind: EntityKey; id: string;
  /** Where a page already draws a card called "Connected" (sir's character rail), this one is named apart from it. */
  heading?: string;
}): React.ReactElement {
  return (
    <aside className="conn__rail no-print" aria-label={heading} data-testid="connected" data-hub={kind} data-hub-id={id}>
      <h2 className="conn__heading">{heading}</h2>
      {/* 15j: a rail that fails to render fails alone; the page around it stands. */}
      <PanelBoundary testid="conn-failed">
        <Suspense fallback={<RailSkeleton />}>
          <RailBody kind={kind} id={id} />
        </Suspense>
      </PanelBoundary>
    </aside>
  );
}

/**
 * A hub page and its rail: beside it from 1280 px, beneath it below that.
 * `below` keeps it beneath at every width, for a page whose work is a wide
 * canvas — the specification's fitting workspace drew its figure at half the
 * width with 300 px taken beside it.
 */
export function ConnectedLayout({ kind, id, below = false, children }: { kind: EntityKey; id: string; below?: boolean; children: React.ReactNode }): React.ReactElement {
  return (
    <div className={below ? 'conn conn--below' : 'conn'} data-testid="connected-layout">
      <div className="conn__main">{children}</div>
      <ConnectedPanel kind={kind} id={id} />
      {/* Opening a hub records it in your Recent items (15c). */}
      <RecordVisit kind={kind} id={id} />
    </div>
  );
}
