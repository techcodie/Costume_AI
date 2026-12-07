/** Sir's page editor (components/cms/pages/PageEditor.tsx): one CMS page, its sections and a live preview. */
import { PageEditor } from '../../../../components/cms/pages/PageEditor';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <PageEditor id={id} />;
}
