/**
 * THE DEMO ORG ANNOUNCES ITSELF, PERMANENTLY AND ON EVERY PAGE.
 *
 * The sibling of `DevBanner`, for the same reason it exists: a stub that looks
 * like the real thing is what quietly becomes the real thing, and nobody demos
 * a screen with a striped bar across the top and calls the product finished.
 *
 * ── WHAT IT READS, AND WHY THAT IS THE ONLY HONEST SOURCE ──
 *
 * `orgs.source = 'demo'` (migration 0077), fetched from the server through
 * `/api/demo-org`. Not a cookie, not an env var, not the org's NAME looking
 * fake — a column, set by `scripts/seed-demo.mts` in the same transaction as
 * its first row, so there is no state in which demo rows exist on an org this
 * banner would not label.
 *
 * It is PER-ORG on purpose. The seed fills forty-odd tables, and a per-row
 * marker across all of them is forty-odd places the convention can be
 * forgotten — and the first one forgotten renders unlabelled, which is worse
 * than no marker at all because a reader who has learned that marked rows are
 * demo reads an unmarked one as real. "This entire production is sample data"
 * is both true and the simplest sentence a screen can say.
 *
 * ── WHAT IT MUST NOT SAY ──
 *
 * `tests/no-model-claims.spec.ts` reads every route and refuses any sentence
 * in which a model builds the breakdown. This text names no model and claims
 * nothing was generated; it says the rows were SEEDED, which is what happened.
 *
 * Renders null unless the server says so, so a production org and the e2e
 * suite's own orgs — every one of them `source = 'user'` — never see it.
 */
'use client';

import { useEffect, useState } from 'react';

interface DemoOrg {
  demo: boolean;
  name: string | null;
}

function useDemoOrg(): DemoOrg | null {
  const [state, setState] = useState<DemoOrg | null>(null);
  useEffect(() => {
    fetch('/api/demo-org')
      .then(async (r) => {
        if (!r.ok) { setState({ demo: false, name: null }); return; }
        const body = await r.json() as { demo?: boolean; name?: string | null };
        setState({ demo: body.demo === true, name: body.name ?? null });
      })
      .catch(() => setState({ demo: false, name: null }));
  }, []);
  return state;
}

export function DemoBanner({ compact = false }: { compact?: boolean }): React.ReactElement | null {
  const org = useDemoOrg();
  if (org === null || !org.demo) return null;
  /* In the top bar: sir's own page heads say "sample data" in a word, not in a strip over the page. */
  if (compact) {
    return (
      <span className="demo-notice" role="note" data-testid="demo-banner"
        title={`Every figure on every screen is demo data entered by a script, not a real production’s.${org.name === null ? '' : ` Org ${org.name}, source = demo.`}`}>
        Sample data
      </span>
    );
  }
  return (
    <div className="demo-banner" role="note" data-testid="demo-banner">
      <b>SAMPLE DATA</b>
      <span>Every figure on every screen is demo data entered by a script, not a real production&rsquo;s.</span>
      {org.name === null ? null : (
        <span className="demo-banner__org" data-testid="demo-banner-org">
          org <code>{org.name}</code> · <code>source = demo</code>
        </span>
      )}
      <details className="demo-banner__why">
        <summary>Why?</summary>
        This entire production was seeded for testing: every measurement, costume, vendor,
        invoice, moodboard and specification. The one parsed screenplay is a corpus fixture.
      </details>
    </div>
  );
}
