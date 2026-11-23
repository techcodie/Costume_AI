/**
 * WHILE A PAGE IS READ, A SKELETON — never a blank screen (Update 5, Prompt 15j).
 *
 * Next shows the nearest `loading.tsx` while a route segment's server parts
 * are read, and this one sits at the root, so every segment below it has one
 * until it brings its own. It names nothing it does not know: no counts, no
 * titles, only that the page is being read. Prompt 17 gives it the new look.
 */
export default function Loading(): React.ReactElement {
  return (
    <div className="shell">
      {/* A div, not a <main>: the page streams in beside this for a moment before it
          replaces it, and two main landmarks sharing one id are two answers to
          "where is the content" (the skip link, a screen reader, a test). */}
      <div className="main" aria-busy="true" data-testid="page-loading">
        <section className="panel panel--loading" role="status">
          <p className="panel__primary">Reading this page…</p>
        </section>
      </div>
    </div>
  );
}
