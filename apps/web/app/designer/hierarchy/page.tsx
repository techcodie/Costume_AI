/** Designer House — Team hierarchy (preview36 layer 23): each production's house, team and who reports to whom. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { HierarchyCards } from '../../../components/DesignerHouse';

export const dynamic = 'force-dynamic';

export default function Hierarchy(): React.ReactElement {
  return (
    <DesignerFrame active="hierarchy" title={<>Designer <em>House</em></>}>
      <HierarchyCards />
    </DesignerFrame>
  );
}
