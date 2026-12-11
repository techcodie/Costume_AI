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
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { AboutFrame, readAboutCare } from '../../components/about/AboutFrame';
import { CastSteps } from '../../components/about/AboutMotion';
import { CraftWall, DotsModel, GapStrip, HomeRail, HookGlobe, IndustriesGlobe, Moves, QuestionReply } from '../../components/about/HomeParts';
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
];

export default async function AboutHome(): Promise<React.ReactElement> {
  const { signedIn } = await readAboutCare();
  return (
    <AboutFrame current="home" title="About us">
      <div className="sv-hm" data-testid="about-home">
        <HomeRail />
        <div className="sv-hm-p">
          <div className="sv-hm-hook sv-hm-s" id="ab-home"><HookGlobe countries={HEADLINE_COUNTRIES} /></div>
          <div className="sv-hm-grow sv-hm-s">
            <div className="sv-hm-gw">
              <div className="sv-hm-gwl">
                <div className="sv-hm-eyb sv-dk">Why we are building this</div>
                <h2 className="sv-hm-gh">Costume design,<br /><span>organised</span>,<br /><span>supported</span><br />and <span>growing</span>.</h2>
                <p className="sv-hm-gp">Costume designers work across every film industry in the world, yet the craft has no organised home: no shared standards, no common place to be found, and little support for people who work alone. CostumeAI Studio is being built to change that, with affordable access for students and independent designers.</p>
                <Link className="sv-btn sv-dk sv-a" href="/sign-in?tab=signup">Join the platform</Link>
              </div>
              <DotsModel />
            </div>
            {/* His 7 December file shows the "16 ideas" banner here as well as on Innovations. */}
            <div className="sv-hm-ibn"><IdeasBanner /></div>
            <GapStrip />
          </div>
          <div className="sv-hm-gs sv-hm-s" id="hm-globe" data-testid="about-industries">
            <div className="sv-hm-gh">
              <div className="sv-hm-eyb sv-dk">Every film industry</div>
              <h2 className="sv-hm-h2s">Home to the world’s <em>costume designers</em></h2>
              <p>From Bollywood to Hollywood, Nollywood to K-cinema. One platform, one community, every craft.</p>
            </div>
            <IndustriesGlobe />
          </div>
        </div>

        <div className="sv-hm-p" id="hm-ideation">
          <section className="sv-cph" id="hm-cast">
            <div className="sv-cph-tx">
              <span className="sv-cph-ey">New · the star-cast panel</span>
              <h2>No more look books <em>on WhatsApp</em></h2>
              <p>Every actor logs in to their own panel. They see their productions and the looks made for them, scene by scene, each with its picture. They leave notes pinned on the picture, and the people they choose are told in the app and by email.</p>
              <ul>
                <li>A private login for each cast member, with their productions and looks</li>
                <li>Looks per production and scene, each with its picture</li>
                <li>Notes pinned on the picture, for the designer, the director or whoever they choose</li>
                <li>Every production an actor is doing with the studio, in one place on the phone</li>
              </ul>
              <CastSteps steps={CAST_STEPS} />
              <Link className="sv-cph-bt sv-a" href="/about/innovations">See all {INNOVATIONS.length} ideas</Link>
            </div>
            <div className="sv-cph-ph">
              <div className="sv-cpa">
                <div className="sv-cpa-ph">
                  <div className="sv-cpa-no" />
                  <div className="sv-cpa-top"><div className="sv-cpa-br"><i>✦</i><div><b>COSTUMEAI STUDIO</b><small>CAST PANEL</small></div></div></div>
                  <div className="sv-cpa-vp">
                    <div className="sv-cpa-s sv-s-login sv-on">
                      <div className="sv-cpa-lo">Costume<b>AI</b></div>
                      <p>Cast login. Your looks, scene by scene.</p>
                      <Link className="sv-cpa-bt sv-a" href="/sign-in" data-testid="about-cast-sign-in">Log in</Link>
                    </div>
                  </div>
                </div>
                <div className="sv-cpa-cap">The cast panel’s own sign-in</div>
              </div>
            </div>
          </section>

          <CraftWall rows={[[null, null, 'Built', null, null], [null, null, 'by the', null, null], [null, 'makers', null, null, null], [null, null, null, null, null]]} />

          <div className="sv-hm-mvs sv-hm-s" id="hm-moves">
            <div className="sv-hm-eyb sv-dk">The idea, in detail</div>
            <h2 className="sv-hm-h2s">Three moves to <em>organise a global craft</em></h2>
            <Moves />
          </div>

          <div className="sv-hm-ids sv-hm-s" data-testid="about-questions">
            <div className="sv-hm-eyb sv-dk">Ideation</div>
            <h2 className="sv-hm-h2s">Questions we are <em>working through</em></h2>
            <p className="sv-hm-lede">Each card is a question we are exploring for the global costume community. Tell us what you think, with your number, and we will reply.</p>
            <div className="sv-hm-id">
              {OPEN_QUESTIONS.map((x, i) => {
                const no = String(i + 1).padStart(2, '0');
                return (
                  <article key={x.question} className="sv-pf-c" style={{ '--sv-h': (i * 47 + 20) % 360 } as React.CSSProperties} data-testid="about-question" data-question={no}>
                    <div className="sv-pf-top"><span className="sv-pf-im" /><div><small>Open question {no}</small><span className="sv-pf-ic">{x.icon}</span></div></div>
                    <h3>{x.question}</h3>
                    <p>{x.body}</p>
                    <QuestionReply no={no} question={x.question} signedIn={signedIn} />
                  </article>
                );
              })}
            </div>
            <div className="sv-hm-end">
              <div><h3>One global platform for costume designers.</h3><p>Register to be part of it, or talk to us about your film or series.</p></div>
              <div className="sv-hm-cta">
                <Link className="sv-btn sv-gold sv-a" href="/sign-in?tab=signup" data-testid="about-end-register">Register</Link>
                <PillLink href="/consult/ask" gold testId="about-end-consult">Consult us</PillLink>
                <Link className="sv-btn sv-gh2 sv-a" href="/about/innovations" data-testid="about-end-innovations">See the innovations</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AboutFrame>
  );
}
