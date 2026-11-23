/**
 * Prepare a proposal, as a page (preview36 `openProposalPicker`). The Menu
 * bar's gold pill and Designer House's tab row open the same picker as a
 * dialog (Update 5, Prompt 13b); this address stays as a deep link to it,
 * drawn as preview36 draws the picker: its line, the productions two by two,
 * and "＋ New project first" under them.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { NewProjectFirst, ProposalPickerGrid } from '../../../components/ProposalPicker';

export const dynamic = 'force-dynamic';

export default function PrepareProposal(): React.ReactElement {
  return (
    <DesignerFrame active="proposal" title={<>Prepare a <em>proposal</em></>}>
      <div className="mpg-prop mpg-prop--page">
        <p className="ppk__line">Pick the project — the proposal builds itself from its characters, team, references, tailors, scenes and budget.</p>
        <ProposalPickerGrid newCard={false} />
        <div className="ppk__foot"><NewProjectFirst /></div>
      </div>
    </DesignerFrame>
  );
}
