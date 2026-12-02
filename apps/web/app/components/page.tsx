/** The teacher's Components encyclopedia, opened on his first subject, "Types of garments", as his page opens. */
import { ComponentsPage } from '../../components/cm/ComponentsPage';
import { CM_FIRST } from '../../lib/components-taxonomy';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  return <ComponentsPage slug={CM_FIRST} active="components" search={await searchParams} />;
}
