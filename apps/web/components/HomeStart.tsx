/**
 * HOME BEFORE ANY SCRIPT EXISTS — what the app does, the three steps, and the
 * two ways in.
 *
 * It replaces `NoBreakdown`'s bare "no script yet" panel on Home only, and
 * keeps its test id: it does the same job, saying what to do on an empty
 * production, with the two actions that do it.
 *
 * "Try a sample script" links to Scene Studio with `?sample=1`, where the
 * bundled script goes through the same upload as any chosen file (see
 * `SceneStudio.tsx`). This panel only renders on a production with no script,
 * which is also the only time Scene Studio honours the parameter.
 *
 * The first sentence says what the parser does and what a person does. It
 * does not say a model builds the breakdown, because none does.
 */
import { NavIcon } from './NavIcon';

export function HomeStart(): React.ReactElement {
  return (
    <section className="panel home__start" data-testid="breakdown-no-scripts">
      <div className="panel__eyebrow">NO SCRIPT YET</div>
      <h2 className="panel__headline">Start a costume breakdown</h2>
      <p className="home__lede" data-testid="home-lede">
        Costume AI reads a screenplay, finds every scene and every speaking character, and
        helps you plan the costumes, measurements, budget and paperwork from there.
      </p>
      <ol className="home__steps" data-testid="home-steps">
        <li className="home__step">
          <span className="home__step-number" aria-hidden="true">1</span>
          <span><b>Upload a script</b> — Final Draft, Word (.docx), PDF, Fountain or plain text.</span>
        </li>
        <li className="home__step">
          <span className="home__step-number" aria-hidden="true">2</span>
          <span><b>Check the scenes and cast</b> the parser found.</span>
        </li>
        <li className="home__step">
          <span className="home__step-number" aria-hidden="true">3</span>
          <span><b>Plan costumes, sizes and budget</b> for each character.</span>
        </li>
      </ol>
      <div className="home__actions">
        <a className="button home__action" href="/scene" data-testid="home-upload">
          Upload a script
        </a>
        <a className="button button--ghost home__action" href="/scene?sample=1" data-testid="home-sample">
          Try a sample script
          <NavIcon name="arrow" />
        </a>
      </div>
      <p className="home__note">
        The sample is a short original screenplay written for this app. It is added as a normal
        draft, and you can delete it later.
      </p>
    </section>
  );
}
