/** Designer Home — Clients: the production houses you work for, and personal clients. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { DesignerClients } from '../../../components/DesignerScreens';

export const dynamic = 'force-dynamic';

export default async function Clients(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="clients" title={<><em>Clients</em></>}>
      <DesignerClients />
    </DesignerFrame>
  );
}
