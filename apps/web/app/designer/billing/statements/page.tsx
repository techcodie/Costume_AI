/** Billing — bank statements (preview36 layer 26's sixth tab), saved for the team (`/v1/kept`). */
import { BankStatements } from '../../../../components/BillingPreview';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingTabs } from '../../../../components/DesignerOperations';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Statements(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingTabs current="statements" />
        <BankStatements orgId={session?.orgId ?? ''} />
      </div>
    </DesignerFrame>
  );
}
