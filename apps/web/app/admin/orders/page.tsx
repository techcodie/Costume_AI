/** Sir's Orders and payments (docs/cms.md; components/cms/pages/Orders.tsx). */
import { OrdersPage } from '../../../components/cms/pages/Orders';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <OrdersPage />;
}
