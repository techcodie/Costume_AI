/**
 * One way every tab of the teacher's character profile renders: the page's
 * states (not signed in, not found, unreadable, in another production), then
 * his frame around the tab.
 */
import { notFound } from 'next/navigation';

import { PageShell } from '../PageShell';
import { ApiUnreachable, NoSession } from '../StatePanels';
import { loadPcCharacter, type PcCharacterPage } from '../../lib/pc-character';
import { CharacterFrame } from './CharacterFrame';
import { SwitchAndOpen } from './PcSwitch';
import { RecordElsewhere } from '../RecordElsewhere';
import { findElsewhere } from '../../lib/elsewhere';
import { readSession } from '../../lib/proxy';
import { hrefFor } from '../../lib/entities';

type Ready = Extract<PcCharacterPage, { state: 'ready' }>;

export async function CharacterPage({ id, tab, render }: { id: string; tab: string; render: (page: Ready) => React.ReactNode }): Promise<React.ReactElement> {
  const page = await loadPcCharacter(id);
  if (page.state === 'not-found') notFound();
  if (page.state === 'no-session' || page.state === 'unreachable') {
    return (
      <PageShell active="characters" title={<>Characters <em>Profile</em></>} crumb={page.state === 'no-session' ? 'Not signed in' : 'Could not be read'}>
        {page.state === 'no-session' ? <NoSession /> : <ApiUnreachable what="this character's profile." />}
      </PageShell>
    );
  }
  if (page.state === 'elsewhere') {
    /* Every character route answers for the production you are in; this one is another production's.
       The app's own way to it (components/RecordElsewhere.tsx) — one switch away is never "not found". */
    const session = await readSession();
    const where = session === null ? null : await findElsewhere(session, 'character', id).catch(() => null);
    if (where !== null) {
      return (
        <PageShell active="characters" title={<>Characters <em>Profile</em></>} crumb={where.projectTitle} item={where.label}>
          <RecordElsewhere where={where} noun="Character" href={hrefFor('character', id)} />
        </PageShell>
      );
    }
    return (
      <PageShell active="characters" title={<>Characters <em>Profile</em></>} crumb={page.card.projectTitle} item={page.card.name} bare keepCrumbs>
        <div className="pc-root pc-own"><div className="pc-wrap">
          <div className="pc-card" data-testid="pc-character-elsewhere" style={{ maxWidth: 640 }}>
            <div className="pc-lab">{page.card.projectTitle}</div>
            <h1 style={{ fontSize: 34, margin: '4px 0 8px' }}>{page.card.name}</h1>
            <p className="pc-mut" style={{ fontSize: 13.5 }}>
              {page.card.name} is in <b>{page.card.projectTitle}</b>. The studio is working in another production just now, and a character’s profile opens in its own.
            </p>
            {page.card.archived ? <p className="pc-mut">{page.card.projectTitle} is archived. Restore it to work on its characters.</p>
              : <SwitchAndOpen projectId={page.card.projectId} href={hrefFor('character', page.card.id)} label={`Work in ${page.card.projectTitle}`} />}
          </div>
        </div></div>
      </PageShell>
    );
  }
  return (
    <PageShell active="characters" title={<>Characters <em>Profile</em></>} crumb={page.card.projectTitle} item={page.card.name} bare keepCrumbs>
      <CharacterFrame page={page} tab={tab}>{render(page)}</CharacterFrame>
    </PageShell>
  );
}
