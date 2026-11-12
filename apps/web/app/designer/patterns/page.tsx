/** Designer Home — Patterns: the org’s pattern library, across workshops. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { PatternsLibrary } from '../../../components/PatternsLibrary';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="patterns" title={<><em>Patterns</em></>}>
      <PatternsLibrary />
    </DesignerFrame>
  );
}
