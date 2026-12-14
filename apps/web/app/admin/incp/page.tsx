/** Sir's 14 December Influencers group: Influencer coupons (components/cms/pages/Influencers.tsx; docs/cms.md). */
import { InfluencerCouponsPage } from '../../../components/cms/pages/Influencers';
import '../../cms-influencers.css';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <div data-testid="cms-page-incp"><InfluencerCouponsPage /></div>;
}
