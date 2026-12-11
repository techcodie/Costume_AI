'use client';

/**
 * USAGE — sir's meters (7 December 2026), each a figure the API counts from the studio's rows
 * (GET /v1/usage): storage, image credits this period (5 an image), team seats and projects, against
 * the plan; scripts only on a plan that limits them. A limit the plan does not set reads "no limit".
 *
 * For owners and admins, what the control room's Overview, Data and Productions tabs held follows,
 * because it is usage too: this month's AI spend against its cap and what needs attention; where
 * the storage went (his "Where your credits went" asks the same question of credits, which the app
 * does not have); and the productions, archived to free a project or restored.
 *
 * Not drawn: AI research runs and transcription minutes, which no plan limits. The credit packs and
 * seats are bought on Payments.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { hrefFor } from '../../lib/entities';
import { dayWords, gbUsed, sizeLine, type UsageAnswer } from '../../lib/plans';
import { meterOf } from '../../lib/settings-studio';
import type { StudioIconName } from '../../lib/studio-icons';
import { linkFor } from '../ControlRoom';
import { StudioIcon } from '../studio/StudioIcon';
import { Card, Pill, Row, Said, Unread, day, getJson, send, useLoad, type Load } from './parts';

/** One of his meters. `used` and `limit` are in the same unit (bytes for storage); the words are what a person reads. */
function Meter({ name, icon, colour, used, usedWords, limit, limitWords, unit, testid }: {
  name: string; icon: StudioIconName; colour: string; used: number; usedWords?: string; limit: number | null; limitWords?: string; unit: string; testid: string;
}): React.ReactElement {
  const m = limit === null ? { percent: 0, high: false } : meterOf(used, limit);
  return (
    <div className="sv-sb-mt" data-testid={testid} data-used={used} data-limit={limit ?? 'none'}>
      <div className="sv-sb-mh">
        <span className="sv-sb-ri" style={{ background: `${colour}1f`, color: colour }}><StudioIcon n={icon} s={15} sw={2} /></span>
        <b>{name}</b>
        <em className={m.high ? 'sv-hi' : ''}>{limit === null ? 'No limit' : m.high ? 'Almost full' : `${m.percent}%`}</em>
      </div>
      <div className="sv-sb-mv"><strong>{usedWords ?? used.toLocaleString('en-IN')}</strong><span>{limit === null ? `${unit}, no limit` : `of ${limitWords ?? limit.toLocaleString('en-IN')} ${unit}`}</span></div>
      <div className="sv-sb-bar" aria-hidden="true"><i style={{ width: `${m.percent}%`, background: m.high ? '#c0152f' : colour }} /></div>
    </div>
  );
}

export function Usage({ usage, controls }: { usage: UsageAnswer | null; controls: boolean }): React.ReactElement {
  if (usage === null) return <p className="sv-st-note s7set-bad" role="alert" data-testid="s7set-usage-unread">What the studio holds could not be read. Refresh to try again.</p>;
  return (
    <div data-testid="s7set-usage">
      <div className="sv-sb-um">
        <Meter name="Library storage" icon="box" colour="#0f8f57" used={usage.usage.storageBytes} usedWords={gbUsed(usage.usage.storageBytes)} limit={usage.limits.storageBytes} limitWords={String(usage.limits.storageGb)} unit="GB" testid="s7set-meter-storage" />
        <Meter name="Image credits" icon="spark" colour="#1b3a5c" used={usage.usage.credits} limit={usage.limits.credits} unit="credits" testid="s7set-meter-generations" />
        <Meter name="Team seats" icon="users" colour="#b3123f" used={usage.seats.used} limit={usage.seats.allowed} unit="seats" testid="s7set-meter-seats" />
        <Meter name="Projects" icon="film" colour="#0b7285" used={usage.usage.productions} limit={usage.limits.productions} unit="projects" testid="s7set-meter-productions" />
        {usage.limits.scripts === null ? null : <Meter name="Scripts" icon="file" colour="#7a5c00" used={usage.usage.scripts} limit={usage.limits.scripts} unit="scripts" testid="s7set-meter-scripts" />}
      </div>
      <p className="sv-st-note" data-testid="s7set-usage-period">Image credits count from {dayWords(usage.usage.periodStart)} to {dayWords(usage.usage.periodEnd)}, at {usage.creditsPerImage} an image. Seats and credits can be added on <Link className="sv-st-a" href="/payments">Payments</Link>; more of everything comes with a bigger plan: <Link className="sv-st-a" href="/plans">Plans &amp; pricing</Link>.</p>
      {controls ? <StudioUsage /> : null}
    </div>
  );
}

interface OverviewAnswer {
  members: number; guests: number; productions: { active: number; archived: number };
  aiSpend: { spentUsd: number; capUsd: number; unpriced: number; renewsOn: string };
  needsAttention: { kind: string; text: string; href: string | null }[];
  failedMail: { id: string; to: string; subject: string; error: string | null; at: string }[];
}
interface Storage {
  totalBytes: number; files: number; byKind: { kind: string; files: number; bytes: number }[];
  largest: { id: string; kind: string; name: string | null; bytes: number; link: { kind: string; id: string; parent: string | null } | null; section: string | null }[];
}
interface Production { id: string; title: string; status: string; createdAt: string; archivedAt: string | null }

/** The control room's Overview, storage and Productions, for its owners and admins. */
function StudioUsage(): React.ReactElement {
  const [overview, reloadOverview] = useLoad<OverviewAnswer>('/api/org/overview');
  const [storage] = useLoad<Storage>('/api/org/storage');
  return (
    <div data-testid="ops-overview">
      {overview.state !== 'ok' ? <Unread load={overview} /> : (
        <>
          <h4 className="sv-st-h">This month’s AI</h4>
          <div className="sv-sb-um">
            <Meter name="AI spend" icon="spark" colour="#9b5fc0" used={overview.value.aiSpend.spentUsd} usedWords={`US$${overview.value.aiSpend.spentUsd.toFixed(2)}`}
              limit={overview.value.aiSpend.capUsd} limitWords={`a US$${overview.value.aiSpend.capUsd.toFixed(2)}`} unit={`cap · renews ${dayWords(overview.value.aiSpend.renewsOn)}`} testid="ops-ai-spend" />
          </div>
          {overview.value.aiSpend.unpriced > 0 ? <p className="sv-st-note">{overview.value.aiSpend.unpriced} AI {overview.value.aiSpend.unpriced === 1 ? 'call was' : 'calls were'} not priced, so the spend above leaves {overview.value.aiSpend.unpriced === 1 ? 'it' : 'them'} out.</p> : null}
          <Card title="Needs attention">
            {overview.value.needsAttention.length === 0 && overview.value.failedMail.length === 0 ? (
              <Row label="Nothing needs attention" desc="No failed mail, storage and AI spend are within the plan, and the studio is open." testid="ops-attention-none" />
            ) : (
              <>
                {overview.value.needsAttention.map((n) => (
                  <Row key={n.kind} label={n.text} data={{ 'data-kind': n.kind }} testid="ops-attention">{n.href === null ? null : <Link className="sv-st-a" href={n.href}>Open</Link>}</Row>
                ))}
                {overview.value.failedMail.map((m) => <Row key={m.id} label={`${m.subject} — to ${m.to}`} desc={m.error ?? 'refused'} data={{ 'data-mail': m.id }} />)}
              </>
            )}
          </Card>
        </>
      )}

      <h4 className="sv-st-h">Where your storage went</h4>
      {storage.state !== 'ok' ? <Unread load={storage} /> : storage.value.files === 0 ? (
        <p className="sv-st-note" data-testid="ops-storage-none">This studio stores no files yet.</p>
      ) : (
        <>
          <div className="sv-st-card" data-testid="ops-storage-kinds">
            {storage.value.byKind.map((k) => <Row key={k.kind} label={k.kind} desc={`${k.files} ${k.files === 1 ? 'file' : 'files'}`}><Pill>{sizeLine(k.bytes)}</Pill></Row>)}
          </div>
          <Card title="The ten largest files" testid="ops-storage-largest">
            {storage.value.largest.map((f) => {
              const href = linkFor(f.link) ?? f.section;
              return <Row key={f.id} label={href === null ? (f.name ?? f.kind) : <Link href={href} data-testid="ops-file-link">{f.name ?? f.kind}</Link>} desc={f.kind} data={{ 'data-file': f.id }}><Pill>{sizeLine(f.bytes)}</Pill></Row>;
            })}
          </Card>
        </>
      )}

      <Productions active={overview.state === 'ok' ? overview.value.productions.active : null} onChange={reloadOverview} />
    </div>
  );
}

/** The control room's Productions: archive takes one out of every picker and keeps it whole; Restore brings it back. */
function Productions({ active, onChange }: { active: number | null; onChange: () => Promise<void> }): React.ReactElement {
  const [load, setLoad] = useState<Load<{ productions: Production[] }>>({ state: 'loading' });
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/org/productions')), []);
  useEffect(() => { void reload(); }, [reload]);
  const flip = async (p: Production, verb: 'archive' | 'restore'): Promise<void> => {
    const r = await send(`/api/projects/${encodeURIComponent(p.id)}/${verb}`, 'POST');
    setSaid(r.ok ? null : { ok: false, text: r.error ?? 'Nothing was changed.' });
    // The production switcher reads the server's list; a reload shows what it holds now.
    if (r.ok) window.location.reload(); else { await reload(); await onChange(); }
  };
  const live = load.state === 'ok' ? load.value.productions.filter((p) => p.archivedAt === null) : [];
  const archived = load.state === 'ok' ? load.value.productions.filter((p) => p.archivedAt !== null) : [];
  return (
    <div data-testid="ops-productions-card">
      <h4 className="sv-st-h">Productions · <span data-testid="ops-productions">{active ?? '…'}</span> active</h4>
      <p className="sv-st-note">Archiving makes a production read-only and takes it out of the switcher and every picker; it is kept whole under Archived, and Restore brings it back. Nothing is deleted from here.</p>
      <Said said={said} testid="ops-productions-problem" />
      {load.state !== 'ok' ? <Unread load={load} /> : (
        <>
          <div className="sv-st-card s7set-gap">
            {live.map((p) => (
              <Row key={p.id} label={<Link href={hrefFor('production', p.id)}>{p.title}</Link>} desc={`Since ${day(p.createdAt)}`} testid="ops-production" data={{ 'data-project': p.id }}>
                <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-archive" onClick={() => { void flip(p, 'archive'); }}>Archive</button>
              </Row>
            ))}
          </div>
          <h4 className="sv-st-h">Archived</h4>
          {archived.length === 0 ? <p className="sv-st-note" data-testid="ops-archived-none">No production is archived.</p> : (
            <div className="sv-st-card">
              {archived.map((p) => (
                <Row key={p.id} label={<Link href={hrefFor('production', p.id)}>{p.title}</Link>} desc={`Archived ${day(p.archivedAt ?? p.createdAt)}`} testid="ops-archived" data={{ 'data-project': p.id }}>
                  <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-restore" onClick={() => { void flip(p, 'restore'); }}>Restore</button>
                </Row>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
