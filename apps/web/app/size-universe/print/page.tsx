/**
 * A SIZE CHART FOR PAPER — what the teacher's "Download PDF" on his Size charts
 * tab gives (2 December 2026): the chart's title, brand, colour and values, in
 * the unit chosen, with his footnote when any value is a starting value.
 *
 * As with the budget report, his file builds the PDF with a library fetched
 * from a CDN; here the browser's own "Save as PDF" makes it from this page,
 * which draws the studio's saved chart and nothing else.
 */
import { notFound } from 'next/navigation';

import { PrintButton } from '../../../components/hb/PrintButton';
import { NoSessionPrint } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Chart {
  country: string; gender: 'women' | 'men' | 'kids'; category: string; title: string | null; brand: string | null; theme: string;
  measures: string[]; sizeFrom: number; sizeTo: number; labels: string[];
  values: { measure: string; sizeIndex: number; valueCm: number; source: 'start' | 'typed' }[];
}
interface Vocabulary { countries: { code: string; name: string; mark: string }[]; measures: Record<string, { key: string; label: string }[]> }

const GENDER_LABEL = { women: "Women's", men: "Men's", kids: 'Kids' } as const;

export default async function SizeChartPrint({ searchParams }: {
  searchParams: Promise<{ country?: string; gender?: string; category?: string; unit?: string }>;
}): Promise<React.ReactElement> {
  const q = await searchParams;
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this size chart" />;
  const unit = q.unit === 'in' ? 'in' : 'cm';
  // No chart named: his opening one — India, women's, tops.
  const query = new URLSearchParams({ country: q.country ?? 'IN', gender: q.gender ?? 'women', category: q.category ?? 'Tops' }).toString();
  const [chartR, vocR] = await Promise.all([
    apiFetch<Chart>(session, `/v1/size-universe/chart?${query}`),
    apiFetch<Vocabulary>(session, '/v1/size-universe/vocabulary'),
  ]);
  if (chartR.status === 400) notFound();
  if (!chartR.ok || !vocR.ok) return <main className="hb-root hb-own" style={{ padding: 28 }}><p className="hb-empty">The chart could not be read just now.</p></main>;
  const c = chartR.body;
  const voc = vocR.body;
  const country = voc.countries.find((x) => x.code === c.country);
  const label = (k: string): string => voc.measures[c.gender]?.find((m) => m.key === k)?.label ?? k;
  const title = c.title ?? `${GENDER_LABEL[c.gender]} ${c.category.toLowerCase()} size chart · ${country?.name ?? c.country}`;
  const rows = Array.from({ length: c.sizeTo - c.sizeFrom + 1 }, (_, j) => c.sizeFrom + j);
  const cell = (m: string, i: number): string => {
    const v = c.values.find((x) => x.measure === m && x.sizeIndex === i);
    if (v === undefined) return '—';
    return String(unit === 'in' ? Math.round((v.valueCm / 2.54) * 10) / 10 : v.valueCm);
  };
  const started = c.values.some((v) => v.source === 'start');
  return (
    <main className="hb-root hb-own hb-report" data-testid="hb-size-print">
      <div className="hb-wrap">
        <div className="hb-hdr hb-noprint"><span className="hb-sp" /><PrintButton /></div>
        <div className="hb-row"><div><h1 className="hb-ttl">{title}</h1>
          <div className="hb-sub">All measurements in {unit === 'cm' ? 'centimetres' : 'inches'} · body measurements</div></div>
          <span className="hb-sp" />{c.brand !== null ? <b style={{ fontFamily: 'Antonio', fontSize: 22, letterSpacing: '.06em', color: c.theme }}>{c.brand}</b> : null}</div>
        {c.values.length === 0 ? <p className="hb-empty">This chart is empty: nothing has been typed or started yet.</p> : (
          /* A chart with many measures is wider than a phone: it scrolls inside its box, not the page sideways. */
          <div className="hb-sc" style={{ marginTop: 16 }}><table className="hb-tbl">
            <thead><tr style={{ background: c.theme }}><th style={{ color: '#fff', padding: '11px 14px' }}>{country?.mark ?? c.country}</th>
              {c.measures.map((m) => <th key={m} style={{ color: '#fff', textAlign: 'center' }}>{label(m)}</th>)}</tr></thead>
            <tbody>{rows.map((i) => <tr key={i}><td style={{ padding: '10px 14px' }}><b>{c.labels[i]}</b></td>
              {c.measures.map((m) => <td key={m} style={{ textAlign: 'center' }}>{cell(m, i)}</td>)}</tr>)}</tbody>
          </table></div>
        )}
        {started ? <p className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)', marginTop: 10 }}>
          Starting values for {GENDER_LABEL[c.gender].toLowerCase()} {c.category.toLowerCase()}, adjusted per country. Check them against your own fit block before production.</p> : null}
      </div>
    </main>
  );
}
