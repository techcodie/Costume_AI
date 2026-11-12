/** Designer Home — Research notes, private to their author (decision D2: no AI behind it yet). */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ResearchNotes } from '../../../components/DesignerScreens';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Research(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="research" title={<>Research <em>notes</em></>}>
      <ResearchNotes projects={await productionsForPickers()} />
    </DesignerFrame>
  );
}
