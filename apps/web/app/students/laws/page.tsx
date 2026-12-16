/**
 * Students workspace — Fashion Laws: sir's Fashion Law Library (16 December), the same library as the designer's
 * /fashion-law, inside the students frame (components/fashion-law/FashionLawApp.tsx). The official sources the class
 * keeps are one link away, at /students/laws/sources.
 */
import '../../fashion-law.css';
import '../../fashion-law-app.css';

import { FashionLawApp } from '../../../components/fashion-law/FashionLawApp';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { StudentHero } from '../../../components/StudentsWorkspace';
import { WordsProvider } from '../../../components/site/Words';
import { readSession } from '../../../lib/proxy';
import { readPageWords } from '../../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return <PageShell active="student-laws" workspace="students" title={<>Fashion <em>Laws</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  /* The library's saved words (Live editing edits them on /fashion-law); never an editor here. */
  const words = await readPageWords('fashion-law', false);
  return (
    <WordsProvider page="fashion-law" words={words.words} edit={false}>
      <PageShell active="student-laws" workspace="students" title={<>Fashion <em>Laws</em></>} crumb="Study">
        <StudentHero />
        <FashionLawApp frame="students" />
      </PageShell>
    </WordsProvider>
  );
}
