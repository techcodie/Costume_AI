/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November
 * 2026), one subject at a time: his head ("Components · Encyclopedia", the
 * subject's name, Close), then the encyclopedia itself (Encyclopedia.tsx).
 *
 * His page opens as a layer over his stage; here it is the page at
 * /components/<subject>, inside his frame, and Close goes back to his
 * Components group page.
 *
 * Read from the API: his subjects with the studio's picture counts, and the
 * one subject — its vocabulary, its pictures, my saves of it, and the saves
 * others shared with me. A failed read says so; it never renders as an empty
 * encyclopedia, which would look exactly like a studio with no pictures.
 *
 * Above the studio's own pictures, for the five subjects that are also sir's
 * CMS groups, the components CostumeAI Studio published there
 * (our-content/PlatformComponents.tsx).
 *
 * Its fixed words are sir's to change in Live editing (0228; key "components"),
 * which opens /components. Every subject draws the same words, so every subject
 * reads them: a text changed there never reverts when a visitor opens another
 * subject. The subjects, categories, types and pictures are data, not words.
 */
import { notFound } from 'next/navigation';

import { PageShell } from '../PageShell';
import { ApiUnreachable, NoSession } from '../StatePanels';
import { StudioIcon } from '../studio/StudioIcon';
import { GroupClose } from '../studio/GroupClose';
import { apiFetch, readSession } from '../../lib/proxy';
import { readPageWords } from '../../lib/site-words-server';
import type { CmPicture, CmSave, CmShared, CmSubject, CmSubjectSummary } from '../../lib/components-taxonomy';
import { GROUP_OF_SUBJECT, type PublicComponent } from '../cms/content';
import { PlatformComponents } from '../our-content/PlatformComponents';
import { W, WordsProvider } from '../site/Words';
import { Encyclopedia } from './Encyclopedia';

interface SubjectRead { subject: CmSubject; pictures: CmPicture[]; mine: CmSave[]; shared: CmShared[]; savedTotal: number }

const one = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v !== '' ? v : null);

export async function ComponentsPage({ slug, active, search }: {
  slug: string;
  /** The side-menu item this page lights: his "Components" item, or one subject's. */
  active: string;
  search: Record<string, string | string[] | undefined>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active={active} title="Components" crumb="Not signed in"><NoSession /></PageShell>;
  const group = GROUP_OF_SUBJECT[slug];
  const [list, sub, ours] = await Promise.all([
    apiFetch<{ subjects: CmSubjectSummary[]; savedTotal: number }>(session, '/v1/components').catch(() => null),
    apiFetch<SubjectRead>(session, `/v1/components/${encodeURIComponent(slug)}`).catch(() => null),
    group === undefined ? null : apiFetch<{ components: PublicComponent[] }>(session, `/v1/platform-components?group=${encodeURIComponent(slug)}`).catch(() => null),
  ]);
  if (sub !== null && sub.status === 404) notFound();
  if (list === null || sub === null || !list.ok || !sub.ok) {
    return (
      <PageShell active={active} title="Components" crumb="Encyclopedia">
        <ApiUnreachable what="an empty encyclopedia looks exactly like a studio that has added no pictures." />
      </PageShell>
    );
  }
  const s = sub.body;
  const words = await readPageWords('components', search['words'] === 'edit');
  return (
    <WordsProvider page="components" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active={active} title={s.subject.name} crumb={`Components · ${s.subject.caption}`} bare>
      <div className="sv-abp sv-sup sv-cmp sv-own sv-cm-page" data-testid="cm-page" data-subject={s.subject.slug}>
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="gem" s={26} sw={1.6} /></span>
          <div>
            <div className="sv-cm-bc"><W s="components.head">Components · Encyclopedia</W></div>
            <h1 className="sv-sp-title" data-testid="cm-title">{s.subject.name}</h1>
          </div>
          <GroupClose slug="components" className="sv-x sv-sp-x sv-a" testid="cm-close" />
        </div>
        {group === undefined ? null : ours !== null && ours.ok
          ? <PlatformComponents group={group} initial={ours.body.components} />
          : <p className="sv-cm-note" role="status" data-testid="platform-components-failed">The components CostumeAI Studio publishes here could not be read. Refresh to try again.</p>}
        <Encyclopedia
          key={s.subject.slug}
          subjects={list.body.subjects}
          subject={s.subject}
          pictures={s.pictures}
          mine={s.mine}
          shared={s.shared}
          savedTotal={s.savedTotal}
          currentProjectId={session.projectId}
          start={{ category: one(search['cat']), tab: one(search['tab']), type: one(search['type']) }}
        />
      </div>
    </PageShell>
    </WordsProvider>
  );
}
