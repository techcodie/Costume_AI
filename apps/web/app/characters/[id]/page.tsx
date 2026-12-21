/**
 * A CHARACTER'S PROFILE — the teacher's Overview tab (components/pc): how
 * complete the profile is, who plays them, and the wardrobe money the budget
 * plan holds for them. Under his cards, the character's costumes (the editor,
 * with `?costume=<id>` opening one) and the scenes they appear in, in script
 * order: the costume work his profile counts, kept where it always was.
 */
import Link from 'next/link';

import { HeadingWithMark } from '../../../components/CorrectedMark';
import { CostumeEditor } from '../../../components/CostumeEditor';
import { CharacterLooks } from '../../../components/CharacterProfileFrame';
import { CharacterPage } from '../../../components/pc/CharacterPage';
import { completeness } from '../../../components/pc/CharacterFrame';
import { OverviewTab } from '../../../components/pc/CharacterTabs';
import { NextFitting } from '../../../components/schedule/NextFitting';
import { sceneLabel } from '../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const query = await searchParams;
  const linkedCostume = typeof query['costume'] === 'string' && query['costume'].trim() !== '' ? query['costume'].trim() : null;
  return (
    <CharacterPage id={id} tab="overview" render={(page) => {
      const c = page.detail;
      const speaking = c.appearances.filter((a) => a.speaking).length;
      const voiceOnly = c.appearances.filter((a) => !a.physicallyPresent).length;
      const printedAs = c.aliases.filter((a) => a !== c.canonicalName);
      return (
        <>
          <OverviewTab characterId={c.id} projectId={c.projectId} name={c.canonicalName} checks={completeness(page)} actors={page.actors}
            plan={page.plan} archived={page.card.archived} />
          {/* The production's schedule (0151): this character's next fitting. */}
          <NextFitting characterId={c.id} projectId={c.projectId} name={c.canonicalName} />
          <div className="pc-card" style={{ marginTop: 14 }} data-testid="pc-costumes">
            <h3 style={{ fontSize: 24 }}>Costumes</h3>
            <p className="pc-mut" style={{ margin: '4px 0 10px', fontSize: 13 }}>
              Each costume, the scenes it is worn in, and its sheet for the tailor.{' '}
              <Link href={`/image-workspace?character=${c.id}`} data-testid="pc-costumes-image-workspace">Design a look in the Image workspace →</Link>
            </p>
            <CharacterLooks character={c} />
            <CostumeEditor characterId={c.id} characterName={c.canonicalName} initial={c.costumes} appearances={c.appearances} linkedCostumeId={linkedCostume} />
          </div>
          <div className="pc-card appearances" style={{ marginTop: 14 }}>
            <h3 style={{ fontSize: 24 }}>Appearances</h3>
            <p className="pc-mut" style={{ margin: '4px 0 6px', fontSize: 13 }}>Every scene this character is in, in script order. A voice-only appearance is marked: heard, not seen, and needing no costume.</p>
            <p className="appearances__facts" data-testid="appearances-facts">
              Speaking in <span data-testid="speaking-count">{speaking}</span> {speaking === 1 ? 'scene' : 'scenes'}
              {voiceOnly > 0 ? <> · voice only in <span data-testid="voice-only-count">{voiceOnly}</span></> : null}
              {printedAs.length > 0 ? <> · also printed as {printedAs.join(', ')}</> : null}
            </p>
            <ul className="appearances__list" data-testid="appearances">
              {c.appearances.map((a) => (
                <li key={a.sceneId} className="appearances__item" data-scene={a.sceneKey}>
                  <span className="appearances__number">{sceneLabel(a, a.scriptNumbersScenes)}</span>
                  <span className="appearances__slug"><HeadingWithMark scene={a} empty="" /></span>
                  {!a.physicallyPresent ? <span className="appearances__voice" title="Voice only — needs no costume">voice only</span> : null}
                  {!a.speaking ? <span className="appearances__silent">non-speaking</span> : null}
                </li>
              ))}
            </ul>
          </div>
        </>
      );
    }} />
  );
}
