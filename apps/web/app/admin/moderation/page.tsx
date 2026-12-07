/** The console's old address; sir's CMS keeps this page at /admin/approvals (docs/cms.md). */
import { redirect } from 'next/navigation';

export default function Page(): never {
  redirect('/admin/approvals');
}
