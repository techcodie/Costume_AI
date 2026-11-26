/**
 * MOODBOARDS, as the teacher drew them (26 November 2026) — Design Studio's
 * Pinterest Moodboard: the design's two tabs (Made to measure and this), then
 * the Moodboard Studio of the designer's own reference boards, uploads and
 * Pinterest pins tagged to a project, a movie, a scene and a client
 * (components/ReferenceBoards.tsx, on 0141). The studio's productions are
 * offered as the project's suggestions. A production's character and costume
 * boards stay on Mood board, where they are made.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ReferenceBoards } from '../../../components/ReferenceBoards';
import { StudioTabs } from '../../../components/StudioTabs';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const productions = await productionsForPickers();
  return (
    <DesignerFrame active="moodboards" title={<>Moodboards · <em>Reference boards</em></>} crumb="Own boards and Pinterest references, tagged to project, movie and scene">
      <StudioTabs current="mood" />
      <ReferenceBoards productions={productions.map((p) => p.title)} />
    </DesignerFrame>
  );
}
