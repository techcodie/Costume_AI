/** The console's old address; sir's CMS keeps this page at /admin/users (docs/cms.md). */
import { redirect } from 'next/navigation';

export default function Page(): never {
  redirect('/admin/users');
}
