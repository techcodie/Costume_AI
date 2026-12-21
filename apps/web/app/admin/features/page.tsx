/** The console's old address; sir's CMS keeps this under Settings (docs/cms.md). */
import { redirect } from 'next/navigation';

export default function Page(): never {
  redirect('/admin/settings?tab=flags');
}
