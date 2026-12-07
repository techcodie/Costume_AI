/** Sir's Dashboard (until his own lands: the console's overview, counted now). */
import { AdminOverview } from '../../components/admin/AdminConsole';
import { Legacy } from '../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><AdminOverview /></Legacy>;
}
