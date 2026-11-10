/**
 * LOADING, FOR EVERY ROUTE — a skeleton of the page shell while the server
 * reads what the page needs.
 *
 * Every route here is server-rendered and `force-dynamic`, so between a click
 * and the page there is a real wait on the API. Without this the old page sat
 * unchanged and a click looked ignored. Grey blocks, no numbers and no words
 * that could be read as content: a skeleton must not look like data.
 * `role="status"` with a plain sentence, so a screen reader hears the wait.
 */
export default function Loading(): React.ReactElement {
  return (
    <div className="shell">
      <div className="nav" aria-hidden="true" />
      <main className="main" role="status" aria-live="polite" data-testid="page-loading">
        <span className="visually-hidden">Loading this page…</span>
        <div className="skeleton__line skeleton__line--short" aria-hidden="true" />
        <div className="skeleton__title" aria-hidden="true" />
        <div className="skeleton__line" aria-hidden="true" />
        <div className="skeleton__block" aria-hidden="true" />
        <div className="skeleton__block skeleton__block--low" aria-hidden="true" />
      </main>
    </div>
  );
}
