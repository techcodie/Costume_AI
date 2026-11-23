/** Billing — bank statements (preview36 layer 26's sixth tab), saved for the team (`/v1/kept`). */
import { BankStatements } from '../../../../components/BillingPreview';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingHead } from '../../../../components/DesignerOperations';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Statements(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack pvo-bill">
        {/* The statement form is always open below; the head's action takes you to it. */}
        <BillingHead current="statements" action={<a className="button button--primary button--sm" href="#bank-statement-form" data-testid="statement-new">＋ New bank statement</a>} />
        <BankStatements orgId={session?.orgId ?? ''} />
      </div>
    </DesignerFrame>
  );
}
