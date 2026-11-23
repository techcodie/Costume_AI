/**
 * Prepare a proposal, as a page (preview36 `openProposalPicker`). The Menu
 * bar's gold pill and Designer House's tab row open the same picker as a
 * dialog (Update 5, Prompt 13b); this address stays as a deep link to it.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ProposalPickerGrid } from '../../../components/ProposalPicker';

export const dynamic = 'force-dynamic';

export default function PrepareProposal(): React.ReactElement {
  return (
    <DesignerFrame active="proposal" title={<>Prepare a <em>proposal</em></>}>
      <p className="prj__muted">Pick the project — the proposal builds itself from its characters, team, references, tailors, scenes and budget.</p>
      <ProposalPickerGrid />
    </DesignerFrame>
  );
}
