/** Sir's Approval queue (until his own lands: the reports on published items). */
import { Legacy } from '../../../components/cms/Legacy';
import { ModerationQueue } from '../../../components/SharedBoards';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><ModerationQueue /></Legacy>;
}
