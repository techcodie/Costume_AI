/**
 * A PAGE BEING READ (Update 5, Prompt 15j): the shape of a hub page — its
 * heading, its body and its Connected rail — with nothing in it that is not
 * known yet. No counts, no names. Prompt 17 gives it the new look.
 *
 * A CLAPPERBOARD (the look, more cinematic and calmer — 23 November 2026): the
 * body waits under a slate whose striped arm claps while the page is read,
 * and three quiet bars stand where the page's lines will be. All of it is
 * drawn by CSS (app/look.css, `clap`), moves by `transform` alone, and stands
 * still under reduced motion. The words "Reading …" stay the status a screen
 * reader hears; the drawing is hidden from it.
 */
export function PageSkeleton({ what, rail = true }: { what: string; rail?: boolean }): React.ReactElement {
  return (
    <div className="shell">
      {/* A div, not a <main>: see app/loading.tsx — the page streams in beside it. */}
      <div className="main" aria-busy="true" data-testid="page-loading" data-what={what}>
        <div className="conn">
          <section className="conn__main panel panel--loading clap" role="status">
            <span className="clap__board" aria-hidden="true">
              <span className="clap__arm" />
              <span className="clap__slate">
                <span className="clap__line" />
                <span className="clap__line" />
              </span>
            </span>
            <p className="panel__primary">Reading {what}…</p>
            <span className="clap__bars" aria-hidden="true">
              <span className="clap__bar" />
              <span className="clap__bar" />
              <span className="clap__bar" />
            </span>
          </section>
          {rail ? <aside className="conn__rail" aria-hidden="true"><p className="conn__loading">Reading what is connected…</p></aside> : null}
        </div>
      </div>
    </div>
  );
}
