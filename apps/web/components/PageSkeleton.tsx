/**
 * A PAGE BEING READ (Update 5, Prompt 15j): the shape of a hub page — its
 * heading, its body and its Connected rail — with nothing in it that is not
 * known yet. No counts, no names. Prompt 17 gives it the new look.
 */
export function PageSkeleton({ what, rail = true }: { what: string; rail?: boolean }): React.ReactElement {
  return (
    <div className="shell">
      {/* A div, not a <main>: see app/loading.tsx — the page streams in beside it. */}
      <div className="main" aria-busy="true" data-testid="page-loading" data-what={what}>
        <div className="conn">
          <section className="conn__main panel panel--loading" role="status">
            <p className="panel__primary">Reading {what}…</p>
          </section>
          {rail ? <aside className="conn__rail" aria-hidden="true"><p className="conn__loading">Reading what is connected…</p></aside> : null}
        </div>
      </div>
    </div>
  );
}
