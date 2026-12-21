/**
 * THE PRINTED SURFACES SAY IT TOO.
 *
 * `DemoBanner` covers every page that mounts `PageShell`. The four print and
 * sheet routes deliberately mount no chrome — a printed document has no nav —
 * and so they were the four places a demo org said nothing. They are also the
 * most quotable artefacts the product makes: a costume sheet or a master
 * breakdown is exactly what gets handed to an AD, and one from a seeded org
 * with no marker is the single most expensive version of the failure this
 * marker exists to prevent.
 *
 * SERVER-RENDERED, from `orgs.source` (0077) fetched through
 * `/v1/orgs/current` in the page's own request — so it is in the printed
 * bytes, not added by a script that a print-to-PDF may or may not have run.
 * Renders null for every org whose source is not 'demo'.
 *
 * One component rather than four copies of the sentence, so the four surfaces
 * cannot drift into saying four slightly different things about the same fact.
 * The text names no model and claims nothing was generated: the rows were
 * SEEDED, which is what happened.
 */
/** The note's words, shared with the approval PDF (lib/approval-pdf.ts), which prints the same sentence. */
export const SAMPLE_NOTE = {
  strong: 'SAMPLE DATA',
  rest: ' — this production was seeded for testing. Every figure on this sheet is demo data entered by a script, not a real production\u2019s.',
} as const;

export function SamplePrintNote({ demo }: { demo: boolean }): React.ReactElement | null {
  if (!demo) return null;
  return (
    <p className="print-sheet__sample" role="note" data-testid="print-sample-data">
      <b>{SAMPLE_NOTE.strong}</b>{SAMPLE_NOTE.rest}
    </p>
  );
}

/** The shape every print page asks `/v1/orgs/current` for. */
export interface CurrentOrg { id: string; name: string; source?: string }

/** True only when the server says the org is a demo org. A failed fetch is not a demo. */
export function isDemoOrg(result: { ok: boolean; body: CurrentOrg | null }): boolean {
  return result.ok && result.body !== null && result.body.source === 'demo';
}
