/**
 * A CHARACTER'S PROFILE HERO AND TABS (design 9363–9398), shared by every tab.
 *
 * The hero shows what the team recorded (photo, gender only when recorded,
 * casting note, age as written) beside the parser's facts (scenes, costumes)
 * and the measurement record's own date. Looks are the character's costumes,
 * each linking to it: the look's picture where its review has one, otherwise
 * the look sketch the cast portal draws (CharacterLookThumbs, D43) — no image
 * is invented for a costume, and a sketch says it is one.
 *
 * Tabs are URLs. Overview is today's page, unchanged below this frame.
 */
import Link from 'next/link';

import { GENDER_LABEL, type Profile } from '../lib/character-types';
import type { CharacterDetail } from '../lib/api';
import { toDisplay } from '../lib/units';
import { formatDay } from '../lib/sizes';
import type { LookSketchFacts } from '../lib/look-sketch';
import { apiFetch, readSession } from '../lib/proxy';
import { HeroActions, HeroPhoto } from './CharacterProfile';
import { CharacterLookThumbs, type HeroLook } from './CharacterLookThumbs';
import { ConnectedLayout } from './ConnectedPanel';
import { EarlierReading } from './EarlierReading';
import { NextStep } from './NextStep';
import { hrefFor, viewOptions } from '../lib/entities';

export const CHARACTER_TABS = [
  { key: 'overview', label: 'Overview', path: '' },
  { key: 'identity', label: 'Identity & Contact', path: '/identity' },
  /* preview36's label (`cp-tab` "Measurements"); the body view is on this tab. */
  { key: 'measurements', label: 'Measurements', path: '/measurements' },
  { key: 'moodboard', label: 'Moodboard', path: '/moodboard' },
  { key: 'hair-makeup', label: 'Hair & Makeup', path: '/hair-makeup' },
  { key: 'palettes', label: 'Colour Palettes', path: '/palettes' },
  { key: 'co-stars', label: 'Co-stars', path: '/co-stars' },
] as const;

/**
 * The hero's looks: each costume with its review's picture and sketch, read from
 * the look reviews the cast portal reads (`/v1/look-reviews/projects/:id`). A
 * failed read leaves each look's picture unknown, said by its initials as before.
 */
export async function CharacterLooks({ character }: { character: CharacterDetail }): Promise<React.ReactElement | null> {
  const known = new Map<string, { pictureFileId: string; sketch: LookSketchFacts | null }>();
  const session = await readSession();
  if (session !== null) {
    try {
      const r = await apiFetch<{ reviews?: { costumeId: string; pictureFileId: string; sketch?: LookSketchFacts }[] }>(
        session, `/v1/look-reviews/projects/${character.projectId}`);
      if (r.ok) for (const x of r.body.reviews ?? []) known.set(x.costumeId, { pictureFileId: x.pictureFileId, sketch: x.sketch ?? null });
    } catch {
      /* The looks still link to their costumes; what they look like is unknown. */
    }
  }
  const looks: HeroLook[] = character.costumes.map((c) => ({
    costumeId: c.id, name: c.name, pictureFileId: known.get(c.id)?.pictureFileId ?? '', sketch: known.get(c.id)?.sketch ?? null,
  }));
  return <CharacterLookThumbs characterId={character.id} looks={looks} />;
}

export function CharacterProfileFrame({ character, profile, tab, children }: {
  character: CharacterDetail; profile: Profile | null; tab: (typeof CHARACTER_TABS)[number]['key']; children: React.ReactNode;
}): React.ReactElement {
  const m = character.measurements;
  const height = m?.heightCm ?? null;
  return (
    /* Update 5, Prompt 15b: the character's Connected rail, beside every tab. */
    <ConnectedLayout kind="character" id={character.id}>
    <div className="cprof" data-testid="character-profile">
      <section className="cprof__hero" data-testid="profile-hero">
        <HeroPhoto characterId={character.id} name={character.canonicalName} photoUrl={profile?.photoUrl ?? null} />
        <div className="cprof__hero-main">
          <h2 className="cprof__name" data-testid="profile-name">
            {/* The page's one rendering of the name (the Overview no longer repeats it below the tabs). */}
            <span data-testid="character-name">{character.canonicalName}</span>
            {profile?.gender == null ? null : <span className="tprof__pill" data-testid="profile-gender">{GENDER_LABEL[profile.gender]}</span>}
          </h2>
          {profile?.roleNote == null ? null : <p className="tprof__muted" data-testid="profile-role">{profile.roleNote}</p>}
          <dl className="cprof__stats">
            {profile?.ageText == null ? null : <div><dt>Age</dt><dd data-testid="profile-age">{profile.ageText}</dd></div>}
            {height === null ? null : <div><dt>Height</dt><dd>{toDisplay(height, 'cm', 'length')} cm</dd></div>}
            <div><dt>Scenes</dt><dd>{character.leftBehind ? <EarlierReading /> : character.sceneCount}</dd></div>
            <div><dt>Costumes</dt><dd>{character.costumeCount}</dd></div>
            {/* Update 5, Prompt 15h: the shared day format, never a raw ISO date. */}
            <div><dt>Measured</dt><dd data-testid="profile-measured">{m === null ? '—' : `on ${formatDay(m.updatedAt)}`}</dd></div>
          </dl>
          {character.costumes.length === 0 ? null : <CharacterLooks character={character} />}
          <HeroActions characterId={character.id} />
        </div>
      </section>
      <nav className="cprof__tabs" aria-label="Character profile" data-testid="profile-tabs">
        {CHARACTER_TABS.map((t) => (
          <Link key={t.key} href={hrefFor('character', character.id, viewOptions(t.path))} className={`dhome__tab${t.key === tab ? ' is-current' : ''}`}
            aria-current={t.key === tab ? 'page' : undefined} data-testid={`profile-tab-${t.key}`}>{t.label}</Link>
        ))}
      </nav>
      <div className="cprof__screen">{children}</div>
      {/* Update 5, Prompt 15f: the character's next step, from the record. */}
      <NextStep kind="character" id={character.id} />
    </div>
    </ConnectedLayout>
  );
}
