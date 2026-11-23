/** Designer Home — Patterns: the org’s pattern library, across workshops, as preview36's Master Pattern Library (`dw-patterns`). */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { PatternsLibrary } from '../../../components/PatternsLibrary';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="patterns" title={<><em>Patterns</em></>}>
      <PatternsLibrary layout="p36" />
    </DesignerFrame>
  );
}
