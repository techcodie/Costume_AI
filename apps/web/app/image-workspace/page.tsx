/**
 * THE IMAGE WORKSPACE (preview36: a Resources item in the designer's
 * sidebar). A reference picture with numbered markers, the words of the
 * image wanted, and a size, kept as a brief in this browser; generating the
 * image is not connected (components/ImageWorkspace.tsx).
 */
import { ImageWorkspace } from '../../components/ImageWorkspace';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function ImageWorkspacePage(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Image <em>workspace</em></>;
  if (session === null) return <PageShell active="image-workspace" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="image-workspace" title={title} crumb="Reference, markers, prompt">
      <ImageWorkspace orgId={session.orgId} />
    </PageShell>
  );
}
