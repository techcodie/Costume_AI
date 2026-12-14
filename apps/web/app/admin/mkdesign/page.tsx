/** Sir's 14 December Marketing: EmailDesigner (components/cms/pages/EmailDesigner.tsx). */
import '../../cms-marketing.css';
import { Suspense } from 'react';

import { EmailDesigner } from '../../../components/cms/pages/EmailDesigner';

export const dynamic = 'force-dynamic';

/** The designer reads ?template= and ?start=, which needs a Suspense boundary. */
export default function Page(): React.ReactElement {
  return <Suspense fallback={null}><EmailDesigner /></Suspense>;
}
