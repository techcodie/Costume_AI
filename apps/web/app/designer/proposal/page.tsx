/** Prepare a proposal (preview36 layer 23's picker, and layer 31's Menu bar link): pick the production. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ProposalPicker } from '../../../components/DesignerHouse';

export const dynamic = 'force-dynamic';

export default function PrepareProposal(): React.ReactElement {
  return (
    <DesignerFrame active="proposal" title={<>Prepare a <em>proposal</em></>}>
      <ProposalPicker />
    </DesignerFrame>
  );
}
