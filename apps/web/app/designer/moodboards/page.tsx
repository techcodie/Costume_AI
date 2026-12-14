/**
 * PINTEREST MOOD BOARD — sir's 7 December page (components/commerce/PinterestBoards.tsx): his boards, a board with
 * every pin, a pin enlarged with its remark and pushed to Plan your mood board, his plan sheet and Generated images, on
 * the studio's reference boards (0141, 0178, 0193). `?board=<id>` opens one board. Pinterest is shown by Pinterest's
 * own embed (0227): there is no sign-in to come back from.
 *
 * Both views are reference pictures (0227): the consent form first, the watermark, and saving turned off.
 *
 * `?tab=reference` is what this page drew before (the teacher's 26 November Moodboards: the Design Studio tabs and
 * the Moodboard Studio of reference boards tagged to a project, a movie, a scene and a client, with each picture's
 * points and look, components/ReferenceBoards.tsx), so nothing that worked is lost.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { PageShell } from '../../../components/PageShell';
import { ReferenceBoards } from '../../../components/ReferenceBoards';
import { ReferencePictures } from '../../../components/ReferencePictures';
import { NoSession } from '../../../components/StatePanels';
import { PinterestBoards } from '../../../components/commerce/PinterestBoards';
import { readSession } from '../../../lib/proxy';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; board?: string }> }): Promise<React.ReactElement> {
  const { tab, board } = await searchParams;
  const productions = await productionsForPickers();
  if (tab === 'reference') {
    return (
      <DesignerFrame active="moodboards" title={<>Moodboards · <em>Reference boards</em></>} crumb="Own boards and Pinterest references, tagged to project, movie and scene">
        <ReferencePictures><ReferenceBoards productions={productions.map((p) => p.title)} /></ReferencePictures>
      </DesignerFrame>
    );
  }
  const session = await readSession();
  if (session === null) return <PageShell active="dh-moodboards" title="Pinterest mood board" crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="dh-moodboards" title="Pinterest mood board" crumb="Collect images into boards, plan a look from them" bare>
      <PinterestBoards productions={productions.map((p) => p.title)} startBoard={typeof board === 'string' && UUID.test(board) ? board : null} />
      <p className="sv-lb-more"><a href="/designer/moodboards?tab=reference" data-testid="mb-reference-link">Reference boards with points, looks and client tags</a> are on their own page.</p>
    </PageShell>
  );
}
