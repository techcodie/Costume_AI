/** Sir's Production houses page (until his own lands: every organisation's plan). */
import { AdminOrgs } from '../../../components/AdminOrgs';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><AdminOrgs /></Legacy>;
}
