/**
 * Billing — bills kept from paper (preview36 layer 26's "Upload" on a new
 * purchase or sales bill): the picture or PDF, what is on it and what it is
 * for, saved for the team. It does not count toward a total; each card opens
 * the tagged production's budget, where purchase bills are recorded.
 */
import Link from 'next/link';

import { PaperBills } from '../../../../components/BillingPreview';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingHead } from '../../../../components/DesignerOperations';
import { loadProjects } from '../../../../lib/project-profile';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function PaperBillsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const productions = session === null ? null : await loadProjects(session);
  return (
    <DesignerFrame active="billing" title={<>Bills from <em>paper</em></>}>
      <div className="dhome__stack pvo-bill">
        <BillingHead current="purchase" />
        <p><Link href="/designer/billing/purchase">← Purchase bills</Link></p>
        {productions !== null && !productions.ok ? (
          <p className="prj__note" role="alert" data-testid="paper-productions-unread">The productions could not be read, so a bill cannot be tagged to one now.</p>
        ) : null}
        <PaperBills
          orgId={session?.orgId ?? ''}
          productions={productions?.ok === true ? productions.value.map((p) => ({ id: p.id, title: p.title })) : []}
          current={session?.projectId ?? ''}
        />
      </div>
    </DesignerFrame>
  );
}
