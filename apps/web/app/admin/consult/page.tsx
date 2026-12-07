/** Sir's Consult us requests (until his own lands: the care and consult queues). */
import { AdminCareQueue, AdminConsultQueue } from '../../../components/admin/AdminConsole';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <><Legacy><AdminConsultQueue /></Legacy><Legacy><AdminCareQueue /></Legacy></>;
}
