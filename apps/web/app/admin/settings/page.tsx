/** Sir's Settings (until his own tabs land: the company and policies, the care details, the switches, the backups, the health checks). */
import { AdminBackups, AdminFeatures, AdminHealth } from '../../../components/admin/AdminConsole';
import { AdminCareSettings } from '../../../components/AdminCareSettings';
import { AdminSettings } from '../../../components/AdminSettings';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <>
      <Legacy><AdminFeatures /></Legacy>
      <Legacy><AdminSettings /><AdminCareSettings /></Legacy>
      <Legacy><AdminHealth /></Legacy>
      <Legacy><AdminBackups /></Legacy>
    </>
  );
}
