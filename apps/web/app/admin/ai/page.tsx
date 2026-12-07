/** Sir's AI usage (until his own lands: each organisation's monthly AI cap). */
import { AiBudgets } from '../../../components/AiBudgets';
import { Legacy } from '../../../components/cms/Legacy';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <Legacy><AiBudgets /></Legacy>;
}
