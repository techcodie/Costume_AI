/**
 * "WHY?" — the rest of an explanation, one click away (Update 2, Prompt 2b, C.4).
 *
 * A panel shows one sentence of explanation. Anything longer goes in here,
 * closed by default, in the same place — never deleted, because most of these
 * paragraphs are the careful denials and provenance this product is built on.
 *
 * Not for warnings, errors, refusals or the provenance line on model-written
 * text: those are never folded.
 */
export function Why({ children, label = 'Why?', testid }: {
  children: React.ReactNode;
  label?: string;
  testid?: string;
}): React.ReactElement {
  return (
    <details className="why" data-testid={testid}>
      <summary className="why__summary">{label}</summary>
      <div className="why__body">{children}</div>
    </details>
  );
}
