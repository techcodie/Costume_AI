/** Sir's assistant, the admin side (components/cms/assistant/Assistant.tsx). `?tab=` opens one of its six tabs. */
import '../../cms-assistant.css';

import { Assistant } from '../../../components/cms/assistant/Assistant';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }): Promise<React.ReactElement> {
  const { tab } = await searchParams;
  return <Assistant initialTab={typeof tab === 'string' ? tab : undefined} />;
}
