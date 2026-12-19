/**
 * THE BUDGET REPORT — what the teacher's "Export PDF report" prints (his
 * `budgetPDF`, "Production Houses, Budget & Size Universe", 2 December 2026):
 * the headline figures, the gap and the ways to close it, the budget by head,
 * costumes by character, planned lines, team, miscellaneous, the monthly plan,
 * the rate card, the buffers, and the three signatures.
 *
 * His file builds the PDF with a library fetched from a CDN at the moment of
 * export; the app's content policy loads no script from anywhere but itself.
 * So the report is a page laid out for paper, outside the app's frame, and the
 * browser's own "Save as PDF" makes the file — the same figures, from the same
 * workspace the page draws.
 */
import { notFound } from 'next/navigation';

import { PrintButton } from '../../../components/hb/PrintButton';
import { printsAnySceneNumber, sceneLabel } from '../../../lib/entities';
import { inr, monthLabel } from '../../../lib/hb';
import { CATEGORY_LABEL, HEADS, MISC_CATEGORIES, PRICE_TIERS, STANDING_LABEL, type Workspace } from '../../../lib/budget-workspace';
import { apiFetch, readSession } from '../../../lib/proxy';
import { NoSessionPrint } from '../../../components/StatePanels';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BudgetReport({ searchParams }: { searchParams: Promise<{ project?: string }> }): Promise<React.ReactElement> {
  const { project } = await searchParams;
  // A print surface refuses in words when signed out (StatePanels: an empty sheet and a refused one look alike on paper).
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this budget" />;
  // No production named: the one this session is working on, as Budgeting opens on it.
  const projectId = project ?? session.projectId;
  if (!UUID.test(projectId)) notFound();
  const r = await apiFetch<Workspace>(session, `/v1/projects/${projectId}/budget-workspace`);
  if (r.status === 404) notFound();
  if (!r.ok) return <main className="hb-root hb-own" style={{ padding: 28 }}><p className="hb-empty">The budget could not be read just now.</p></main>;
  const ws = r.body;
  const cur = ws.currency;
  const i = (minor: number): string => inr(minor, cur);
  const t = ws.computed.totals;
  const target = ws.target.minor;
  const over = target !== null && t.totalMinor > target;
  const tier = PRICE_TIERS.find(([k]) => k === (ws.settings.priceTier ?? 'standard'))?.[1] ?? 'Standard';
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  /* ws.scenes is the script's whole breakdown, so the script-level flag is read from it. */
  const numbered = printsAnySceneNumber(ws.scenes);
  const sc = (k: string): string => {
    const s = ws.scenes.find((x) => x.key === k);
    return s === undefined ? '?' : sceneLabel({ displayNumber: s.displayNumber, index: s.index }, numbered);
  };
  const kpis: [string, string][] = [
    ['Target', target === null ? 'Not set' : i(target)], ['Projected', i(t.totalMinor)],
    [over ? 'Over target' : 'Headroom', t.headroomMinor === null ? '—' : i(Math.abs(t.headroomMinor))],
    ['Garments', `${t.pieces} pcs`], ['Paid so far', i(t.paidMinor)], ['Miscellaneous', i(t.miscMinor)], ['Savings found', i(t.savingsMinor)],
  ];
  return (
    <main className="hb-root hb-own hb-report" data-testid="hb-budget-report" data-project={ws.project.id}>
      <div className="hb-wrap">
        <div className="hb-hdr hb-noprint"><span className="hb-sp" /><PrintButton /></div>
        <div className="hb-hdr"><div><h1 className="hb-ttl">Costume budget · {ws.project.title}</h1>
          <div className="hb-sub">Costume department budget · {ws.project.house?.name ?? 'No production house'} · {today}{ws.lock !== null ? ` · locked by ${ws.lock.lockedBy ?? 'someone'}` : ' · not locked'}</div></div></div>
        <div className="hb-kpis">{kpis.map(([k, v]) => <div key={k} className="hb-kpi"><div className="hb-l">{k}</div><div className="hb-v" style={{ fontSize: 20 }}>{v}</div></div>)}</div>
        {t.costumesUnpriced > 0 ? <p className="hb-sub">{t.costumesUnpriced} costume{t.costumesUnpriced === 1 ? ' is' : 's are'} not priced yet and {t.costumesUnpriced === 1 ? 'is' : 'are'} not in these totals.</p> : null}

        {over && target !== null ? (
          <section className="hb-card" style={{ marginBottom: 14 }}><h3 style={{ color: 'var(--hb-bad)' }}>Over budget · {i(t.totalMinor - target)}</h3>
            {ws.settings.overrun.status === 'approved' ? <p>Approved{ws.settings.overrun.approvedMinor !== null ? ` · ${i(ws.settings.overrun.approvedMinor)} extra` : ''}{ws.settings.overrun.approver !== null ? ` by ${ws.settings.overrun.approver}` : ''}.</p> : null}
            {ws.settings.overrun.reason !== null ? <p>{ws.settings.overrun.reason}</p> : null}
            <table className="hb-tbl"><thead><tr><th>Ways to close the gap</th><th>Basis</th><th className="hb-r">Saving</th></tr></thead>
              <tbody>{ws.computed.suggestions.map((f) => <tr key={f.key}><td>{f.title}</td><td>{f.detail}</td><td className="hb-r">−{i(f.savingMinor)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={2}>Total identified</td><td className="hb-r">−{i(ws.computed.suggestions.reduce((n, f) => n + f.savingMinor, 0))}</td></tr></tfoot></table>
          </section>
        ) : null}

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Budget by head</h3>
          <table className="hb-tbl"><thead><tr><th>Head</th><th className="hb-r">Allocated</th><th className="hb-r">Projected</th><th className="hb-r">Variance</th></tr></thead>
            <tbody>{ws.computed.heads.map((h) => (
              <tr key={h.head}><td>{HEADS.find(([k]) => k === h.head)?.[1]}</td><td className="hb-r">{h.allocatedMinor === null ? '—' : i(h.allocatedMinor)}</td>
                <td className="hb-r">{i(h.projectedMinor)}</td><td className="hb-r">{h.allocatedMinor === null ? '—' : i(h.projectedMinor - h.allocatedMinor)}</td></tr>))}</tbody>
            <tfoot><tr><td>Total</td><td className="hb-r">{target === null ? '—' : i(target)}</td><td className="hb-r">{i(t.totalMinor)}</td><td /></tr></tfoot></table>
        </section>

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Costumes by character</h3>
          <table className="hb-tbl"><thead><tr><th>Costume</th><th>Garment</th><th className="hb-r">Pieces</th><th>Scenes</th><th>Basis</th><th className="hb-r">Amount</th></tr></thead>
            <tbody>{ws.characters.flatMap((ch) => [
              <tr key={`h-${ch.name}`}><td colSpan={6}><b>{ch.name}</b> · {STANDING_LABEL[ch.standing] ?? ch.standing}</td></tr>,
              ...ws.costumes.filter((x) => x.character === ch.name).map((x) => (
                <tr key={x.id}><td>{x.label ?? (x.startsIn === null ? 'Costume' : `From ${x.startsIn}`)}</td><td>{ws.garments.find((g) => g.id === x.garmentId)?.name ?? '—'}</td>
                  <td className="hb-r">{x.price.pieces}</td><td>{x.sceneKeys.map(sc).join(', ')}</td>
                  <td>{x.price.source === 'lines' ? 'Planned' : x.price.source === 'unpriced' ? 'Not priced' : 'Rate card'}</td>
                  <td className="hb-r">{x.price.source === 'unpriced' ? '—' : i(x.price.totalMinor)}</td></tr>)),
            ])}</tbody>
            <tfoot><tr><td colSpan={5}>Total costumes</td><td className="hb-r">{i(t.costumesMinor)}</td></tr></tfoot></table>
        </section>

        {ws.costumes.some((x) => x.lines.length > 0) ? (
          <section className="hb-card" style={{ marginBottom: 14 }}><h3>Planned cost lines</h3>
            <table className="hb-tbl"><thead><tr><th>Costume</th><th>Category</th><th>Description</th><th className="hb-r">Amount</th></tr></thead>
              <tbody>{ws.costumes.flatMap((x) => x.lines.map((l) => (
                <tr key={l.id}><td>{x.character} · {x.label ?? 'Costume'}</td><td>{CATEGORY_LABEL[l.category]}</td><td>{l.description} ({l.quantity} × {inr(l.unitRateMinor, l.currency)})</td><td className="hb-r">{inr(l.totalMinor, l.currency)}</td></tr>)))}</tbody></table>
          </section>
        ) : null}

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Team &amp; salaries</h3>
          {ws.team.length === 0 ? <p className="hb-empty">No roles yet.</p> : (
            <table className="hb-tbl"><thead><tr><th>Role</th><th className="hb-r">People</th><th>Basis</th><th>Period</th><th className="hb-r">Alloc</th><th className="hb-r">Total</th></tr></thead>
              <tbody>{ws.team.map((r) => <tr key={r.id}><td>{r.role}</td><td className="hb-r">{r.headCount}</td>
                <td>{r.pay === 'month' ? `Monthly ${inr(r.rateMinor, r.currency)}` : `Daily ${inr(r.rateMinor, r.currency)} × ${r.days ?? 0} days`}</td>
                <td>Month {r.fromMonth}–{r.toMonth}</td><td className="hb-r">{r.allocationBps / 100}%</td><td className="hb-r">{inr(r.costMinor, r.currency)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={5}>Total team</td><td className="hb-r">{i(t.teamMinor)}</td></tr></tfoot></table>
          )}
        </section>

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Miscellaneous costs</h3>
          {ws.misc.length === 0 ? <p className="hb-empty">No costs yet.</p> : (
            <table className="hb-tbl"><thead><tr><th>Month</th><th>Category</th><th>Description</th><th>Vendor</th><th className="hb-r">Amount</th></tr></thead>
              <tbody>{ws.misc.map((m) => <tr key={m.id}><td>{m.month}</td><td>{MISC_CATEGORIES.find(([k]) => k === m.category)?.[1]}</td><td>{m.description}</td><td>{m.vendor ?? '—'}</td><td className="hb-r">{inr(m.amountMinor, m.currency)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={4}>Total</td><td className="hb-r">{i(t.miscMinor)}</td></tr></tfoot></table>
          )}
        </section>

        {ws.computed.months !== null ? (
          <section className="hb-card" style={{ marginBottom: 14 }}><h3>Monthly plan</h3>
            <table className="hb-tbl"><thead><tr><th>Month</th><th className="hb-r">Costumes</th><th className="hb-r">Team</th><th className="hb-r">Misc</th><th className="hb-r">Month total</th><th className="hb-r">Cumulative</th></tr></thead>
              <tbody>{ws.computed.months.map((m) => <tr key={m.month}><td>{monthLabel(m.month)}</td><td className="hb-r">{i(m.costumesMinor)}</td><td className="hb-r">{i(m.teamMinor)}</td><td className="hb-r">{i(m.miscMinor)}</td><td className="hb-r">{i(m.totalMinor)}</td><td className="hb-r">{i(m.cumulativeMinor)}</td></tr>)}</tbody></table>
          </section>
        ) : null}

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Rate card · {tier}</h3>
          {ws.garments.length === 0 ? <p className="hb-empty">The rate card is empty.</p> : (
            <table className="hb-tbl"><thead><tr><th>Garment</th><th className="hb-r">Materials</th><th className="hb-r">Tailoring</th><th className="hb-r">Sourcing</th><th className="hb-r">Overhead</th><th className="hb-r">Per unit</th></tr></thead>
              <tbody>{ws.garments.map((g) => <tr key={g.id}><td>{g.name}</td><td className="hb-r">{inr(g.materialMinor, g.currency)}</td><td className="hb-r">{inr(g.tailoringMinor, g.currency)}</td>
                <td className="hb-r">{inr(g.sourcingMinor, g.currency)}</td><td className="hb-r">{inr(g.overheadMinor, g.currency)}</td><td className="hb-r">{inr(g.tierUnitMinor, g.currency)}</td></tr>)}</tbody></table>
          )}
        </section>

        <section className="hb-card" style={{ marginBottom: 14 }}><h3>Buffers</h3>
          <table className="hb-tbl"><thead><tr><th /><th className="hb-r">Rate</th><th className="hb-r">Amount</th></tr></thead>
            <tbody>
              <tr><td>Wastage on materials</td><td className="hb-r">{ws.buffers.wastageBps / 100}%</td><td className="hb-r">{i(t.wastageMinor)}</td></tr>
              <tr><td>Contingency on everything</td><td className="hb-r">{ws.buffers.contingencyBps / 100}%</td><td className="hb-r">{i(t.contingencyMinor)}</td></tr>
              <tr><td>GST / tax</td><td className="hb-r">{ws.buffers.taxBps / 100}%</td><td className="hb-r">{i(t.taxMinor)}</td></tr>
            </tbody>
            <tfoot><tr><td colSpan={2}>Projected total</td><td className="hb-r">{i(t.totalMinor)}</td></tr></tfoot></table>
        </section>

        <div className="hb-grid hb-g3" style={{ marginTop: 40 }}>
          {['Costume designer', 'Production manager', 'Producer'].map((who) => (
            <div key={who} style={{ borderTop: '1px solid var(--hb-ink)', paddingTop: 6 }} className="hb-mono">{who}</div>
          ))}
        </div>
      </div>
    </main>
  );
}
