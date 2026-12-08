/**
 * WEBSITE FONTS — sir's 7 December Resources page (his `fnup` panel): the
 * site's fonts, and a replacement that changes every page for whoever picks it
 * (components/studio/WebsiteFonts.tsx, lib/site-fonts.ts).
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { StudioIcon } from '../../components/studio/StudioIcon';
import { WebsiteFonts } from '../../components/studio/WebsiteFonts';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = 'Website fonts';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="website-fonts" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="website-fonts" title={TITLE} crumb="Resources" bare keepCrumbs>
      <div className="sv-abp sv-sup sv-msup sv-fnup sv-own" data-testid="fonts-page">
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="pen" s={12} sw={1.8} /></span>
          <h1 className="sv-sp-title">{TITLE}</h1>
          <span className="sv-ms-sub">Resources · fonts used on every page</span>
          <Link className="sv-x sv-sp-x sv-a" href="/studio/resources" data-testid="fonts-close">✕ Close</Link>
        </div>
        <div className="sv-ms-b">
          <WebsiteFonts />
        </div>
      </div>
    </PageShell>
  );
}
