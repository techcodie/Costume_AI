/**
 * ARTICLES & KNOWLEDGE (preview36 layer 29), as its seven tabs: the knowledge
 * base, saved links, e-commerce bookmarks, favourite brands, the glossary,
 * videos and references (`KNOWLEDGE_TABS`).
 *
 * Saved links are the saved articles table, with chips per production (real
 * counts, and "Untagged"), each opened in a new tab. E-commerce bookmarks and
 * favourite brands are their own pages with their tables. The knowledge base,
 * the glossary's own terms, notes and pictures, videos and references are
 * saved for the team (Update 5, Prompt 4: `lib/use-knowledge.ts`). The glossary
 * tab also keeps the product's own terms and the production's measurement
 * library, as it did.
 */
import { CostumeGlossary } from '../../../components/CostumeGlossary';
import { DesignerFrame } from '../../../components/DesignerFrame';
import { FieldArticles } from '../../../components/FieldArticles';
import { KnowledgeBase } from '../../../components/KnowledgeBase';
import { KnowledgeTabs } from '../../../components/KnowledgeTabs';
import { KnowledgeReferences, KnowledgeVideos } from '../../../components/KnowledgeMedia';
import { LibraryGrid } from '../../../components/LibraryGrid';
import { MeasurementGlossary } from '../../../components/MeasurementGlossary';
import { ResearchTagged } from '../../../components/ResearchTagged';
import { GLOSSARY } from '../../../lib/glossary';
import { readSession } from '../../../lib/proxy';
import { readPlace } from '../../../lib/research-tags';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

const HERE = ['kb', 'links', 'glossary', 'videos', 'refs'] as const;
type Here = (typeof HERE)[number];
const isHere = (t: string | undefined): t is Here => HERE.some((h) => h === t);

export default async function Articles({ searchParams }: {
  searchParams: Promise<{ tab?: string; folder?: string; article?: string; term?: string; research?: string }>;
}): Promise<React.ReactElement> {
  const { tab, folder, article, term, research } = await searchParams;
  /* Update 5, Prompt 13a: `?research=project:<id>` or `menu:<key>` — the research tagged to one place. */
  const tagged = readPlace(research);
  const session = await readSession();
  const orgId = session?.orgId ?? '';
  const active: Here = isHere(tab) ? tab : 'kb';
  return (
    <DesignerFrame active="articles" title={<>Articles &amp; <em>knowledge</em></>}>
      {/* preview36's kn-head and kn-tabs: the open book, the title and line, the seven tabs with their counts. */}
      {active === 'kb' && tagged === null && folder === undefined && article === undefined ? <FieldArticles /> : null}
      <KnowledgeTabs active={active} home />
      {active === 'kb' ? (tagged !== null
        ? <ResearchTagged place={tagged} />
        : <KnowledgeBase orgId={orgId} folderId={folder ?? null} articleId={article ?? null} />) : null}
      {active === 'links' ? <SavedLinks /> : null}
      {active === 'glossary' ? (
        <>
          <CostumeGlossary orgId={orgId} termKey={term ?? null} />
          {term === undefined ? (
            <section className="tprof__panel" data-testid="glossary">
              <h3 className="tprof__panel-title">Terms used in this product</h3>
              <dl className="dhome__glossary">
                {GLOSSARY.map((t) => (
                  <div key={t.key} data-testid="glossary-term" data-term={t.key}><dt>{t.word}</dt><dd>{t.definition}</dd></div>
                ))}
              </dl>
              <MeasurementGlossary />
            </section>
          ) : null}
        </>
      ) : null}
      {active === 'videos' ? <KnowledgeVideos orgId={orgId} folderId={folder ?? null} /> : null}
      {active === 'refs' ? <KnowledgeReferences orgId={orgId} /> : null}
    </DesignerFrame>
  );
}

async function SavedLinks(): Promise<React.ReactElement> {
  const projects = await productionsForPickers();
  return (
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
  );
}
