/**
 * The frame of the signed-out account pages (/sign-in, /sign-up, /verify,
 * /forgot, /reset, /invite) — Update 5, Prompt 18.1: the navy brand panel on
 * the left (video or the canvas reel, under a scrim, with the words over it),
 * and on the right a glass panel over the same picture, blurred.
 *
 * `title` is the page's h1. The sign-in and sign-up pages leave it out: their
 * form names itself — "Sign in to CostumeAI" over the roles, then the chosen
 * role's name over its form.
 */
import { heroVideo } from '../lib/sign-in';
import { BrandPanel, GateBackdrop } from './BrandPanel';

export function AccountPage({ title, children }: { title?: string; children: React.ReactNode }): React.ReactElement {
  const hero = heroVideo();
  return (
    <main id="main" className="gate" data-testid="account-page">
      <BrandPanel hero={hero} />
      <section className="gate__right">
        <GateBackdrop poster={hero.poster} />
        <div className="gate__glass">
          {title === undefined ? null : <h1 className="gate__title">{title}</h1>}
          {children}
        </div>
      </section>
    </main>
  );
}
