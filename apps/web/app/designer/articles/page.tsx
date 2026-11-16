/**
 * Articles & knowledge (preview36's name, layer 29; it was Designer Home's
 * Articles & Glossary). Saved articles with chips per production (real
 * counts, and "Untagged"), each opened in a new tab; and a Glossary tab
 * showing the product's own terms and this production's measurement library.
 */
import Link from 'next/link';

import { DesignerFrame } from '../../../components/DesignerFrame';
import { LibraryGrid } from '../../../components/LibraryGrid';
import { MeasurementGlossary } from '../../../components/MeasurementGlossary';
import { GLOSSARY } from '../../../lib/glossary';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Articles({ searchParams }: { searchParams: Promise<{ tab?: string }> }): Promise<React.ReactElement> {
  const { tab } = await searchParams;
  const projects = await productionsForPickers();
  const glossary = tab === 'glossary';
  return (
    <DesignerFrame active="articles" title={<>Articles &amp; <em>knowledge</em></>}>
      <div className="tprof__subtabs" role="group" aria-label="Articles or glossary">
        <Link href="/designer/articles" aria-current={glossary ? undefined : 'page'} className={`dhome__tab${glossary ? '' : ' is-current'}`} data-testid="articles-tab-articles">Articles</Link>
        <Link href="/designer/articles?tab=glossary" aria-current={glossary ? 'page' : undefined} className={`dhome__tab${glossary ? ' is-current' : ''}`} data-testid="articles-tab-glossary">Glossary</Link>
      </div>
      {glossary ? (
        <section className="tprof__panel" data-testid="glossary">
          <h3 className="tprof__panel-title">Terms used in this product</h3>
          <dl className="dhome__glossary">
            {GLOSSARY.map((t) => (
              <div key={t.key} data-testid="glossary-term" data-term={t.key}><dt>{t.word}</dt><dd>{t.definition}</dd></div>
            ))}
          </dl>
          <MeasurementGlossary />
        </section>
      ) : (
        <section className="tprof__panel">
          <LibraryGrid listUrl="/api/saved-articles" itemBase="/api/saved-articles" noun="article" layout="list" search linkKey="url"
            testid="articles" exportName="saved-articles.csv"
            filter={{ key: 'projectId', options: projects.map((p) => ({ value: p.id, label: p.title })), noneLabel: 'Untagged' }}
            empty={{ line: 'Articles worth keeping — on a craft, a period, a technique — go here.', lineArt: 'document' }}
            fields={[
              { key: 'title', label: 'Title', kind: 'text', required: true, max: 300 },
              { key: 'url', label: 'Link (https://)', kind: 'url', required: true, max: 500 },
              { key: 'publisher', label: 'Publisher', kind: 'text', max: 120 },
              { key: 'readMinutes', label: 'Read time (minutes)', kind: 'int' },
              { key: 'projectId', label: 'Production', kind: 'enum', options: [{ value: '', label: 'Untagged' }, ...projects.map((p) => ({ value: p.id, label: p.title }))] },
              { key: 'note', label: 'Your note', kind: 'textarea', max: 2000 },
              { key: 'tags', label: 'Tags, comma-separated', kind: 'tags' },
            ]}
            metaKeys={['publisher', 'readMinutes', 'note']} />
        </section>
      )}
    </DesignerFrame>
  );
}
