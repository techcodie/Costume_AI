/** Designer Home — Tech Pack Creator: chosen designs, a specification, assign, priority, Send or Save as draft, and past requests. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { TechPacks } from '../../../components/DesignerCreate';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ design?: string }> }): Promise<React.ReactElement> {
  const { design } = await searchParams;
  return (
    <DesignerFrame active="tech-packs" title={<>Tech Pack <em>Creator</em></>}>
      <TechPacks preselect={design !== undefined && UUID.test(design) ? design : null} />
    </DesignerFrame>
  );
}
