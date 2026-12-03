/**
 * THE IMAGE WORKSPACE (preview36: a Resources item in the designer's
 * sidebar). A reference picture with numbered markers, the words of the
 * image wanted, and a size, saved as a brief for the team; generating the
 * image is not connected (components/ImageWorkspace.tsx).
 */
import { ImageWorkspace } from '../../components/ImageWorkspace';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function ImageWorkspacePage({ searchParams }: { searchParams: Promise<{ prompt?: string | string[] }> }): Promise<React.ReactElement> {
  /* `?prompt=` — a question handed over by Costume AI Research's "Image" output; the picture is made only when Generate is pressed. */
  const asked = (await searchParams).prompt;
  const prompt = typeof asked === 'string' && asked.trim() !== '' ? asked.trim().slice(0, 500) : undefined;
  const session = await readSession();
  const title = <>Image <em>workspace</em></>;
  if (session === null) return <PageShell active="image-workspace" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="image-workspace" title={title} crumb="Reference, markers, prompt">
      <ImageWorkspace orgId={session.orgId} {...(prompt === undefined ? {} : { initialPrompt: prompt })} />
    </PageShell>
  );
}
