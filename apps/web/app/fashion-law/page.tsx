/**
 * THE FASHION LAW LIBRARY — sir's 16 December app, in the designer's Resources (components/fashion-law/FashionLawApp.tsx).
 *
 * His five tabs are addresses on this page (#library, #file-a-design, #protect, #glossary, #saved). The same library
 * is the Students workspace's Fashion Laws (/students/laws). Its fixed words follow Live editing (`fashion-law`).
 */
import '../fashion-law.css';
import '../fashion-law-app.css';

import { FashionLawApp } from '../../components/fashion-law/FashionLawApp';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { W, WordsProvider } from '../../components/site/Words';
import { readSession } from '../../lib/proxy';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ words?: string | string[] }> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="fashion-law" title={<>Fashion law <em>library</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const words = await readPageWords('fashion-law', sp.words === 'edit');
  return (
    <WordsProvider page="fashion-law" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
      <PageShell active="fashion-law" title={<><W s="fashion-law.title">Fashion law</W> <em><W s="fashion-law.title">library</W></em></>} crumb="Resources">
        <FashionLawApp frame="designer" />
      </PageShell>
    </WordsProvider>
  );
}
