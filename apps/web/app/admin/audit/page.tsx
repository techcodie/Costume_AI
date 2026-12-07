/** Sir's Admin audit log (until his own lands: the console's audit list). */
import { AdminAudit } from '../../../components/admin/AdminConsole';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><AdminAudit /></Legacy>;
}
