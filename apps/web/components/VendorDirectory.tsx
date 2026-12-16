/**
 * THE TAILOR NETWORK — the directory a production keeps.
 *
 * PROPOSAL. Table in migration 0072, routes in `apps/api/src/routes/vendors.ts`
 * — both `packages/**` / `apps/api/**`, which are Ritik's.
 *
 * ── THE WORD "VERIFIED" APPEARS NOWHERE ON THIS SCREEN ──
 *
 * The design promised "Verified tailors for the scene" and the prototype's
 * sidebar read `Tailor Network 24`, all 24 invented for the mockup. There is no
 * verification mechanism, no credential, no rating and nobody to do any
 * verifying, so a badge reading VERIFIED beside a row somebody typed would be a
 * fabricated claim about a real business.
 *
 * What this shows instead is a STANDING — none, preferred or do-not-use —
 * rendered only with the name of the person who asserted it and the date they
 * did. An opinion with an author attached is a fact about the production's
 * experience; the same opinion without one is a claim about the business.
 * `none` reads as "nobody has said" and never as "unproven".
 *
 * ── AND NO INVENTED COUNTS ──
 *
 * Every figure here is a count of rows a person created, from the response.
 * Nothing on this page is computed in the browser, because two views computing
 * "the same" number is how the header once said 1 scene while the contact sheet
 * showed 85.
 *
 * ── NO PRICES ──
 *
 * A vendor's quote and the production's rate card answer different questions
 * and must never be summed or compared, so v1 stores no quote and this screen
 * shows no money at all. See the 0072 header.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { W } from './site/Words';

export interface Vendor {
  id: string;
  name: string;
  kind: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  notes: string | null;
  /** none | preferred | do_not_use. Never a credential. */
  standing: string;
  standingNote: string | null;
  /** Who asserted the standing. Null whenever standing is `none`. */
  standingSetBy: string | null;
  standingSetAt: string | null;
  retiredAt: string | null;
  retiredReason: string | null;
  /** Rows somebody created. Never fabricated. */
  assignmentCount: number;
  createdAt: string;
}

type Phase = 'loading' | 'ready' | 'failed';

/**
 * ONE REMEDY AND ONE ACTION PER CODE, the shape `ParseErrorPanel` uses. A
 * generic "something went wrong" tells somebody nothing they can act on.
 */
const REMEDY: Record<string, string> = {
  'there is no verification here':
    'This directory records what your production has found, not a credential. '
    + 'Set a standing instead — it is saved with your name against it.',
  'attribution is not an input':
    'Entries are attributed to you automatically. Remove the field and try again.',
  'name is required': 'Give the workshop a name. It is the only field that is required.',
  'kind must be one of the known kinds':
    'Choose one of the listed kinds, or “other” if none of them fits.',
  'this vendor is making something':
    'Retire them instead. Retiring hides them from the picker and leaves every '
    + 'costume they are on still showing who made it.',
  'that vendor is retired':
    'Un-retire them first if they are working again.',
  'vendor not found': 'That entry is gone. Reload the page.',
};

/** Rendered label for a standing. There is deliberately no positive badge. */
const STANDING_LABEL: Record<string, string> = {
  none: '',
  preferred: 'Preferred by this production',
  do_not_use: 'Do not use',
};

export function VendorDirectory(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState('tailor');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ error: string; detail?: string } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const r = await fetch('/api/vendors');
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string };
        setFailure(body.error ?? `The directory request returned ${r.status}.`);
        setPhase('failed');
        return;
      }
      const body = await r.json() as { vendors: Vendor[] };
      setVendors(body.vendors ?? []);
      setFailure(null);
      setPhase('ready');
    } catch {
      /*
       * A FAILED READ IS NOT AN EMPTY DIRECTORY. Rendering the empty state here
       * would tell somebody they have entered no tailors when they may have
       * entered forty.
       */
      setFailure('The directory could not be reached.');
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setSaveError(null);
    if (name.trim() === '') {
      setSaveError({ error: 'name is required' });
      return;
    }
    setSaving(true);
    try {
      const r = await fetch('/api/vendors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          kind,
          contactName: contactName.trim() === '' ? null : contactName.trim(),
          phone: phone.trim() === '' ? null : phone.trim(),
          city: city.trim() === '' ? null : city.trim(),
        }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: string; detail?: string };
        setSaveError({
          error: body.error ?? `The entry was refused (${r.status}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      setName(''); setContactName(''); setPhone(''); setCity(''); setKind('tailor');
      await load();
    } catch {
      setSaveError({
        error: 'The entry could not be sent.',
        detail: 'Nothing was saved. Check the connection and try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const active = vendors.filter((v) => v.retiredAt === null);
  const retired = vendors.filter((v) => v.retiredAt !== null);

  return (
    <div className="vendir" data-testid="vendor-directory" data-state={phase}>
      {/*
        SAID ONCE, AT THE TOP. This is a list somebody typed, not a marketplace
        and not a vetted register.
      */}
      <p className="vendir__provenance" data-testid="vendor-provenance">
        <W s="tailor-network.directory">
          Every entry here was typed by someone on this production. Nothing is checked,
          rated or vouched for by this system — a standing is one colleague&rsquo;s opinion,
          recorded with their name against it.
        </W>
      </p>

      {phase === 'loading' ? (
        <p className="vendir__note" data-testid="vendor-loading">Reading the directory…</p>
      ) : null}

      {phase === 'failed' ? (
        <div className="vendir__error" data-testid="vendor-failed">
          <b className="vendir__error-head">The directory could not be read</b>
          <p className="vendir__error-why">
            {failure} <b>This is a failed request, not an empty directory.</b> Nothing
            you have entered has been lost.
          </p>
          <button
            type="button" className="button button--sm"
            data-testid="vendor-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      ) : null}

      {phase === 'ready' ? (
        <>
          {/*
            THE EMPTY STATE IS THE COMMON ONE HERE — nobody has entered a tailor
            yet — so it says what to do next rather than simply reporting a
            void. And it is an absence, never a count of zero dressed up as a
            finding.
          */}
          {vendors.length === 0 ? (
            <section className="panel panel--empty" data-testid="vendor-empty">
              <div className="panel__eyebrow">NO TAILORS OR SUPPLIERS YET</div>
              <h2 className="panel__headline">Add the first workshop</h2>
              <p className="panel__detail">
                This is your production&rsquo;s own list of who makes, supplies and alters
                its costumes. Nobody else&rsquo;s list is here and nothing is pre-filled —
                add a workshop below, then say which costumes it is making from the costume
                itself.
              </p>
            </section>
          ) : (
            <p className="vendir__count" data-testid="vendor-count">
              <span className="vendir__num">{active.length}</span>
              {active.length === 1 ? ' workshop' : ' workshops'} on this
              production&rsquo;s list
              {retired.length > 0 ? (
                <>, and <span className="vendir__num">{retired.length}</span> retired</>
              ) : null}
            </p>
          )}

          {vendors.length > 0 ? (
            <div className="vendir__scroll">
              <table className="vendir__table" data-testid="vendor-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Contact</th>
                    <th scope="col">City</th>
                    <th scope="col">Costumes</th>
                    <th scope="col">Standing</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Keyed on the row id — never an index, never a field somebody
                      can edit; a key built from mutable content unmounts the row
                      mid-edit. */}
                  {vendors.map((v) => (
                    <tr
                      key={v.id}
                      data-testid="vendor-row"
                      data-retired={v.retiredAt === null ? 'false' : 'true'}
                      data-standing={v.standing}
                    >
                      <td>
                        {v.name}
                        {v.retiredAt !== null ? (
                          <span className="vendir__retired" data-testid="vendor-retired">
                            retired
                          </span>
                        ) : null}
                      </td>
                      <td className="vendir__cell-mono">{v.kind}</td>
                      <td>
                        {v.contactName ?? '—'}
                        {v.phone !== null ? (
                          <span className="vendir__phone">{v.phone}</span>
                        ) : null}
                      </td>
                      <td>{v.city ?? '—'}</td>
                      {/* A count of rows somebody created. */}
                      <td className="vendir__cell-mono" data-testid="vendor-assignment-count">
                        {v.assignmentCount}
                      </td>
                      <td>
                        {/*
                          A STANDING RENDERS ONLY WITH ITS AUTHOR. Showing the
                          word alone would turn one colleague's opinion into a
                          property of the business — which is the badge this
                          feature exists to not have.
                        */}
                        {v.standing === 'none' || v.standingSetBy === null ? (
                          <span className="vendir__unsaid" data-testid="vendor-no-standing">
                            nobody has said
                          </span>
                        ) : (
                          <span data-testid="vendor-standing">
                            {STANDING_LABEL[v.standing] ?? v.standing}
                            <span className="vendir__attribution">
                              {v.standingSetBy}
                              {v.standingSetAt === null
                                ? null
                                : ` · ${v.standingSetAt.slice(0, 10)}`}
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <form className="vendir__form" onSubmit={(e) => { void submit(e); }}>
            <h2 className="vendir__form-title"><W s="tailor-network.directory">Add a workshop</W></h2>
            <div className="vendir__fields">
              <label className="vendir__field">
                <span>Name</span>
                <input
                  className="vendir__input" data-testid="vendor-name"
                  value={name} onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="vendir__field">
                <span>Kind</span>
                <select
                  className="vendir__input" data-testid="vendor-kind"
                  value={kind} onChange={(e) => setKind(e.target.value)}
                >
                  <option value="tailor">tailor</option>
                  <option value="fabric">fabric</option>
                  <option value="rental">rental</option>
                  <option value="embroidery">embroidery</option>
                  <option value="dyer">dyer</option>
                  <option value="other">other</option>
                </select>
              </label>
              <label className="vendir__field">
                <span>Contact</span>
                <input
                  className="vendir__input" data-testid="vendor-contact"
                  value={contactName} onChange={(e) => setContactName(e.target.value)}
                />
              </label>
              <label className="vendir__field">
                <span>Phone</span>
                <input
                  className="vendir__input" data-testid="vendor-phone"
                  value={phone} onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              <label className="vendir__field">
                <span>City</span>
                <input
                  className="vendir__input" data-testid="vendor-city"
                  value={city} onChange={(e) => setCity(e.target.value)}
                />
              </label>
            </div>

            {saveError !== null ? (
              <div className="vendir__error" data-testid="vendor-save-error">
                <b className="vendir__error-head">{saveError.error}</b>
                {/* Update 5, Prompt 15i: a refused delete says what depends on the workshop, with counts. */}
                {saveError.error === 'this vendor is making something' && saveError.detail !== undefined
                  ? <p className="vendir__error-why" data-testid="vendor-dependents">{saveError.detail}</p> : null}
                <p className="vendir__error-why" data-testid="vendor-save-remedy">
                  {REMEDY[saveError.error] ?? saveError.detail
                    ?? 'The entry was refused and nothing was saved.'}
                </p>
              </div>
            ) : null}

            <button
              type="submit" className="button button--sm"
              data-testid="vendor-save" disabled={saving}
            >
              {saving ? 'Adding…' : <W s="tailor-network.directory">Add workshop</W>}
            </button>
          </form>
        </>
      ) : null}
    </div>
  );
}
