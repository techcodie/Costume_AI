/**
 * ABOUT US · HOME — the teacher's `__HOME` page, as his 7 December file draws
 * it, which his file opens first: two pages on one rail. 01 Vision — "239
 * Countries" over a globe under his new sky, with icons floating over the
 * land, ten flags and his pill buttons; why we are building this, with his
 * icons model (Today's costume world · Organised with CostumeAI · Growing with
 * CostumeAI); his "16 ideas" banner; the gaps behind every costume call
 * sheet; and the film-industries globe with a card per hub. 02 Ideation — the
 * star-cast panel, the craft wall, three moves, and the open questions, each
 * of which can be answered. Open to anybody.
 *
 * Not drawn, or drawn differently, and why (CLAUDE.md: never render an
 * invented number, never a placeholder that looks like data):
 *   - his film strip ("Plan a collection intelligently…") and his
 *     photographs: the pictures are his file's own embedded images, not the
 *     studio's, and a reel of them would show looks nobody here made;
 *   - "What directors tell us is missing": his quotations, credited to job
 *     titles, are drawn as the problems they describe, with no quotation
 *     marks and no credit (lib/about.ts GAPS) — nobody said them;
 *   - the star-cast panel says what the app's cast panel does: an actor sees
 *     their looks and leaves notes; approving is the designer's, director's
 *     or producer's; there is no look book and no accountant;
 *   - the star-cast phone's animated run (a sample actor with "5 projects · 4
 *     looks waiting"): the phone shows the panel's sign-in, which is real.
 * "239 Countries" is his headline, kept as he wrote it.
 *
 * Its words are sir's to change in Live editing (0228): each text is a <W>, and
 * what was published replaces the design's own words for it, never the design.
 * The counts beside them ("239", "16") are figures, not words, and stay.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { AboutFrame, readAboutCare } from '../../components/about/AboutFrame';
import { W, WordsProvider } from '../../components/site/Words';
import { readPageWords } from '../../lib/site-words-server';
import { CastSteps } from '../../components/about/AboutMotion';
import { CraftWall, DotsModel, GapStrip, HomeBackToStart, HomeRail, HookGlobe, IndustriesGlobe, Moves, QuestionReply } from '../../components/about/HomeParts';
import { IdeasBanner } from '../../components/about/IdeasBanner';
import { PillLink } from '../../components/about/PillLink';
import { INNOVATIONS, OPEN_QUESTIONS } from '../../lib/about';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'About us · CostumeAI Studio' };

/** His headline figure, as he wrote it. */
const HEADLINE_COUNTRIES = 239;

/* What the cast panel does (apps/api/src/routes/portals.ts): a look goes up with its picture, the actor
   sees it by scene and leaves notes for the roles they choose, and the designer, director or producer
   approves it — the actor is told. His "approve, reject", his look book and his accountant are not drawn. */
const CAST_STEPS = [
  { b: 'Designer puts up the look', small: 'Its picture goes up for review' },
  { b: 'Look reaches the cast panel', small: 'It appears with the actor’s scenes' },
  { b: 'Actor leaves notes', small: 'Pinned on the picture, for the people they choose' },
  { b: 'The look is approved', small: 'By the designer, director or producer, and the actor is told' },
].map((x) => ({ id: x.b, b: <W s="home.cast.step">{x.b}</W>, small: <W s="home.cast.step">{x.small}</W> }));

export default async function AboutHome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const [words, { signedIn }] = await Promise.all([
    readPageWords('home', (await searchParams)['words'] === 'edit'),
    readAboutCare(),
  ]);
  return (
    <AboutFrame current="home" title="About us">
      <WordsProvider page="home" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null}>
        <div className="sv-hm" data-testid="about-home">
          <HomeRail />
          <div className="sv-hm-p">
            <div className="sv-hm-hook sv-hm-s" id="ab-home"><HookGlobe countries={HEADLINE_COUNTRIES} /></div>
            <div className="sv-hm-grow sv-hm-s">
              <div className="sv-hm-gw">
                <div className="sv-hm-gwl">
                  <div className="sv-hm-eyb sv-dk"><W s="home.why">Why we are building this</W></div>
                  <h2 className="sv-hm-gh"><W s="home.why">Costume design,</W><br /><span><W s="home.why">organised</W></span>,<br /><span><W s="home.why">supported</W></span><br /><W s="home.why">and</W> <span><W s="home.why">growing</W></span>.</h2>
                  <p className="sv-hm-gp"><W s="home.why">Costume designers work across every film industry in the world, yet the craft has no organised home: no shared standards, no common place to be found, and little support for people who work alone. CostumeAI Studio is being built to change that, with affordable access for students and independent designers.</W></p>
                  <Link className="sv-btn sv-dk sv-a" href="/sign-in?tab=signup"><W s="home.why">Join the platform</W></Link>
                </div>
                <DotsModel />
              </div>
              {/* His 7 December file shows the "16 ideas" banner here as well as on Innovations. */}
              <div className="sv-hm-ibn"><IdeasBanner /></div>
              <GapStrip />
            </div>
            <div className="sv-hm-gs sv-hm-s" id="hm-globe" data-testid="about-industries">
              <div className="sv-hm-gh">
                <div className="sv-hm-eyb sv-dk"><W s="home.globe">Every film industry</W></div>
                <h2 className="sv-hm-h2s"><W s="home.globe">Home to the world’s</W> <em><W s="home.globe">costume designers</W></em></h2>
                <p><W s="home.globe">From Bollywood to Hollywood, Nollywood to K-cinema. One platform, one community, every craft.</W></p>
              </div>
              <IndustriesGlobe />
            </div>
          </div>

          <div className="sv-hm-p" id="hm-ideation">
            <section className="sv-cph" id="hm-cast">
              <div className="sv-cph-tx">
                <span className="sv-cph-ey"><W s="home.cast">New · the star-cast panel</W></span>
                <h2><W s="home.cast">No more look books</W> <em><W s="home.cast">on WhatsApp</W></em></h2>
                <p><W s="home.cast">Every actor logs in to their own panel. They see their productions and the looks made for them, scene by scene, each with its picture. They leave notes pinned on the picture, and the people they choose are told in the app and by email.</W></p>
                <ul>
                  <li><W s="home.cast">A private login for each cast member, with their productions and looks</W></li>
                  <li><W s="home.cast">Looks per production and scene, each with its picture</W></li>
                  <li><W s="home.cast">Notes pinned on the picture, for the designer, the director or whoever they choose</W></li>
                  <li><W s="home.cast">Every production an actor is doing with the studio, in one place on the phone</W></li>
                </ul>
                <CastSteps steps={CAST_STEPS} />
                <Link className="sv-cph-bt sv-a" href="/about/innovations"><W s="home.cast">See all</W> {INNOVATIONS.length} <W s="home.cast">ideas</W></Link>
              </div>
              <div className="sv-cph-ph">
                <div className="sv-cpa">
                  <div className="sv-cpa-ph">
                    <div className="sv-cpa-no" />
                    <div className="sv-cpa-top"><div className="sv-cpa-br"><i>✦</i><div><b>COSTUMEAI STUDIO</b><small>CAST PANEL</small></div></div></div>
                    <div className="sv-cpa-vp">
                      <div className="sv-cpa-s sv-s-login sv-on">
                        <div className="sv-cpa-lo">Costume<b>AI</b></div>
                        <p><W s="home.cast.phone">Cast login. Your looks, scene by scene.</W></p>
                        <Link className="sv-cpa-bt sv-a" href="/sign-in" data-testid="about-cast-sign-in"><W s="home.cast.phone">Log in</W></Link>
                      </div>
                    </div>
                  </div>
                  <div className="sv-cpa-cap"><W s="home.cast.phone">The cast panel’s own sign-in</W></div>
                </div>
              </div>
            </section>

            <CraftWall rows={[[null, null, 'Built', null, null], [null, null, 'by the', null, null], [null, 'makers', null, null, null], [null, null, null, null, null]]} />

            <div className="sv-hm-mvs sv-hm-s" id="hm-moves">
              <div className="sv-hm-eyb sv-dk"><W s="home.moves">The idea, in detail</W></div>
              <h2 className="sv-hm-h2s"><W s="home.moves">Three moves to</W> <em><W s="home.moves">organise a global craft</W></em></h2>
              <Moves />
            </div>

            <div className="sv-hm-ids sv-hm-s" data-testid="about-questions">
              <div className="sv-hm-eyb sv-dk"><W s="home.q">Ideation</W></div>
              <h2 className="sv-hm-h2s"><W s="home.q">Questions we are</W> <em><W s="home.q">working through</W></em></h2>
              <p className="sv-hm-lede"><W s="home.q">Each card is a question we are exploring for the global costume community. Tell us what you think, with your number, and we will reply.</W></p>
              <div className="sv-hm-id">
                {OPEN_QUESTIONS.map((x, i) => {
                  const no = String(i + 1).padStart(2, '0');
                  return (
                    <article key={x.question} className="sv-pf-c" style={{ '--sv-h': (i * 47 + 20) % 360 } as React.CSSProperties} data-testid="about-question" data-question={no}>
                      <div className="sv-pf-top"><span className="sv-pf-im" /><div><small><W s="home.q">Open question</W> {no}</small><span className="sv-pf-ic">{x.icon}</span></div></div>
                      <h3><W s="home.q">{x.question}</W></h3>
                      <p><W s="home.q">{x.body}</W></p>
                      <QuestionReply no={no} question={x.question} signedIn={signedIn} />
                    </article>
                  );
                })}
              </div>
              <div className="sv-hm-end">
                <div><h3><W s="home.end">One global platform for costume designers.</W></h3><p><W s="home.end">Register to be part of it, or talk to us about your film or series.</W></p></div>
                <div className="sv-hm-cta">
                  <Link className="sv-btn sv-gold sv-a" href="/sign-in?tab=signup" data-testid="about-end-register"><W s="home.end">Register</W></Link>
                  <PillLink href="/consult/ask" gold testId="about-end-consult"><W s="home.end">Consult us</W></PillLink>
                  <Link className="sv-btn sv-gh2 sv-a" href="/about/innovations" data-testid="about-end-innovations"><W s="home.end">See the innovations</W></Link>
                </div>
              </div>
            </div>
          </div>
          <HomeBackToStart />
        </div>
      </WordsProvider>
    </AboutFrame>
  );
}
