/**
 * Pinterest board (preview36's `dw-moodboard`, "Pinterest Moodboard"): every
 * board in every production, as the design's board cards. Read through the
 * existing per-production moodboard route; no moodboard file is changed. A
 * board opens in Mood board, where it is edited.
 *
 * AS PREVIEW36 DRAWS IT (the designer's pages as preview36, 24 November 2026):
 * one white panel — a search row with "+ Create board" and "+ Save Pin", then
 * the boards as collages with their pin counts, ending with a "New board"
 * tile. Boards are made, and pictures pinned, on Mood board, so those three
 * open it. The search is the address's `?q=`: board, production or character.
 * Nothing here syncs with Pinterest, and the panel does not say it does.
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

export default async function Moodboards(
  { searchParams }: { searchParams: Promise<{ q?: string | string[] }> },
): Promise<React.ReactElement> {
  const raw = (await searchParams).q;
  const q = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
  const session = await readSession();
  const projects = await productionsForPickers();
  const [read, me] = await Promise.all([
    Promise.all(projects.map(async (p) => {
      if (session === null) return { project: p, boards: [] as Board[], failed: true };
      try {
        const r = await apiFetch<{ moodboards?: Board[] }>(session, `/v1/projects/${p.id}/moodboards`);
        return { project: p, boards: r.ok ? r.body.moodboards ?? [] : [], failed: !r.ok };
      } catch {
        return { project: p, boards: [] as Board[], failed: true };
      }
    })),
    session === null ? null : apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
  ]);
  const boards = read.flatMap((x) => x.boards.map((b) => ({ ...b, projectTitle: x.project.title })));
  const needle = q.toLowerCase();
  const shown = needle === '' ? boards
    : boards.filter((b) => [b.name, b.projectTitle, b.characterName ?? ''].join(' ').toLowerCase().includes(needle));
  const failed = read.filter((x) => x.failed).length;
  const who = me !== null && me.ok ? (me.body.displayName ?? me.body.email) : '';
  return (
    <DesignerFrame active="moodboards" title={<>Pinterest <em>Moodboard</em></>}>
      <div className="dhome__stack" data-testid="designer-moodboards">
        <section className="pinb" aria-label="Your boards" data-testid="pin-board-panel">
          <form className="pinb__bar" role="search" action="/designer/moodboards" method="get">
            {who === '' ? null : <span className="pinb__avatar" aria-hidden="true">{who.trim().charAt(0).toUpperCase()}</span>}
            <label className="visually-hidden" htmlFor="pinb-q">Search your boards</label>
            <input id="pinb-q" name="q" type="search" className="pinb__search" defaultValue={q} maxLength={120}
              placeholder="Search your boards — by board, production or character" data-testid="pin-board-search" />
            <Link className="button button--ghost button--sm" href="/moodboards" data-testid="designer-moodboards-new">+ Create board</Link>
            <Link className="button button--sm" href="/moodboards" data-testid="designer-moodboards-save-pin">+ Save Pin</Link>
          </form>
          {failed === 0 ? null : <p className="tlib__error" role="alert">{failed} production{failed === 1 ? '' : 's'} could not be read.</p>}
          {boards.length === 0 ? (
            <div className="libgrid__empty" data-testid="designer-moodboards-empty"><LineArt name="document" /><p>No boards yet.</p></div>
          ) : (
            <ul className="dcreate__boards pinb__boards">
              {shown.map((b) => {
                const pics = b.images.filter((i) => i.available && i.url !== null).slice(0, 3);
                return (
                  <li key={b.id} className="dcreate__board dstudio-board pinb__board" data-testid="designer-moodboard" data-board={b.id}>
                    <Link className="dstudio-board__link" href={hrefFor('moodboard', b.id)} data-testid={`designer-moodboard-open-${b.id}`}>
                      <div className="dcreate__board-images pinb__collage">
                        {pics.length === 0 ? <LineArt name="document" /> : pics.map((i, n) => (
                          <img key={i.id} src={i.url ?? ''} alt="" className={n === 0 ? 'is-large' : undefined} />
                        ))}
                      </div>
                      <strong>{b.name}</strong>
                      <span className="pinb__count" data-testid={`designer-moodboard-count-${b.id}`}>
                        {b.imagesTotal} pin{b.imagesTotal === 1 ? '' : 's'} · {b.projectTitle}{b.characterName == null ? '' : ` · ${b.characterName}`}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {needle === '' ? (
                <li>
                  <Link className="pinb__new" href="/moodboards" data-testid="pin-board-new-tile">
                    <span aria-hidden="true">＋</span><b>New board</b><small>Create</small>
                  </Link>
                </li>
              ) : null}
            </ul>
          )}
          {needle !== '' && shown.length === 0 && boards.length > 0 ? <p className="tprof__muted" data-testid="pin-board-none">No board matches &ldquo;{q}&rdquo;.</p> : null}
        </section>
      </div>
    </DesignerFrame>
  );
}
