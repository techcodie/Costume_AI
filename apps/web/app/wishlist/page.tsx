/**
 * WISH LIST — sir's 7 December Wish list (Freelance gigs → Wish list): "heart anything in the shop, marketplace or
 * gigs. Your wish list gathers it with a running total" (components/deals/WishList.tsx, GET /api/wishlist, 0186).
 *
 * The hearts themselves stay where they are: the Shop, the Marketplace and Design customizations keep a product in
 * the studio's saved products, and Find work saves a gig. This page gathers them and moves them into a budget.
 */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { WishList } from '../../components/deals/WishList';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function WishListPage(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="wishlist" title={<em>Wish list</em>} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="wishlist" title={<em>Wish list</em>} crumb="Everything hearted, with a running total" bare>
      <WishList />
    </PageShell>
  );
}
