/** Designer House — Projects (preview36 layer 23): every production as a card, each opening its profile. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { HouseProjectCards } from '../../../components/DesignerHouse';

export const dynamic = 'force-dynamic';

export default function Projects(): React.ReactElement {
  return (
    <DesignerFrame active="projects" title={<>Designer <em>House</em></>}>
      <HouseProjectCards />
    </DesignerFrame>
  );
}
