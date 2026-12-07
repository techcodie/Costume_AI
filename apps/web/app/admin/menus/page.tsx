/** Sir's Menus and pages (until his own lands: the banner and the training videos). */
import { AdminAnnouncements } from '../../../components/admin/AdminConsole';
import { AdminTraining } from '../../../components/AdminTraining';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <><Legacy><AdminAnnouncements /></Legacy><Legacy><AdminTraining /></Legacy></>;
}
