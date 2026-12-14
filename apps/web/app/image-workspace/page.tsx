/**
 * THE IMAGE WORKSPACE (preview36: a Resources item in the designer's
 * sidebar). A reference picture with numbered markers, the words of the
 * image wanted, and a size, saved as a brief for the team, and generated
 * (components/ImageWorkspace.tsx).
 *
 * `?picture=<file id>` opens a picture from My Library as the reference;
 * `?character=<id>` or `?costume=<id>` opens it for a look, so a generated
 * picture can be attached to that look for Look review (ImageWorkspaceLook).
 */
import { ImageWorkspace } from '../../components/ImageWorkspace';
import type { LookFor } from '../../components/ImageWorkspaceLook';
import { PageShell } from '../../components/PageShell';
import { ReferencePictures } from '../../components/ReferencePictures';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (v: string | string[] | undefined): string | null => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);

export default async function ImageWorkspacePage({ searchParams }: {
  searchParams: Promise<{ prompt?: string | string[]; picture?: string | string[]; costume?: string | string[]; character?: string | string[] }>;
}): Promise<React.ReactElement> {
  /* `?prompt=` — a question handed over by Costume AI Research's "Image" output; the picture is made only when Generate is pressed. */
  const sp = await searchParams;
  const asked = sp.prompt;
  const startPicture = idOf(sp.picture);
  const costume = idOf(sp.costume);
  const character = idOf(sp.character);
  // A look names its character, so a look wins when both are given.
  const lookFor: LookFor | null = costume !== null ? { kind: 'costume', id: costume } : character !== null ? { kind: 'character', id: character } : null;
  const prompt = typeof asked === 'string' && asked.trim() !== '' ? asked.trim().slice(0, 500) : undefined;
  const session = await readSession();
  const title = <>Image <em>workspace</em></>;
  if (session === null) return <PageShell active="image-workspace" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="image-workspace" title={title} crumb="Reference, markers, prompt">
      <ReferencePictures>
        <ImageWorkspace orgId={session.orgId} {...(prompt === undefined ? {} : { initialPrompt: prompt })} startPicture={startPicture} lookFor={lookFor} />
      </ReferencePictures>
    </PageShell>
  );
}
