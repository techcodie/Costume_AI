/** The console's old address; sir's CMS keeps the training videos as a tab of Menus and pages (docs/cms.md). */
import { redirect } from 'next/navigation';

export default function Page(): never {
  redirect('/admin/menus?tab=training');
}
