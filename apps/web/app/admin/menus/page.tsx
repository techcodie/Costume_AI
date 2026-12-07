/** Sir's Menus and pages (components/cms/pages/Menus.tsx). `?tab=` opens one of its tabs (the old /admin/training opens its own). */
import { Menus } from '../../../components/cms/pages/Menus';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }): Promise<React.ReactElement> {
  const { tab } = await searchParams;
  return <Menus initialTab={typeof tab === 'string' ? tab : undefined} />;
}
