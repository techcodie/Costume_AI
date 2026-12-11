/**
 * SETTINGS — three read-only facts and one control that works.
 *
 * PROPOSAL. Endpoint in `apps/api/src/routes/settings.ts`.
 *
 * ── THIS PAGE WAS DESIGNED BY ELIMINATION, AND TWO THINGS ARE MISSING ON
 *    PURPOSE ──
 *
 * `Settings` is the only sidebar item with no design section at all; the
 * prototype's link fires `notify('Settings opened')`. So every candidate was
 * checked against the code first, and two did not survive:
 *
 *   A GLOBAL cm/in TOGGLE. `preferred_unit` is a column on a CHARACTER's
 *   measurements, which `routes/characters.ts` calls "a DISPLAY preference" in
 *   terms. There is no org-wide or project-wide unit, so the toggle would write
 *   nowhere. The page says where the preference lives instead.
 *
 *   A PER-SCRIPT SPEND CEILING. No ceiling, cap or limit column exists anywhere
 *   in `schema.ts`. A slider for it would be a promise of configurability that
 *   nothing backs — `apps/web/README.md` rule 6.
 *
 * A settings page full of switches that do not work is a lie about how
 * configurable this product is. A short honest one is not a shortfall.
 *
 * ── WHY RENAMING THE ORGANISATION IS THE ONE CONTROL ──
 *
 * `/v1/orgs/current` falls back to the literal string "Production House", and
 * the costume sheet renders `projectHouse ?? orgName` into its header. So an
 * organisation nobody has named prints those two words at the top of a document
 * a tailor reads. It is reachable from nowhere else.
 *
 * ── DevBanner IS NOT DUPLICATED ──
 *
 * It already announces the dev-login shim on every page, globally. Repeating
 * the claim here would make two places that have to agree about whether the
 * shim is on, and the sidebar rule about two names for one thing applies to
 * warnings too. This page points at it and renders nothing of its own.
 *
 * ── PREFIX `cfg-` ── checked free before use.
 */
'use client';

import { Why } from './Why';
import { useCallback, useEffect, useState } from 'react';

import { aiServiceLines, type AiServiceSettings } from '../lib/ai-services';

interface Settings extends AiServiceSettings {
  org: { id: string; name: string; source: string } | null;
  project: { id: string; title: string; contentType: string | null } | null;
  rateCard: { version: number; currency: string; source: string } | null;
  measurementUnit: { configurable: boolean; scope: string; where: string };
  spendCeiling: { configurable: boolean; exists: boolean };
}

type Phase = 'loading' | 'ready' | 'failed';

export function SettingsPanel(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<{ error: string; detail?: string } | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const response = await fetch('/api/settings');
      if (!response.ok) { setPhase('failed'); return; }
      const body = await response.json() as Settings;
      setSettings(body);
      setName(body.org?.name ?? '');
      setPhase('ready');
    } catch {
      /* A FAILED READ IS NOT A PRODUCTION WITH NO SETTINGS. */
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rename = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch('/api/settings/org', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string; detail?: string };
        setError({
          error: body.error ?? `The change was refused (${String(response.status)}).`,
          ...(body.detail === undefined ? {} : { detail: body.detail }),
        });
        return;
      }
      setSaved(true);
      await load();
    } catch {
      setError({
        error: 'The change could not be sent.',
        detail: 'Nothing was saved. Check the connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'loading') {
    return <p className="cfg__note" data-testid="cfg-loading">Reading this production&rsquo;s settings…</p>;
  }

  if (phase === 'failed' || settings === null) {
    return (
      <div className="phx__error" data-testid="cfg-failed">
        <b className="phx__error-head">The settings could not be read</b>
        <p className="phx__error-why">
          This is a failed request, <b>not a production with nothing configured</b>. Reload
          the page.
        </p>
      </div>
    );
  }

  return (
    <section className="cfg" data-testid="cfg-panel">
      {/*
        * THE PROVIDER, FIRST. Provenance travels with the content everywhere
        * else in this product; on the page that reports configuration it is
        * the configuration that matters most.
        */}
      <div className="cfg__block" data-testid="cfg-llm" data-provider={settings.llm.provider}>
        <div className="cfg__label">Model provider</div>
        <div className="cfg__value cfg__value--mono" data-testid="cfg-llm-provider">
          {settings.llm.provider}
        </div>
        {settings.llm.fake ? (
          <p className="cfg__warn" data-testid="cfg-llm-fake">
            ⚠ FAKE PROVIDER — none of this was written by a model. Mood, costume briefs
            and alias suggestions are placeholder text. The breakdown itself is
            unaffected: scene boundaries, scene numbers and speaking characters are
            parsed deterministically and never come from a model.
          </p>
        ) : null}
        <p className="cfg__why" data-testid="cfg-llm-readonly">
          <b>Read-only here.</b> Set by the <span className="cfg__mono">LLM_PROVIDER</span>{' '}
          environment variable on the server, which defaults to{' '}
          <span className="cfg__mono">fake</span> outside production so a forgotten setting
          cannot bill anybody. Ships as{' '}
          <span className="cfg__mono">{settings.llm.shipsAs}</span>.
        </p>
      </div>

      {/* The services and models the AI work runs on, by name, as the server resolves them. */}
      {aiServiceLines(settings).map((line) => (
        <div className="cfg__block" key={line.key} data-testid={`cfg-ai-${line.key}`}>
          <div className="cfg__label">{line.label}</div>
          <div className="cfg__value cfg__value--mono">{line.value}</div>
          {line.note === null ? null : <p className="cfg__why">{line.note}</p>}
        </div>
      ))}

      <div className="cfg__block" data-testid="cfg-rate-card">
        <div className="cfg__label">Rate card</div>
        {settings.rateCard === null ? (
          <>
            <div className="cfg__value" data-testid="cfg-rate-card-none">No rates entered</div>
            <p className="cfg__why">
              Nothing can be costed until a rate card exists. A production with no rates
              shows an absence rather than zeros, because zeros would be entirely
              plausible figures from numbers nobody supplied.
            </p>
          </>
        ) : (
          <>
            <div className="cfg__value cfg__value--mono" data-testid="cfg-rate-card-version">
              v{settings.rateCard.version} · {settings.rateCard.currency}
            </div>
            {settings.rateCard.source === 'seed' ? (
              <p className="cfg__warn" data-testid="cfg-rate-card-example">
                EXAMPLE RATES — not this production&rsquo;s. These came with the development
                seed and are not a quote. Replace them before costing anything.
              </p>
            ) : (
              <p className="cfg__why" data-testid="cfg-rate-card-user">
                Entered for this production.
              </p>
            )}
            <p className="cfg__why">
              <b>Read-only here.</b> Rates are edited where they are used, on Budgeting.
            </p>
          </>
        )}
      </div>

      <div className="cfg__block" data-testid="cfg-production">
        <div className="cfg__label">Production</div>
        <div className="cfg__value" data-testid="cfg-production-title">
          {settings.project?.title ?? '—'}
        </div>
        <p className="cfg__why">
          <b>Read-only here.</b> The title and what this production is are edited on
          Productions, where the rest of its identity lives.
        </p>
      </div>

      {/* NOT A SETTING, AND IT SAYS SO RATHER THAN SHOWING A DEAD TOGGLE. */}
      <div className="cfg__block" data-testid="cfg-unit">
        <div className="cfg__label">Measurement unit</div>
        <div className="cfg__value" data-testid="cfg-unit-scope">
          Per character — not a global setting
        </div>
        <p className="cfg__why" data-testid="cfg-unit-where">{settings.measurementUnit.where}</p>
      </div>

      <div className="cfg__block" data-testid="cfg-ceiling">
        <div className="cfg__label">Spend ceiling</div>
        <div className="cfg__value" data-testid="cfg-ceiling-none">Not a feature of this product</div>
        <p className="cfg__why">There is no spend limit to configure.</p>
        <Why>
          Nothing here caps what a script can cost to analyse, so this page does not offer a
          control that would record nothing.
        </Why>
      </div>

      <div className="cfg__block" data-testid="cfg-dev-login">
        <div className="cfg__label">Sign-in</div>
        <p className="cfg__why" data-testid="cfg-dev-login-why">
          The banner at the top of every page says whether the development sign-in is on.
        </p>
        <Why>
          It is not repeated here — two places saying whether sign-in is real is two places that
          can disagree.
        </Why>
      </div>

      {/* ── THE ONE THING ON THIS PAGE THAT CHANGES ANYTHING ── */}
      <form className="cfg__block cfg__block--action" onSubmit={(e) => { void rename(e); }}>
        <label className="cfg__label" htmlFor="cfg-org-name">Organisation name</label>
        <p className="cfg__why">
          This prints at the top of every costume sheet and every measurement sheet.
        </p>
        <Why>
          An organisation nobody has named prints the words &ldquo;Production House&rdquo; onto
          those documents.
        </Why>
        <div className="cfg__row">
          <input
            id="cfg-org-name" className="phx__input" data-testid="cfg-org-name"
            value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }}
            maxLength={200}
          />
          <button
            type="submit" className="button button--sm"
            data-testid="cfg-org-save" disabled={busy}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
        {saved ? (
          <p className="cfg__saved" data-testid="cfg-org-saved">
            Saved. Sheets printed from now on carry this name.
          </p>
        ) : null}
        {error !== null ? (
          <div className="phx__error" data-testid="cfg-error">
            <b className="phx__error-head">{error.error}</b>
            <p className="phx__error-why" data-testid="cfg-remedy">
              {error.detail ?? 'The change was refused and nothing was saved.'}
            </p>
          </div>
        ) : null}
      </form>
    </section>
  );
}
