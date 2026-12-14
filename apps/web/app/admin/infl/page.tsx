/** Sir's 14 December Influencers group: Registered influencers (components/cms/pages/Influencers.tsx; docs/cms.md). */
import { InfluencersPage } from '../../../components/cms/pages/Influencers';
import '../../cms-influencers.css';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <div data-testid="cms-page-infl"><InfluencersPage /></div>;
}
