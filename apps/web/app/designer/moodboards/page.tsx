/**
 * Designer Home — Moodboards: every board in every production, as the design's
 * board cards. Read through the existing per-production moodboard route; no
 * moodboard file is changed. A board opens in Moodboards, where it is edited.
 *
 * EACH CARD OPENS ITS BOARD (preview36 8393–8432: every `.pin-board` is a
 * click target). The link is the board's own address, by its id —
 * `hrefFor('moodboard', id)` — so a board of the session's production opens
 * on Mood board, and a board of another production lands on Mood board's "in
 * another production" panel with the switch (Update 5, Prompt 15b).
 */
import Link from 'next/link';

import { DesignerFrame } from '../../../components/DesignerFrame';
import { LineArt } from '../../../components/LineArt';
import { hrefFor } from '../../../lib/entities';
import { apiFetch, readSession } from '../../../lib/proxy';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

interface Board { id: string; name: string; subjectKind: string; characterName?: string | null; imagesTotal: number; images: { id: string; url: string | null; available: boolean }[] }

export default async function Moodboards(): Promise<React.ReactElement> {
  const session = await readSession();
  const projects = await productionsForPickers();
  const read = await Promise.all(projects.map(async (p) => {
    if (session === null) return { project: p, boards: [] as Board[], failed: true };
    try {
      const r = await apiFetch<{ moodboards?: Board[] }>(session, `/v1/projects/${p.id}/moodboards`);
      return { project: p, boards: r.ok ? r.body.moodboards ?? [] : [], failed: !r.ok };
    } catch {
      return { project: p, boards: [] as Board[], failed: true };
    }
  }));
  const boards = read.flatMap((x) => x.boards.map((b) => ({ ...b, projectTitle: x.project.title })));
  const failed = read.filter((x) => x.failed).length;
  return (
    <DesignerFrame active="moodboards" title={<><em>Moodboards</em></>}>
      <div className="dhome__stack" data-testid="designer-moodboards">
        <div className="tlib__toolbar">
          <p className="tprof__muted">Every board in every production. {boards.length} board{boards.length === 1 ? '' : 's'}.</p>
          <Link className="button button--primary button--sm" href="/moodboards" data-testid="designer-moodboards-new">+ New board</Link>
        </div>
        {failed === 0 ? null : <p className="tlib__error" role="alert">{failed} production{failed === 1 ? '' : 's'} could not be read.</p>}
        {boards.length === 0 ? (
          <div className="libgrid__empty" data-testid="designer-moodboards-empty"><LineArt name="document" /><p>No boards yet.</p></div>
        ) : (
          <ul className="dcreate__boards">
            {boards.map((b) => {
              const shown = b.images.filter((i) => i.available && i.url !== null).slice(0, 3);
              return (
                <li key={b.id} className="dcreate__board dstudio-board" data-testid="designer-moodboard" data-board={b.id}>
                  <Link className="dstudio-board__link" href={hrefFor('moodboard', b.id)} data-testid={`designer-moodboard-open-${b.id}`}>
                    <div className="dcreate__board-images">
                      {shown.length === 0 ? <LineArt name="document" /> : shown.map((i, n) => (
                        <img key={i.id} src={i.url ?? ''} alt="" className={n === 0 ? 'is-large' : undefined} />
                      ))}
                    </div>
                    <strong>{b.name}</strong>
                    <span className="tprof__muted" data-testid={`designer-moodboard-count-${b.id}`}>
                      {b.imagesTotal} image{b.imagesTotal === 1 ? '' : 's'} · {b.projectTitle}{b.characterName == null ? '' : ` · ${b.characterName}`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </DesignerFrame>
  );
}
