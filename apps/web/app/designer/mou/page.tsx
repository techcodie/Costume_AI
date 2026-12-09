/**
 * MOU DRAFTER — sir's 7 December "MOU with AI" (Send proposal → MOU): "describe the deal in your own words. The studio
 * drafts the MOU clause by clause for you to review" (components/deals/MouDrafter.tsx, GET /api/mous, 0187).
 *
 * Named "MOU drafter" here, not "with AI": the clauses come from fixed templates in code, filled with the terms, and
 * no model writes them (CLAUDE.md: a deterministic result is never presented as a model's).
 *
 *   ?draft=<id>   the draft open on the page — the link a team share's notification carries
 */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { MouDrafter } from '../../../components/deals/MouDrafter';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MouPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="mou" title={<em>MOU drafter</em>} crumb="Not signed in"><NoSession /></PageShell>;
  const { draft } = await searchParams;
  return (
    <PageShell active="mou" title={<em>MOU drafter</em>} crumb="Drafted clause by clause, for you to review" bare>
      <MouDrafter initialDraft={typeof draft === 'string' && UUID.test(draft) ? draft : null} />
    </PageShell>
  );
}
