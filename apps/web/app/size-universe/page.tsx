/**
 * SIZE UNIVERSE — the teacher's design from "Production Houses, Budget & Size
 * Universe" (2 December 2026) first: his Size charts and Knowledge base
 * (components/hb/SizeUniverse.tsx), which replace preview36's opening card.
 * Under them, unchanged, the three parts the page already had:
 *
 * (preview36 `size-universe`; D21; Update 5, Prompt 13f) — in
 * My Space right after Sizes & Measurements, for every role. The HTML's page
 * is empty ("ready and waiting"); D21 fills it in three parts:
 *
 *   1. Size systems — conversion tables, each naming its published source
 *      under it (lib/size-systems.ts). A table without one is not shipped,
 *      and the section says so.
 *   2. Body shapes — the body types and kinds of measurement the app already
 *      defines, by their names and descriptions, read from the body
 *      simulation's own modules (nothing there is changed here). Prompt 14
 *      adds a drawn figure for each build to this section.
 *   3. Your cast's sizes — every character's recorded sizes, filterable by
 *      production, each linking to the character (components/SizeUniverseCast.tsx).
 *
 * First under his design, CostumeAI's standard size charts: the ones sir's
 * CMS keeps (Size Universe), read for everyone (our-content/StandardSizeCharts.tsx).
 *
 * The page opens with preview36's own card — the globe, "Size Universe",
 * "Understanding sizes, for everyone" (the designer's pages as preview36, 24
 * November 2026) — and the three parts follow it. Its "tell me how you'd like
 * it laid out" was the designer's note to the teacher and is not copied.
 */
import { SizeUniverse as TeacherSizeUniverse } from '../../components/hb/SizeUniverse';
import { PageShell } from '../../components/PageShell';
import { SizeUniverseCast } from '../../components/SizeUniverseCast';
import type { SizeChart } from '../../components/cms/content';
import { StandardSizeCharts } from '../../components/our-content/StandardSizeCharts';
import { W, WordsProvider } from '../../components/site/Words';
import { NoSession } from '../../components/StatePanels';
import { BODY_MEASUREMENTS, KIND_LABEL, KIND_NOTE, type MeasurementKind } from '../../lib/body-measurements';
import { BODY_TYPES } from '../../lib/body-types';
import { apiFetch, readSession } from '../../lib/proxy';
import { SIZE_CATEGORY_NAME, SIZE_TABLES, hasSource, sourceLine } from '../../lib/size-systems';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

/** The kinds the app's body measurements use, in the order the measurements come (head to toe). */
function kindsInUse(): { kind: MeasurementKind; measurements: string[] }[] {
  const out: { kind: MeasurementKind; measurements: string[] }[] = [];
  for (const m of BODY_MEASUREMENTS) {
    const at = out.find((k) => k.kind === m.kind);
    if (at === undefined) out.push({ kind: m.kind, measurements: [m.displayName] });
    else at.measurements.push(m.displayName);
  }
  return out;
}

export default async function SizeUniverse({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  const title = <><W s="size-universe.title">Size</W> <em><W s="size-universe.title">Universe</W></em></>;
  if (session === null) return <PageShell active="size-universe" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const tables = SIZE_TABLES.filter(hasSource);
  const [standard, words] = await Promise.all([
    apiFetch<{ charts: Omit<SizeChart, 'updatedBy'>[] }>(session, '/v1/standard-size-charts').catch(() => null),
    readPageWords('size-universe', sp.words === 'edit'),
  ]);
  return (
    <WordsProvider page="size-universe" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="size-universe" title={title} crumb="Size guides · Body types · Conversions" bare keepCrumbs>
      <TeacherSizeUniverse />
      <div className="suv" data-testid="size-universe" style={{ padding: '0 28px' }}>
        {standard !== null && standard.ok ? <StandardSizeCharts charts={standard.body.charts} /> : (
          <section className="suv__section" data-testid="standard-size-charts-failed">
            <h2 className="suv__title"><W s="size-universe.standard">Standard size charts</W></h2>
            <p className="prj__note" role="alert">CostumeAI’s standard size charts could not be read. Refresh to try again.</p>
          </section>
        )}
        <section className="suv__section" aria-labelledby="suv-systems" data-testid="size-systems">
          <h2 className="suv__title" id="suv-systems"><W s="size-universe.systems">Size systems</W></h2>
          <p className="suv__line"><W s="size-universe.systems">Conversion tables across India, the UK, the US, the EU and Japan, each with the published standard it comes from named under it.</W></p>
          {tables.length === 0 ? (
            <p className="prj__note" data-testid="size-systems-none">
              No conversion table is shown yet. A table appears here only once every figure in it has been read from the published
              standard it names — its name, number and year — and none has been yet, for {Object.values(SIZE_CATEGORY_NAME).join(', ').toLowerCase()}.
            </p>
          ) : tables.map((t) => (
            <figure key={t.id} className="suv__size-table" data-testid="size-table" data-table={t.id}>
              <figcaption className="suv__table-title">{SIZE_CATEGORY_NAME[t.category]} · {t.title}</figcaption>
              <div className="suv__table-wrap">
                <table className="suv__table">
                  <thead><tr>{t.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{t.rows.map((r) => <tr key={r.join('|')}>{r.map((cell, i) => <td key={`${t.columns[i] ?? i}`}>{cell === '' ? '—' : cell}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <p className="suv__source" data-testid="size-table-source">Source: {t.sources.map(sourceLine).join('; ')}</p>
            </figure>
          ))}
        </section>

        <section className="suv__section" aria-labelledby="suv-shapes" data-testid="body-shapes">
          <h2 className="suv__title" id="suv-shapes"><W s="size-universe.shapes">Body shapes</W></h2>
          <p className="suv__line"><W s="size-universe.shapes">The body types and the kinds of measurement the fitting tools use, as the app defines them.</W></p>
          <h3 className="suv__sub"><W s="size-universe.shapes">Body types</W></h3>
          <p className="know__hint"><W s="size-universe.shapes">Starting points for a fitting, nothing more: nobody’s body is one of them, and every number stays editable.</W></p>
          <ul className="suv__cards" data-testid="body-types" data-count={BODY_TYPES.length}>
            {BODY_TYPES.map((t) => (
              <li key={t.id} className="suv__card" data-testid="body-type" data-type={t.id}>
                <b>{t.displayName}</b>
                <small>{t.description}</small>
              </li>
            ))}
          </ul>
          <h3 className="suv__sub"><W s="size-universe.shapes">Kinds of measurement</W></h3>
          <ul className="suv__cards" data-testid="measurement-kinds">
            {kindsInUse().map((k) => (
              <li key={k.kind} className="suv__card" data-testid="measurement-kind" data-kind={k.kind}>
                <b>{KIND_LABEL[k.kind]}</b>
                <small>{KIND_NOTE[k.kind]}</small>
                <small className="suv__measurements">{k.measurements.join(' · ')}</small>
              </li>
            ))}
          </ul>
        </section>

        <section className="suv__section" aria-labelledby="suv-cast" data-testid="size-cast-section">
          <h2 className="suv__title" id="suv-cast"><W s="size-universe.cast">Your cast’s sizes</W></h2>
          <p className="suv__line"><W s="size-universe.cast">Every character’s recorded sizes, from their measurements. Open a character to measure them.</W></p>
          <SizeUniverseCast />
        </section>
      </div>
    </PageShell>
    </WordsProvider>
  );
}
