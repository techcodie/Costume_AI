/**
 * DESIGN CUSTOMIZATIONS AND STYLING — sir's 7 December page
 * (components/customize/CustomizeStudio.tsx): a shop of the garments
 * CostumeAI Studio publishes for customising, the design studio each one
 * opens, the products kept with the heart, and the studio's saved designs.
 * `?view=saved` and `?view=my` open his two other tabs; `?product=<id>` opens
 * the studio on a product, `?design=<id>` on a saved design.
 *
 * `?tab=workspace` is what this page drew before: preview36's 3D Design &
 * Styling, the try-on on a figure drawn from three sides and the print
 * preview, on the merchandise garment shapes (a 2D figure turned to each view,
 * not a 3D render, and the page says so). A styling save's link (`?item=`)
 * opens it there too, so nothing that worked is lost.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { Styling } from '../../../components/DesignerCreate';
import { PageShell } from '../../../components/PageShell';
import { SectionTabs } from '../../../components/SectionTabs';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { CustomizeStudio } from '../../../components/customize/CustomizeStudio';
import type { Product, Production } from '../../../lib/customize';
import { STYLING_TABS } from '../../../lib/designer-nav';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLE = 'Design customizations and styling';

export default async function Page({ searchParams }: {
  searchParams: Promise<{ tab?: string; item?: string; view?: string; product?: string; design?: string }>;
}): Promise<React.ReactElement> {
  const q = await searchParams;
  if (q.tab === 'workspace' || typeof q.item === 'string') {
    return (
      <DesignerFrame active="styling" title={<>3D Design &amp; <em>Styling</em></>}>
        <SectionTabs tabs={STYLING_TABS} active="styling" label="3D design & styling" testid="styling-tab" />
        <Styling />
      </DesignerFrame>
    );
  }
  const session = await readSession();
  if (session === null) return <PageShell active="dh-styling" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [shop, productions] = await Promise.all([
    apiFetch<{ products: Product[] }>(session, '/v1/customize/shop').catch(() => null),
    apiFetch<{ productions: Production[] }>(session, '/v1/customize/productions').catch(() => null),
  ]);
  if (shop === null || !shop.ok) {
    return (
      <PageShell active="dh-styling" title={TITLE} crumb="Could not be read">
        <ApiUnreachable what="an empty shop looks exactly like one CostumeAI Studio has published nothing in." />
      </PageShell>
    );
  }
  const view = q.view === 'saved' ? 'fav' : q.view === 'my' ? 'my' : 'shop';
  return (
    <PageShell active="dh-styling" title={TITLE} crumb="Pick a product, customise it, save it" bare>
      <CustomizeStudio initialProducts={shop.body.products} productions={productions !== null && productions.ok ? productions.body.productions : null}
        startView={view} startProduct={typeof q.product === 'string' && UUID.test(q.product) ? q.product : null}
        startDesign={typeof q.design === 'string' && UUID.test(q.design) ? q.design : null} />
      <p className="sv-lb-more"><a href="/designer/styling?tab=workspace" data-testid="dcs-workspace-link">The 3D design &amp; styling workspace</a> (a try-on on a figure, and the print preview) is on its own page.</p>
    </PageShell>
  );
}
