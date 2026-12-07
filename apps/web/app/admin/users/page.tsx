/** Sir's Users page (until his own lands: the console's people search). */
import { AdminPeople } from '../../../components/admin/AdminConsole';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><AdminPeople /></Legacy>;
}
