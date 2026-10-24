/**
 * THE STUDENTS LIBRARY — a real entry point into existing reference and
 * design resources, not a second, students-flavoured copy of any of them.
 *
 * Every number on this page comes from the SAME reads the Designer pages
 * already make (`GET /v1/projects/:id/moodboards`, `.../characters`,
 * `.../design-requests`, `.../merchandise/collections`) — there is no
 * students-only endpoint and no invented count. Each category card below
 * links straight to the real tool that owns that resource; this page itself
 * owns no data and holds no editing UI.
 *
 * Reference images are broken down by the SAME closed vocabulary
 * (`MOODBOARD_IMAGE_CATEGORIES`) `MoodboardsWorkspace` already tags every
 * upload with — a category a designer already chose, not a second
 * classification invented for this page. "N of M available" mirrors that
 * component's own phrasing for a missing storage object, so the same fact
 * is never worded two different ways across the product.
 */
import Link from 'next/link';

import { DevBanner } from '../../../components/DevBanner';
import { StudentNav } from '../../../components/StudentNav';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import {
  MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL as CATEGORY_LABEL,
  type Character, type DesignRequestListResponse,
  type MerchandiseCollectionListResponse, type MoodboardImageCategory, type MoodboardListResponse,
  type Session, type StudyBoardListResponse,
} from '../../../lib/api';

export const dynamic = 'force-dynamic';

interface Roster {
  projectId: string;
  projectTitle: string;
  characters: Character[];
}

async function tryFetch<T>(session: Session, path: string): Promise<{ data: T | null; unreachable: boolean }> {
  try {
    const result = await apiFetch<T>(session, path);
    return { data: result.ok ? result.body : null, unreachable: unreadable(result) };
  } catch {
    return { data: null, unreachable: true };
  }
}

interface CategoryTally { total: number; available: number }

function tallyByCategory(moodboards: MoodboardListResponse | null): Record<MoodboardImageCategory, CategoryTally> {
  const tally = Object.fromEntries(
    MOODBOARD_IMAGE_CATEGORIES.map((c) => [c, { total: 0, available: 0 }]),
  ) as Record<MoodboardImageCategory, CategoryTally>;
  if (moodboards === null) return tally;
  for (const board of moodboards.moodboards) {
    for (const image of board.images) {
      tally[image.category].total += 1;
      if (image.available) tally[image.category].available += 1;
    }
  }
  return tally;
}

export default async function StudentsLibrary(): Promise<React.ReactElement> {
  const session = await readSession();

  let moodboards: MoodboardListResponse | null = null;
  let roster: Roster | null = null;
  let designRequests: DesignRequestListResponse | null = null;
  let merchandise: MerchandiseCollectionListResponse | null = null;
  let studyBoards: StudyBoardListResponse | null = null;
  let anyUnreachable = false;

  if (session !== null) {
    const [mb, ch, dr, mc, sb] = await Promise.all([
      tryFetch<MoodboardListResponse>(session, `/v1/projects/${session.projectId}/moodboards`),
      tryFetch<Roster>(session, `/v1/projects/${session.projectId}/characters`),
      tryFetch<DesignRequestListResponse>(session, `/v1/projects/${session.projectId}/design-requests`),
      tryFetch<MerchandiseCollectionListResponse>(session, `/v1/projects/${session.projectId}/merchandise/collections`),
      tryFetch<StudyBoardListResponse>(session, `/v1/projects/${session.projectId}/study-boards`),
    ]);
    moodboards = mb.data;
    roster = ch.data;
    designRequests = dr.data;
    merchandise = mc.data;
    studyBoards = sb.data;
    anyUnreachable = mb.unreachable || ch.unreachable || dr.unreachable || mc.unreachable || sb.unreachable;
  }

  const studyBoardCount = studyBoards?.studyBoards.length ?? null;
  const studyPinCount = studyBoards?.studyBoards.reduce((n, b) => n + b.imagesTotal, 0) ?? null;

  const categoryTally = tallyByCategory(moodboards);
  const totalReferenceImages = Object.values(categoryTally).reduce((n, t) => n + t.total, 0);

  const characters = roster?.characters ?? null;
  const measuredCount = characters?.filter((c) => c.hasMeasurements).length ?? null;
  const totalLooks = characters?.reduce((n, c) => n + c.costumeCount, 0) ?? null;

  const requestsWithConcepts = designRequests?.designRequests.filter((r) => r.concepts.length > 0).length ?? null;

  const totalProducts = merchandise?.collections.reduce((n, c) => n + c.productCount, 0) ?? null;

  return (
    <div className="shell">
      <StudentNav active="student-library" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">Lib<em>rary</em></h1>
          <div className="page-head__crumb" data-testid="students-library-crumb">
            {session === null ? 'NOT SIGNED IN'
              : anyUnreachable ? 'SOME DATA COULD NOT BE READ'
                : 'Real resources from your current production'}
          </div>
        </header>

        {session === null ? <NoSession /> : null}

        {session !== null ? (
          <div data-testid="students-library-page" data-hydrated="true">
            {anyUnreachable ? (
              <ApiUnreachable what="an empty category here could mean either nothing has been uploaded yet or a service that is actually down, and only one of those is honest to show." />
            ) : null}

            <section className="panel" data-testid="students-library-study-boards">
              <div className="panel__eyebrow">YOUR STUDY BOARDS</div>
              <h2 className="panel__headline">Your own research, kept apart from the production’s boards</h2>
              <div className="students-library-grid">
                <Link href="/students/moodboards" className="students-library-card" data-testid="students-library-card-study-boards">
                  <span className="students-library-card__title">Study Boards</span>
                  <span className="students-library-card__count">
                    {studyBoardCount === null || studyPinCount === null
                      ? 'not available'
                      : `${studyBoardCount} board${studyBoardCount === 1 ? '' : 's'} · ${studyPinCount} pin${studyPinCount === 1 ? '' : 's'}`}
                  </span>
                  <span className="students-library-card__detail">
                    A brief, keywords, a palette and sources for each question you research.
                  </span>
                </Link>
              </div>
            </section>

            <section className="panel" data-testid="students-library-references">
              <div className="panel__eyebrow">REFERENCE IMAGES</div>
              <h2 className="panel__headline">By category, from your Moodboards</h2>
              <p className="panel__detail">
                {totalReferenceImages === 0
                  ? 'Nothing uploaded yet — add references in Moodboards and they will be categorised here.'
                  : `${totalReferenceImages} reference image${totalReferenceImages === 1 ? '' : 's'} across every board in your current production.`}
              </p>
              <div className="students-library-grid" data-testid="students-library-reference-grid">
                {MOODBOARD_IMAGE_CATEGORIES.map((category) => {
                  const tally = categoryTally[category];
                  return (
                    <Link
                      key={category}
                      // Phase 45: `category` comes only from iterating the
                      // real `MOODBOARD_IMAGE_CATEGORIES` vocabulary above —
                      // every value here is guaranteed valid by construction,
                      // never a second, hand-typed category list that could
                      // drift from Moodboards' own.
                      href={`/moodboards?category=${category}`}
                      className="students-library-card"
                      data-testid={`students-library-category-${category}`}
                    >
                      <span className="students-library-card__title">{CATEGORY_LABEL[category]}</span>
                      <span className="students-library-card__count">
                        {tally.total === 0 ? 'none yet' : `${tally.available} of ${tally.total} available`}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="panel" data-testid="students-library-cast">
              <div className="panel__eyebrow">CAST &amp; COSTUMES</div>
              <h2 className="panel__headline">Characters, measurements and saved looks</h2>
              <div className="students-library-grid" data-testid="students-library-cast-grid">
                <Link href="/characters" className="students-library-card" data-testid="students-library-card-characters">
                  <span className="students-library-card__title">Cast Roster</span>
                  <span className="students-library-card__count">
                    {characters === null ? 'not available' : `${characters.length} character${characters.length === 1 ? '' : 's'}`}
                  </span>
                  <span className="students-library-card__detail">Parsed from your current production&apos;s script.</span>
                </Link>
                <Link href="/measurements/specs" className="students-library-card" data-testid="students-library-card-measurements">
                  <span className="students-library-card__title">Sizes &amp; Measurements</span>
                  <span className="students-library-card__count">
                    {measuredCount === null ? 'not available' : `${measuredCount} measured`}
                  </span>
                  <span className="students-library-card__detail">Garment specifications and the fitting simulator.</span>
                </Link>
                <Link href="/costume" className="students-library-card" data-testid="students-library-card-looks">
                  <span className="students-library-card__title">Costume Looks</span>
                  <span className="students-library-card__count">
                    {totalLooks === null ? 'not available' : `${totalLooks} saved look${totalLooks === 1 ? '' : 's'}`}
                  </span>
                  <span className="students-library-card__detail">Across every character in the cast roster.</span>
                </Link>
              </div>
            </section>

            <section className="panel" data-testid="students-library-concepts">
              <div className="panel__eyebrow">DESIGN REQUESTS &amp; CONCEPTS</div>
              <h2 className="panel__headline">Ideas raised against a reference, and what came back</h2>
              <div className="students-library-grid" data-testid="students-library-concepts-grid">
                <Link href="/design-requests" className="students-library-card" data-testid="students-library-card-requests">
                  <span className="students-library-card__title">Design Requests</span>
                  <span className="students-library-card__count">
                    {designRequests === null ? 'not available' : `${designRequests.designRequests.length} request${designRequests.designRequests.length === 1 ? '' : 's'}`}
                  </span>
                  <span className="students-library-card__detail">
                    {requestsWithConcepts === null ? '' : `${requestsWithConcepts} with at least one generated concept.`}
                  </span>
                </Link>
                <Link href="/merchandise" className="students-library-card" data-testid="students-library-card-merchandise">
                  <span className="students-library-card__title">Movie Merch Collections</span>
                  <span className="students-library-card__count">
                    {merchandise === null ? 'not available' : `${merchandise.collections.length} collection${merchandise.collections.length === 1 ? '' : 's'}`}
                  </span>
                  <span className="students-library-card__detail">
                    {totalProducts === null ? '' : `${totalProducts} product${totalProducts === 1 ? '' : 's'} across them.`}
                  </span>
                </Link>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
