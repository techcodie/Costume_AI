/**
 * THE BUDGET PLAN — the prototype's Budget Calculator, on this production's
 * real costumes.
 *
 * Laid out as the prototype lays it out: a heading card, the allocation strip,
 * then the costumes grouped by character beside a sidebar that keeps the
 * totals, the split by category, the buffers and the lock in view. Lines are
 * added from a button per category, as the prototype's "+ Raw material".
 *
 * ── WHAT EACH FIGURE IS ──
 *
 * Planned lines and the rate card's tier figures are both ESTIMATES, and the
 * projection adds them — costume by costume, saying which is which. What was
 * actually invoiced is shown beside the plan as PAID and is never added to it.
 * Every total on this page is a field of the API's response: the page formats
 * and draws, it does not add anything up.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ──
 *
 * A scene-by-scene budget (a costume is made once and worn across scenes, so a
 * per-scene sum counts it in every scene), payment modes and a Google Maps tag
 * (nothing records them), and an approval workflow (nobody approves anything
 * in this product yet). The lock is the honest part of "send for approval":
 * it records who froze the plan and when.
 */
'use client';

import { Why } from './Why';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  CATEGORY_HINT, CATEGORY_LABEL, DEFAULT_UNIT, UNIT_LABEL,
  bpsFromPercent, money, parseMajor, percentOf, toMajorInput,
  type Category, type PlanCostume, type PlanLine, type PlanView,
} from '../lib/budget-plan';
import { downloadCsv, formatDay, initials, plural, toCsv } from '../lib/sizes';

interface Notice { kind: 'ok' | 'error'; text: string }
interface Sent { ok: boolean; status: number; body: Record<string, unknown> }

const CATEGORIES: Category[] = ['material', 'tailoring', 'sourcing', 'overhead'];
const UNITS = ['m', 'pc', 'set', 'pair', 'lot', 'day', 'hr'];
const CURRENCIES = ['INR', 'USD', 'GBP', 'EUR', 'AED'];

async function send(url: string, method: string, payload?: unknown): Promise<Sent> {
  try {
    const r = await fetch(url, {
      method,
      headers: payload === undefined ? {} : { 'content-type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const text = await r.text();
    let body: Record<string, unknown> = {};
    try { body = text === '' ? {} : JSON.parse(text) as Record<string, unknown>; } catch { body = {}; }
    return { ok: r.ok, status: r.status, body };
  } catch {
    return { ok: false, status: 0, body: { error: 'The server could not be reached' } };
  }
}

function explain(sent: Sent): string {
  const error = typeof sent.body['error'] === 'string' ? sent.body['error'] : `Request failed (${sent.status})`;
  const detail = sent.body['detail'];
  if (typeof detail === 'string') return `${error}. ${detail}`;
  if (Array.isArray(detail)) return `${error}: ${detail.join('; ')}.`;
  return `${error}.`;
}

/** A plan in a response: the plan routes return it whole, the line routes as `plan`. */
function planIn(body: Record<string, unknown>): PlanView | null {
  const candidate = (body['plan'] !== null && typeof body['plan'] === 'object' && 'totals' in (body['plan'] as object))
    ? body['plan'] : body;
  return candidate !== null && typeof candidate === 'object' && 'totals' in (candidate as object)
    ? candidate as PlanView : null;
}

export function BudgetPlan({ initial, scriptId, vendors }: {
  initial: PlanView;
  scriptId: string;
  /** Tailor Network names, offered as suppliers. Suggestions only. */
  vendors: string[];
}): React.ReactElement {
  const [view, setView] = useState<PlanView>(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'planned' | 'unplanned'>('all');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const base = `/api/scripts/${scriptId}`;
  const currency = view.plan?.currency ?? view.totals.currency ?? 'INR';
  const isLocked = view.plan?.lockedAt !== null && view.plan?.lockedAt !== undefined;

  /** Every write: send, replace the plan with the server's, say what happened. */
  const run = async (url: string, method: string, payload: unknown, success: string): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const sent = await send(url, method, payload);
    setBusy(false);
    if (!sent.ok) { setNotice({ kind: 'error', text: explain(sent) }); return false; }
    const next = planIn(sent.body);
    if (next !== null) setView(next);
    setNotice({ kind: 'ok', text: success });
    return true;
  };

  const reload = async (): Promise<void> => {
    const sent = await send(`${base}/budget-plan`, 'GET');
    const next = sent.ok ? planIn(sent.body) : null;
    if (next !== null) setView(next);
  };

  const toggle = (key: string): void => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  /*
   * THE ALLOCATED BUDGET LIVES ON THE RATE CARD, which is versioned. Saving it
   * here writes the next version with every rate unchanged — the same act the
   * rates form performs. Not offered on example rates: saving would quietly
   * promote the example rates to this production's own.
   */
  const saveAllocated = async (minor: number | null): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const current = await send('/api/rate-card', 'GET');
    const card = current.body['rateCard'] as {
      currency: string; costume: { principal: number; supporting: number; incidental: number };
      principalCount: number; bufferBps: number; shootEighthsPerDay: number | null;
    } | null | undefined;
    if (!current.ok || card === null || card === undefined) {
      setBusy(false);
      setNotice({ kind: 'error', text: 'The rate card could not be read, so the budget was not saved.' });
      return false;
    }
    const put = await send('/api/rate-card', 'PUT', {
      currency: card.currency,
      costumePrincipal: card.costume.principal,
      costumeSupporting: card.costume.supporting,
      costumeIncidental: card.costume.incidental,
      principalCount: card.principalCount,
      bufferBps: card.bufferBps,
      pagesPerDay: card.shootEighthsPerDay === null ? null : card.shootEighthsPerDay / 8,
      totalBudget: minor,
    });
    setBusy(false);
    if (!put.ok) { setNotice({ kind: 'error', text: explain(put) }); return false; }
    await reload();
    setNotice({ kind: 'ok', text: minor === null ? 'Allocated budget cleared.' : 'Allocated budget saved.' });
    return true;
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view.costumes.filter((c) => {
      if (filter === 'planned' && c.lines.length === 0) return false;
      if (filter === 'unplanned' && c.lines.length > 0) return false;
      return q === '' || c.character.toLowerCase().includes(q)
        || c.lines.some((l) => l.description.toLowerCase().includes(q));
    });
  }, [view.costumes, query, filter]);

  // Grouped by character, in the order the API sent them (script order).
  const groups = useMemo(() => {
    const out: { character: string; costumes: PlanCostume[] }[] = [];
    for (const c of shown) {
      const last = out[out.length - 1];
      if (last !== undefined && last.character === c.character) last.costumes.push(c);
      else {
        const existing = out.find((g) => g.character === c.character);
        if (existing !== undefined) existing.costumes.push(c);
        else out.push({ character: c.character, costumes: [c] });
      }
    }
    return out;
  }, [shown]);

  const exportCsv = (): void => {
    const rows: string[][] = [[
      'Character', 'Costume starts in', 'Category', 'Item', 'Supplier', 'Quantity', 'Unit',
      `Rate (${currency})`, `Total (${currency})`,
    ]];
    for (const c of view.costumes) {
      for (const l of c.lines) {
        rows.push([
          c.character, c.startsIn ?? '', CATEGORY_LABEL[l.category], l.description, l.supplier ?? '',
          String(l.quantity), l.unit, toMajorInput(l.unitRateMinor), toMajorInput(l.totalMinor),
        ]);
      }
    }
    const t = view.totals;
    const sum = (label: string, minor: number | null): string[] =>
      [label, '', '', '', '', '', '', '', minor === null ? '' : toMajorInput(minor)];
    rows.push([], sum('Planned subtotal', t.subtotal), sum('Wastage', t.wastage),
      sum('Contingency', t.contingency), sum('Tax', t.tax), sum('Planned total', t.total),
      sum('Rate card, unplanned costumes', t.unplannedEstimateMinor), sum('Projected total', t.projectedMinor),
      sum('Allocated budget', t.allocatedMinor), sum('Remaining', t.remainingMinor));
    downloadCsv('costume budget plan.csv', toCsv(rows));
  };

  if (view.plan === null) {
    return (
      <SetupCard
        rateCardCurrency={view.rateCard?.currency ?? null}
        costumes={view.totals.costumesTotal}
        busy={busy}
        notice={notice}
        onStart={(chosen, bps) => run(`${base}/budget-plan`, 'PUT', { currency: chosen, ...bps },
          'The plan is set up. Open a costume to add its first line.')}
      />
    );
  }

  const plan = view.plan;
  const t = view.totals;

  return (
    <div className="budget-plan" data-testid="budget-plan" data-locked={isLocked ? 'true' : 'false'}>
      <Hero view={view} currency={currency} locked={isLocked} />

      <Summary view={view} currency={currency} busy={busy} onSaveAllocated={saveAllocated} />

      <div className="budget-status" role="status" aria-live="polite" data-testid="budget-notice"
        data-kind={notice?.kind ?? 'none'}>
        {notice === null ? null : (
          <p className={`budget-status__text${notice.kind === 'error' ? ' is-error' : ''}`}>
            {notice.text}
            <button type="button" className="budget-status__dismiss" onClick={() => setNotice(null)}>Dismiss</button>
          </p>
        )}
      </div>

      {isLocked ? (
        <p className="budget-plan__locked" data-testid="budget-locked-banner">
          Locked by {plan.lockedBy ?? 'someone'} on {formatDay(plan.lockedAt ?? '')}. Unlock to change the plan.
        </p>
      ) : null}

      <div className="budget-layout">
        <div className="budget-layout__main">
          <section className="budget-section" aria-labelledby="costumes-heading">
            <div className="budget-section__head">
              <h2 className="budget-section__title" id="costumes-heading">Costumes, by character</h2>
              <p className="budget-section__meta" data-testid="budget-coverage">
                {t.costumesPlanned} of {t.costumesTotal} planned line by line
                {t.costumesUnplanned > 0 && t.unplannedEstimateMinor !== null
                  ? <> · the other {t.costumesUnplanned} use the rate card ({money(t.unplannedEstimateMinor, currency)})</>
                  : null}
              </p>
            </div>

            <div className="budget-toolbar" role="toolbar" aria-label="Find a costume">
              <label className="budget-toolbar__search">
                <span className="visually-hidden">Search a character or an item</span>
                <input type="search" className="budget-input" value={query} placeholder="Search a character or an item"
                  onChange={(e) => setQuery(e.target.value)} data-testid="budget-search" />
              </label>
              <label className="budget-toolbar__field">
                <span className="budget-toolbar__label">Show</span>
                <select className="budget-input" value={filter}
                  onChange={(e) => setFilter(e.target.value as typeof filter)} data-testid="budget-filter">
                  <option value="all">Every costume</option>
                  <option value="unplanned">Not planned yet</option>
                  <option value="planned">Planned</option>
                </select>
              </label>
            </div>

            <datalist id="budget-vendors">
              {vendors.map((v) => <option key={v} value={v} />)}
            </datalist>

            {groups.length === 0 ? (
              <div className="budget-empty" data-testid="budget-no-match">
                {view.costumes.length === 0
                  ? <p>This draft has no costumes yet. Costumes appear once the script has a breakdown.</p>
                  : <p>No costume matches. <button type="button" className="link-button" onClick={() => { setQuery(''); setFilter('all'); }}>Show every costume</button></p>}
              </div>
            ) : (
              <div className="budget-groups">
                {groups.map((g) => {
                  const all = view.costumes.filter((c) => c.character === g.character);
                  // The group's chip names the tier; a row repeats it only when they differ.
                  const mixedTiers = new Set(all.map((c) => c.tier)).size > 1;
                  return (
                    <CharacterGroup key={g.character} character={g.character} shown={g.costumes} all={all}>
                      {g.costumes.map((c) => (
                        <CostumeRow
                          key={c.changeKey}
                          costume={c}
                          showTier={mixedTiers}
                          currency={currency}
                          open={open.has(c.changeKey)}
                          onToggle={() => toggle(c.changeKey)}
                          locked={isLocked}
                          busy={busy}
                          others={view.costumes.filter((o) => o.changeKey !== c.changeKey && o.lines.length > 0)}
                          onAdd={(payload) => run(`${base}/budget-lines`, 'POST', { changeKey: c.changeKey, ...payload },
                            `Line added to ${c.character}.`)}
                          onEdit={(lineId, payload) => run(`${base}/budget-lines/${lineId}`, 'PATCH', payload, 'Line saved.')}
                          onDelete={(lineId) => run(`${base}/budget-lines/${lineId}`, 'DELETE', undefined, 'Line deleted.')}
                          onCopy={(from) => run(`${base}/budget-lines/copy`, 'POST',
                            { fromChangeKey: from, toChangeKey: c.changeKey }, `Lines copied to ${c.character}.`)}
                        />
                      ))}
                    </CharacterGroup>
                  );
                })}
              </div>
            )}
          </section>

          {view.orphanLines.length > 0 ? (
            <Orphans
              lines={view.orphanLines}
              costumes={view.costumes}
              currency={currency}
              locked={isLocked}
              busy={busy}
              onMove={(lineId, changeKey) => run(`${base}/budget-lines/${lineId}`, 'PATCH', { changeKey }, 'Line moved.')}
              onDelete={(lineId) => run(`${base}/budget-lines/${lineId}`, 'DELETE', undefined, 'Line deleted.')}
            />
          ) : null}
        </div>

        <aside className="budget-layout__side" aria-label="Totals, buffers and the lock">
          <TotalCard view={view} currency={currency} />
          <Split view={view} currency={currency} />
          <Buffers
            view={view}
            locked={isLocked}
            busy={busy}
            onSaveBuffers={(bps) => run(`${base}/budget-plan`, 'PUT', bps, 'Buffers saved.')}
          />
          <div className="budget-card budget-actions">
            <button type="button" className={isLocked ? 'button button--ghost' : 'button'} disabled={busy}
              onClick={() => void run(`${base}/budget-plan/lock`, 'POST', { locked: !isLocked },
                isLocked ? 'Unlocked. The plan can be changed.' : 'Locked. Nothing can change until it is unlocked.')}
              data-testid="budget-lock">
              {isLocked ? 'Unlock budget' : 'Lock budget'}
            </button>
            <button type="button" className="button button--ghost" onClick={exportCsv} data-testid="budget-export">
              Export CSV
            </button>
            <a className="link budget-actions__link" href={`/budget/actuals?script=${encodeURIComponent(view.scriptId)}`}>
              Invoices and payment vouchers →
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ── the heading card ───────────────────────────────────────────────────────── */

function Hero({ view, currency, locked }: { view: PlanView; currency: string; locked: boolean }): React.ReactElement {
  const t = view.totals;
  const rates = view.rateCard === null
    ? 'None yet'
    : view.rateCard.source === 'seed' ? 'Example rates' : `Your rates · v${view.rateCard.version}`;
  return (
    <section className="budget-hero" aria-labelledby="budget-hero-title">
      <div className="budget-hero__lead">
        <p className="budget-hero__eyebrow">Production budget · costume department</p>
        <h2 className="budget-hero__title" id="budget-hero-title">Budget <em>calculator</em></h2>
        <p className="budget-hero__text">
          Plan each costume line by line — materials, tailoring, sourcing, overhead — with wastage,
          contingency and GST on top. Every figure here is an <b>estimate</b>: lines a person typed, and the
          rate card&rsquo;s figure for costumes nobody has planned yet. Paid invoices are shown on their own
          and never added in. No model produced any number on this page.
        </p>
      </div>
      <dl className="budget-hero__facts">
        <div className="budget-hero__fact"><dt>Costumes</dt><dd>{t.costumesTotal} from the breakdown</dd></div>
        <div className="budget-hero__fact"><dt>Currency</dt><dd>{currency}</dd></div>
        <div className="budget-hero__fact">
          <dt>Rate card</dt>
          <dd><a className="link" href="/costume">{rates}</a></dd>
        </div>
        <div className="budget-hero__fact"><dt>Plan</dt><dd>{locked ? 'Locked' : 'Open for changes'}</dd></div>
      </dl>
    </section>
  );
}

/* ── one character's costumes ───────────────────────────────────────────────── */

function CharacterGroup({ character, shown, all, children }: {
  character: string;
  /** The costumes the search left on screen. */
  shown: PlanCostume[];
  /** Every costume of this character, so the counts are not the search's. */
  all: PlanCostume[];
  children: React.ReactNode;
}): React.ReactElement {
  const planned = all.filter((c) => c.lines.length > 0).length;
  const tiers = [...new Set(all.map((c) => c.tier).filter((x): x is string => x !== null))];
  return (
    <section className="budget-group" aria-label={character} data-testid="budget-group">
      <header className="budget-group__head">
        <span className="budget-group__avatar" aria-hidden="true">{initials(character)}</span>
        <div className="budget-group__who">
          <h3 className="budget-group__name">{character}</h3>
          <p className="budget-group__meta">
            {plural(all.length, 'costume')} · {planned} planned line by line
            {shown.length < all.length ? <> · {shown.length} shown</> : null}
          </p>
        </div>
        {tiers.map((tier) => <span key={tier} className="budget-group__tier">{tier}</span>)}
      </header>
      <ul className="budget-costumes">{children}</ul>
    </section>
  );
}

/* ── setting the plan up ────────────────────────────────────────────────────── */

function SetupCard({ rateCardCurrency, costumes, busy, notice, onStart }: {
  rateCardCurrency: string | null;
  costumes: number;
  busy: boolean;
  notice: Notice | null;
  onStart: (currency: string, bps: { wastageBps: number; contingencyBps: number; taxBps: number }) => Promise<boolean>;
}): React.ReactElement {
  const [chosen, setChosen] = useState(rateCardCurrency ?? '');
  const [wastage, setWastage] = useState('5');
  const [contingency, setContingency] = useState('10');
  const [tax, setTax] = useState('');
  const values = { wastageBps: bpsFromPercent(wastage), contingencyBps: bpsFromPercent(contingency), taxBps: bpsFromPercent(tax) };
  const bad = Object.values(values).some((v) => Number.isNaN(v));
  return (
    <section className="budget-setup" data-testid="budget-setup">
      <h2 className="budget-setup__title">Plan this wardrobe line by line</h2>
      <p className="budget-setup__lead">
        {costumes} {costumes === 1 ? 'costume' : 'costumes'} came from the script.
      </p>
      <Why label="How planning works">
        Open any of them to add materials, tailoring, sourcing and overhead lines; every costume
        you have not planned keeps the rate card&rsquo;s figure until you do.
      </Why>
      <form className="budget-setup__form" onSubmit={(e) => {
        e.preventDefault();
        if (chosen !== '' && !bad) void onStart(chosen, values);
      }}>
        <label className="budget-field">
          <span className="budget-field__label">Currency</span>
          <select className="budget-input" value={chosen} onChange={(e) => setChosen(e.target.value)}
            required data-testid="budget-currency">
            <option value="">Choose…</option>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}{c === rateCardCurrency ? ' (your rate card)' : ''}</option>)}
          </select>
        </label>
        <BufferField label="Wastage" hint="on materials" value={wastage} onChange={setWastage} name="wastage" />
        <BufferField label="Contingency" hint="on everything" value={contingency} onChange={setContingency} name="contingency" />
        <BufferField label="GST / tax" hint="on everything above" value={tax} onChange={setTax} name="tax" />
        <button type="submit" className="button" disabled={busy || chosen === '' || bad} data-testid="budget-start">
          Start planning
        </button>
      </form>
      <p className="budget-setup__note">
        The currency is fixed once the first line is added — nothing here converts between currencies.
        Buffers can be changed at any time.
      </p>
      {notice?.kind === 'error' ? <p className="budget-status__text is-error" role="alert">{notice.text}</p> : null}
    </section>
  );
}

function BufferField({ label, hint, value, onChange, name, disabled = false }: {
  label: string; hint: string; value: string; onChange: (v: string) => void; name: string; disabled?: boolean;
}): React.ReactElement {
  const invalid = Number.isNaN(bpsFromPercent(value));
  return (
    <label className="budget-field budget-field--narrow">
      <span className="budget-field__label">{label} <span className="budget-field__hint">{hint}</span></span>
      <span className="budget-field__percent">
        <input className={`budget-input${invalid ? ' is-invalid' : ''}`} inputMode="decimal" value={value}
          onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-invalid={invalid}
          data-testid="budget-buffer-input" data-buffer={name} />
        <span aria-hidden="true">%</span>
      </span>
      {invalid ? <span className="budget-field__problem">0 to 50, two decimals at most</span> : null}
    </label>
  );
}

/* ── the allocation strip: allocated, remaining, paid ───────────────────────── */

function Summary({ view, currency, busy, onSaveAllocated }: {
  view: PlanView;
  currency: string;
  busy: boolean;
  onSaveAllocated: (minor: number | null) => Promise<boolean>;
}): React.ReactElement {
  const t = view.totals;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(t.allocatedMinor === null ? '' : toMajorInput(t.allocatedMinor));
  const parsed = parseMajor(draft);
  const canEdit = view.rateCard !== null && view.rateCard.source === 'user' && view.rateCard.currency === currency;
  const used = t.allocatedMinor !== null && t.allocatedMinor > 0 && t.projectedMinor !== null
    ? Math.min(100, Math.round((t.projectedMinor / t.allocatedMinor) * 100)) : null;
  const over = t.remainingMinor !== null && t.remainingMinor < 0;

  return (
    <section className="budget-summary" aria-label="The allocated budget">
      <dl className="budget-summary__figures">
        <div className="budget-summary__figure">
          <dt>Allocated budget</dt>
          <dd data-testid="budget-allocated">
            {editing ? (
              <form className="budget-summary__edit" onSubmit={async (e) => {
                e.preventDefault();
                if (parsed !== null && Number.isNaN(parsed)) return;
                if (await onSaveAllocated(parsed)) setEditing(false);
              }}>
                <label className="visually-hidden" htmlFor="budget-allocated-input">Allocated budget in {currency}</label>
                <input id="budget-allocated-input" className="budget-input" inputMode="decimal" value={draft}
                  onChange={(e) => setDraft(e.target.value)} placeholder="e.g. 1000000" autoFocus
                  data-testid="budget-allocated-input" />
                <button type="submit" className="button" disabled={busy || (parsed !== null && Number.isNaN(parsed))}
                  data-testid="budget-allocated-save">Save</button>
                <button type="button" className="button button--ghost" onClick={() => setEditing(false)}>Cancel</button>
              </form>
            ) : (
              <>
                <span className="budget-summary__amount">
                  {t.allocatedMinor === null ? 'Not set' : money(t.allocatedMinor, currency)}
                </span>
                {canEdit ? (
                  <button type="button" className="link-button" onClick={() => {
                    setDraft(t.allocatedMinor === null ? '' : toMajorInput(t.allocatedMinor)); setEditing(true);
                  }} data-testid="budget-allocated-edit">
                    {t.allocatedMinor === null ? 'Set budget' : 'Change'}
                  </button>
                ) : (
                  <a className="link budget-summary__aside" href="/costume">
                    {view.rateCard === null || view.rateCard.source === 'seed'
                      ? 'Enter this production’s rates first →' : 'Set it with the rates →'}
                  </a>
                )}
              </>
            )}
          </dd>
        </div>
        <div className="budget-summary__figure">
          <dt>{over ? 'Over budget by' : 'Remaining'}</dt>
          <dd data-testid="budget-remaining" data-state={t.remainingMinor === null ? 'unknown' : over ? 'over' : 'under'}>
            {t.remainingMinor === null
              ? <span className="budget-summary__cannot">Needs an allocated budget and a projection</span>
              : <>
                  <span className={`budget-summary__amount${over ? ' is-over' : ' is-under'}`}>
                    {money(Math.abs(t.remainingMinor), currency)}
                  </span>
                  <span className="budget-summary__aside">allocated less the projected total</span>
                </>}
          </dd>
        </div>
        <div className="budget-summary__figure">
          <dt>Paid so far</dt>
          <dd data-testid="budget-invoiced">
            <span className="budget-summary__amount">{money(view.invoiced.minor, currency)}</span>
            <span className="budget-summary__aside">
              from {view.invoiced.rows} {view.invoiced.rows === 1 ? 'invoice' : 'invoices'} · not part of the projection ·{' '}
              <a className="link" href={`/budget/actuals?script=${encodeURIComponent(view.scriptId)}`}>details</a>
            </span>
          </dd>
        </div>
        <div className="budget-summary__figure budget-summary__figure--bar">
          {used !== null ? (
            <>
              <div className="budget-summary__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}
                aria-labelledby="budget-used-label">
                <span className={`budget-summary__fill${over ? ' is-over' : ''}`} style={{ width: `${used}%` }} />
              </div>
              <span className="budget-summary__used" id="budget-used-label">
                {over ? 'Projected total is over the allocated budget' : `Projected total is ${used}% of the allocated budget`}
              </span>
            </>
          ) : (
            <span className="budget-summary__used">
              {t.allocatedMinor === null ? 'Set an allocated budget to see how much of it the plan uses.'
                : 'The share used appears once every costume can be projected.'}
            </span>
          )}
        </div>
      </dl>
    </section>
  );
}

/* ── the sidebar: the projection and how it is built ────────────────────────── */

function TotalCard({ view, currency }: { view: PlanView; currency: string }): React.ReactElement {
  const t = view.totals;
  const plan = view.plan;
  return (
    <section className="budget-card budget-total" aria-labelledby="budget-total-heading">
      <p className="budget-total__eyebrow" id="budget-total-heading">Projected total · estimate</p>
      <div className="budget-total__figure" data-testid="budget-projected">
        {t.projectedMinor === null ? (
          <span className="budget-total__cannot">
            Cannot project yet — {t.costumesUnpriced} {t.costumesUnpriced === 1 ? 'costume has' : 'costumes have'} no
            plan and no rate card figure
          </span>
        ) : money(t.projectedMinor, currency)}
      </div>
      <table className="budget-ledger" data-testid="budget-ledger">
        <tbody>
          <tr><th scope="row">Planned lines</th><td data-testid="budget-subtotal">{money(t.subtotal, currency)}</td></tr>
          <tr><th scope="row">Wastage <span className="budget-ledger__how">{percentOf(plan?.wastageBps ?? 0)}% of materials</span></th>
            <td data-testid="budget-wastage">{money(t.wastage, currency)}</td></tr>
          <tr><th scope="row">Contingency <span className="budget-ledger__how">{percentOf(plan?.contingencyBps ?? 0)}%</span></th>
            <td data-testid="budget-contingency">{money(t.contingency, currency)}</td></tr>
          <tr><th scope="row">GST / tax <span className="budget-ledger__how">{percentOf(plan?.taxBps ?? 0)}% on all above</span></th>
            <td data-testid="budget-tax">{money(t.tax, currency)}</td></tr>
          <tr className="budget-ledger__total"><th scope="row">Planned total</th><td data-testid="budget-total">{money(t.total, currency)}</td></tr>
          {t.unplannedEstimateMinor !== null && t.costumesUnplanned > 0 ? (
            <tr><th scope="row">Rate card <span className="budget-ledger__how">{plural(t.costumesUnplanned, 'unplanned costume')}</span></th>
              <td data-testid="budget-unplanned">{money(t.unplannedEstimateMinor, currency)}</td></tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}

/** Where the planned money goes: one bar split by category, then the legend. */
function Split({ view, currency }: { view: PlanView; currency: string }): React.ReactElement {
  const t = view.totals;
  return (
    <section className="budget-card" aria-labelledby="breakdown-heading">
      <h2 className="budget-card__title" id="breakdown-heading">Where the planned money goes</h2>
      {t.subtotal === 0 ? (
        <p className="budget-card__none">Nothing planned line by line yet. Open a costume and add a line.</p>
      ) : (
        <>
          <div className="budget-split" aria-hidden="true">
            {CATEGORIES.map((c) => (t.byCategory[c] > 0
              ? <span key={c} className={`budget-split__part budget-split__part--${c}`} style={{ flexGrow: t.byCategory[c] }} />
              : null))}
          </div>
          <ul className="budget-categories">
            {CATEGORIES.map((c) => (
              <li key={c} className="budget-categories__row" data-testid="budget-category" data-category={c}>
                <span className={`budget-categories__swatch budget-split__part--${c}`} aria-hidden="true" />
                <span className="budget-categories__label">{CATEGORY_LABEL[c]}</span>
                <span className="budget-categories__share">{Math.round((t.byCategory[c] / t.subtotal) * 100)}%</span>
                <span className="budget-categories__amount" data-testid="budget-category-amount">{money(t.byCategory[c], currency)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Buffers({ view, locked, busy, onSaveBuffers }: {
  view: PlanView;
  locked: boolean;
  busy: boolean;
  onSaveBuffers: (bps: { wastageBps: number; contingencyBps: number; taxBps: number }) => Promise<boolean>;
}): React.ReactElement {
  const plan = view.plan;
  const [wastage, setWastage] = useState(percentOf(plan?.wastageBps ?? 0));
  const [contingency, setContingency] = useState(percentOf(plan?.contingencyBps ?? 0));
  const [tax, setTax] = useState(percentOf(plan?.taxBps ?? 0));
  const values = { wastageBps: bpsFromPercent(wastage), contingencyBps: bpsFromPercent(contingency), taxBps: bpsFromPercent(tax) };
  const bad = Object.values(values).some((v) => Number.isNaN(v));
  const changed = plan !== null && (values.wastageBps !== plan.wastageBps
    || values.contingencyBps !== plan.contingencyBps || values.taxBps !== plan.taxBps);
  return (
    <form className="budget-card budget-buffers" aria-labelledby="buffers-heading"
      onSubmit={(e) => { e.preventDefault(); if (!bad) void onSaveBuffers(values); }}>
      <h2 className="budget-card__title" id="buffers-heading">Buffers</h2>
      <BufferField label="Wastage" hint="on materials" value={wastage} onChange={setWastage} name="wastage" disabled={locked} />
      <BufferField label="Contingency" hint="on everything" value={contingency} onChange={setContingency} name="contingency" disabled={locked} />
      <BufferField label="GST / tax" hint="on all above" value={tax} onChange={setTax} name="tax" disabled={locked} />
      <button type="submit" className="button button--ghost" disabled={locked || busy || bad || !changed}
        data-testid="budget-buffers-save">Save buffers</button>
    </form>
  );
}

/* ── one costume ────────────────────────────────────────────────────────────── */

function CostumeRow({
  costume, showTier, currency, open, onToggle, locked, busy, others, onAdd, onEdit, onDelete, onCopy,
}: {
  costume: PlanCostume;
  /** False when the character's card already names the one tier all its costumes share. */
  showTier: boolean;
  currency: string;
  open: boolean;
  onToggle: () => void;
  locked: boolean;
  busy: boolean;
  others: PlanCostume[];
  onAdd: (payload: Record<string, unknown>) => Promise<boolean>;
  onEdit: (lineId: string, payload: Record<string, unknown>) => Promise<boolean>;
  onDelete: (lineId: string) => Promise<boolean>;
  onCopy: (fromChangeKey: string) => Promise<boolean>;
}): React.ReactElement {
  const [copyFrom, setCopyFrom] = useState('');
  // Which category's add form is open, if any. Locking closes it: unlocking
  // should not reopen a form somewhere down the page and pull the cursor there.
  const [adding, setAdding] = useState<Category | null>(null);
  // Bumped on every quick-add press, so pressing the open category again still
  // puts the cursor back in the item field.
  const [presses, setPresses] = useState(0);
  useEffect(() => { if (locked) setAdding(null); }, [locked]);
  const planned = costume.lines.length > 0;
  return (
    <li className={`budget-costume${open ? ' is-open' : ''}`} data-testid="budget-costume"
      data-change-key={costume.changeKey} data-costume={costume.costumeId}>
      <button type="button" className="budget-costume__head" onClick={onToggle} aria-expanded={open}
        data-testid="budget-costume-toggle">
        <span className="budget-costume__what">
          <span className="budget-costume__starts">
            {costume.startsIn === null ? 'Costume' : <>From {costume.startsIn}</>}
          </span>
          <span className="budget-costume__meta">
            {costume.sceneCount} {costume.sceneCount === 1 ? 'scene' : 'scenes'}
            {showTier && costume.tier !== null ? <> · {costume.tier}</> : null}
            {planned ? <> · {costume.lines.length} {costume.lines.length === 1 ? 'line' : 'lines'}</> : null}
          </span>
        </span>
        <span className="budget-costume__money">
          {planned ? (
            <span className="budget-costume__planned" data-testid="budget-costume-planned">
              {money(costume.plannedMinor ?? 0, currency)}
            </span>
          ) : costume.rateCardEstimateMinor !== null ? (
            <span className="budget-costume__estimate" data-testid="budget-costume-estimate">
              <span className="budget-costume__estimate-label">rate card</span> {money(costume.rateCardEstimateMinor, currency)}
            </span>
          ) : <span className="budget-costume__nofigure">no figure yet</span>}
          <span className="budget-costume__chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
        </span>
      </button>

      {open ? (
        <div className="budget-costume__body">
          {planned ? (
            <div className="budget-lines-wrap">
              <table className="budget-lines" data-testid="budget-lines">
                <thead>
                  <tr>
                    <th scope="col">Category</th><th scope="col">Item</th><th scope="col">Supplier</th>
                    <th scope="col" className="is-num">Qty</th><th scope="col">Unit</th>
                    <th scope="col" className="is-num">Rate</th><th scope="col" className="is-num">Total</th>
                    <th scope="col"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {costume.lines.map((line) => (
                    <LineRow key={line.id} line={line} currency={currency} locked={locked} busy={busy}
                      onEdit={(payload) => onEdit(line.id, payload)} onDelete={() => onDelete(line.id)} />
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={6}>Costume subtotal <span className="budget-ledger__how">before buffers</span></th>
                    <td className="is-num">{money(costume.plannedMinor ?? 0, currency)}</td><td />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <p className="budget-costume__hint">
              No lines yet{costume.rateCardEstimateMinor !== null
                ? <> — the projection uses the rate card&rsquo;s {money(costume.rateCardEstimateMinor, currency)} until you add one.</>
                : '.'}
            </p>
          )}

          {locked ? null : (
            <>
              <div className="budget-quick" role="group" aria-label="Add a line">
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" title={CATEGORY_HINT[c]}
                    className={`budget-quick__add budget-quick__add--${c}${adding === c ? ' is-on' : ''}`}
                    aria-pressed={adding === c} onClick={() => { setAdding(c); setPresses((n) => n + 1); }}
                    data-testid="budget-quick-add" data-category={c}>
                    + {CATEGORY_LABEL[c]}
                  </button>
                ))}
              </div>
              {adding !== null ? (
                <AddLineForm busy={busy} currency={currency} category={adding} presses={presses} onAdd={onAdd}
                  onClose={() => setAdding(null)} />
              ) : null}
              {others.length > 0 ? (
                <form className="budget-copy" onSubmit={(e) => {
                  e.preventDefault();
                  if (copyFrom !== '') void onCopy(copyFrom).then((ok) => { if (ok) setCopyFrom(''); });
                }}>
                  <label className="budget-field">
                    <span className="budget-field__label">Copy every line from another costume</span>
                    <select className="budget-input" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}
                      data-testid="budget-copy-select">
                      <option value="">Choose a planned costume…</option>
                      {others.map((o) => (
                        <option key={o.changeKey} value={o.changeKey}>
                          {o.character}{o.startsIn === null ? '' : ` — from ${o.startsIn}`} ({money(o.plannedMinor ?? 0, currency)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="button button--ghost" disabled={busy || copyFrom === ''}
                    data-testid="budget-copy-submit">Copy lines</button>
                </form>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** The fields of one line, as typed; shared by the add form and the edit row. */
interface LineDraft { category: Category; description: string; supplier: string; quantity: string; unit: string; rate: string }

function draftOf(line: PlanLine): LineDraft {
  return {
    category: line.category, description: line.description, supplier: line.supplier ?? '',
    quantity: String(line.quantity), unit: line.unit, rate: toMajorInput(line.unitRateMinor),
  };
}

function problemsOf(d: LineDraft): string[] {
  const out: string[] = [];
  if (d.description.trim() === '') out.push('Name the item');
  const q = Number(d.quantity.trim());
  if (d.quantity.trim() === '' || !Number.isFinite(q) || q <= 0 || !/^\d+(\.\d{1,2})?$/.test(d.quantity.trim())) {
    out.push('Quantity must be a number above zero, two decimals at most');
  }
  const rate = parseMajor(d.rate);
  if (rate === null || Number.isNaN(rate)) out.push('Rate must be an amount, like 1200 or 1,200.50');
  return out;
}

function payloadOf(d: LineDraft): Record<string, unknown> {
  return {
    category: d.category,
    description: d.description.trim(),
    supplier: d.supplier.trim() === '' ? null : d.supplier.trim(),
    quantity: Number(d.quantity.trim()),
    unit: d.unit,
    unitRateMinor: parseMajor(d.rate),
  };
}

function AddLineForm({ busy, currency, category, presses, onAdd, onClose }: {
  busy: boolean;
  currency: string;
  /** The category whose quick-add button opened the form. */
  category: Category;
  /** How many times a quick-add button has been pressed; each press focuses the item. */
  presses: number;
  onAdd: (payload: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}): React.ReactElement {
  const blank = (c: Category): LineDraft => ({
    category: c, description: '', supplier: '', quantity: '1', unit: DEFAULT_UNIT[c], rate: '',
  });
  const [draft, setDraft] = useState<LineDraft>(blank(category));
  const [tried, setTried] = useState(false);
  const item = useRef<HTMLInputElement>(null);
  const problems = problemsOf(draft);
  const set = (patch: Partial<LineDraft>): void => setDraft((d) => ({ ...d, ...patch }));
  const rate = parseMajor(draft.rate);
  const preview = rate !== null && !Number.isNaN(rate) && Number(draft.quantity) > 0
    ? money(Math.round(Number(draft.quantity) * rate), currency) : null;

  // Another quick-add button changes the category and its usual unit, and keeps
  // whatever was already typed; the cursor goes to the item either way.
  useEffect(() => {
    setDraft((d) => (d.category === category ? d : { ...d, category, unit: DEFAULT_UNIT[category] }));
    item.current?.focus();
  }, [category, presses]);

  return (
    <form className="budget-add" data-testid="budget-add-line" onSubmit={async (e) => {
      e.preventDefault();
      setTried(true);
      if (problems.length > 0) return;
      if (await onAdd(payloadOf(draft))) { setDraft(blank(draft.category)); setTried(false); item.current?.focus(); }
    }}>
      <p className="budget-add__title">
        New {CATEGORY_LABEL[draft.category].toLowerCase()} line
        <span className="budget-add__hint">{CATEGORY_HINT[draft.category]}</span>
      </p>
      <div className="budget-add__grid">
        <label className="budget-field">
          <span className="budget-field__label">Category</span>
          <select className="budget-input" value={draft.category} data-testid="budget-add-category"
            onChange={(e) => {
              const category = e.target.value as Category;
              set({ category, unit: DEFAULT_UNIT[category] });
            }}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        <label className="budget-field budget-field--wide">
          <span className="budget-field__label">Item</span>
          <input ref={item} className="budget-input" value={draft.description} maxLength={200}
            placeholder="e.g. Handloom cotton, off-white" onChange={(e) => set({ description: e.target.value })}
            data-testid="budget-add-description" />
        </label>
        <label className="budget-field budget-field--narrow">
          <span className="budget-field__label">Quantity</span>
          <input className="budget-input" inputMode="decimal" value={draft.quantity}
            onChange={(e) => set({ quantity: e.target.value })} data-testid="budget-add-quantity" />
        </label>
        <label className="budget-field budget-field--narrow">
          <span className="budget-field__label">Unit</span>
          <select className="budget-input" value={draft.unit} onChange={(e) => set({ unit: e.target.value })}
            data-testid="budget-add-unit">
            {UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u] ?? u}</option>)}
          </select>
        </label>
        <label className="budget-field">
          <span className="budget-field__label">Rate per {UNIT_LABEL[draft.unit] ?? draft.unit} <span className="budget-field__hint">{currency}</span></span>
          <input className="budget-input" inputMode="decimal" value={draft.rate} placeholder="e.g. 1200"
            onChange={(e) => set({ rate: e.target.value })} data-testid="budget-add-rate" />
        </label>
        <label className="budget-field">
          <span className="budget-field__label">Supplier <span className="budget-field__hint">optional</span></span>
          <input className="budget-input" value={draft.supplier} list="budget-vendors" maxLength={200}
            onChange={(e) => set({ supplier: e.target.value })} data-testid="budget-add-supplier" />
        </label>
      </div>
      <div className="budget-add__foot">
        <span className="budget-add__preview" data-testid="budget-add-preview">
          {preview === null ? '' : <>Line total {preview}</>}
        </span>
        <span className="budget-add__buttons">
          <button type="button" className="button button--ghost" onClick={onClose} data-testid="budget-add-close">Done</button>
          <button type="submit" className="button" disabled={busy} data-testid="budget-add-submit">Add line</button>
        </span>
      </div>
      {tried && problems.length > 0 ? (
        <ul className="budget-add__problems" role="alert">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      ) : null}
    </form>
  );
}

function LineRow({ line, currency, locked, busy, onEdit, onDelete }: {
  line: PlanLine;
  currency: string;
  locked: boolean;
  busy: boolean;
  onEdit: (payload: Record<string, unknown>) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState<LineDraft>(draftOf(line));
  const problems = problemsOf(draft);
  const set = (patch: Partial<LineDraft>): void => setDraft((d) => ({ ...d, ...patch }));

  if (editing) {
    return (
      <tr className="budget-lines__editing" data-testid="budget-line" data-line={line.id}>
        <td>
          <select className="budget-input" value={draft.category} aria-label="Category"
            onChange={(e) => set({ category: e.target.value as Category })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </td>
        <td><input className="budget-input" value={draft.description} aria-label="Item"
          onChange={(e) => set({ description: e.target.value })} data-testid="budget-edit-description" /></td>
        <td><input className="budget-input" value={draft.supplier} list="budget-vendors" aria-label="Supplier"
          onChange={(e) => set({ supplier: e.target.value })} /></td>
        <td><input className="budget-input budget-input--num" inputMode="decimal" value={draft.quantity} aria-label="Quantity"
          onChange={(e) => set({ quantity: e.target.value })} data-testid="budget-edit-quantity" /></td>
        <td>
          <select className="budget-input" value={draft.unit} aria-label="Unit" onChange={(e) => set({ unit: e.target.value })}>
            {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </td>
        <td><input className="budget-input budget-input--num" inputMode="decimal" value={draft.rate} aria-label={`Rate in ${currency}`}
          onChange={(e) => set({ rate: e.target.value })} data-testid="budget-edit-rate" /></td>
        <td className="is-num">—</td>
        <td className="budget-lines__actions">
          <button type="button" className="button" disabled={busy || problems.length > 0}
            onClick={async () => { if (await onEdit(payloadOf(draft))) setEditing(false); }}
            data-testid="budget-line-save">Save</button>
          <button type="button" className="button button--ghost" onClick={() => { setDraft(draftOf(line)); setEditing(false); }}>
            Cancel
          </button>
        </td>
      </tr>
    );
  }

  return (
    <tr data-testid="budget-line" data-line={line.id}>
      <td><span className={`budget-chip budget-chip--${line.category}`}>{CATEGORY_LABEL[line.category]}</span></td>
      <td className="budget-lines__item">{line.description}</td>
      <td>{line.supplier ?? <span className="budget-lines__unset">—</span>}</td>
      <td className="is-num">{line.quantity}</td>
      <td>{line.unit}</td>
      <td className="is-num">{money(line.unitRateMinor, currency)}</td>
      <td className="is-num budget-lines__total" data-testid="budget-line-total">{money(line.totalMinor, currency)}</td>
      <td className="budget-lines__actions">
        {locked ? null : confirming ? (
          <>
            <button type="button" className="button sizes-danger--solid" disabled={busy}
              onClick={() => void onDelete()} data-testid="budget-line-delete-yes">Delete</button>
            <button type="button" className="button button--ghost" onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <>
            <button type="button" className="button button--ghost button--small" onClick={() => setEditing(true)}
              data-testid="budget-line-edit">Edit</button>
            <button type="button" className="button button--ghost button--small sizes-danger"
              onClick={() => setConfirming(true)} data-testid="budget-line-delete">Delete</button>
          </>
        )}
      </td>
    </tr>
  );
}

/* ── lines whose costume no longer exists ───────────────────────────────────── */

function Orphans({ lines, costumes, currency, locked, busy, onMove, onDelete }: {
  lines: PlanLine[];
  costumes: PlanCostume[];
  currency: string;
  locked: boolean;
  busy: boolean;
  onMove: (lineId: string, changeKey: string) => Promise<boolean>;
  onDelete: (lineId: string) => Promise<boolean>;
}): React.ReactElement {
  const [target, setTarget] = useState<Record<string, string>>({});
  return (
    <section className="budget-orphans" data-testid="budget-orphans" aria-labelledby="orphans-heading">
      <h2 className="budget-section__title" id="orphans-heading">Lines whose costume no longer exists</h2>
      <p className="budget-orphans__why">
        These belonged to a costume that was re-cut after they were entered. They are in <b>no total above</b>.
        Move each to the costume it belongs to, or delete it.
      </p>
      <ul className="budget-orphans__list">
        {lines.map((l) => (
          <li key={l.id} className="budget-orphans__line" data-testid="budget-orphan" data-line={l.id}>
            <span className="budget-orphans__what">
              {CATEGORY_LABEL[l.category]} · {l.description} · {money(l.totalMinor, currency)}
            </span>
            {locked ? null : (
              <span className="budget-orphans__actions">
                <select className="budget-input" value={target[l.id] ?? ''} aria-label={`Costume to move ${l.description} to`}
                  onChange={(e) => setTarget((t) => ({ ...t, [l.id]: e.target.value }))}
                  data-testid="budget-orphan-move-select">
                  <option value="">Move to…</option>
                  {costumes.map((c) => (
                    <option key={c.changeKey} value={c.changeKey}>
                      {c.character}{c.startsIn === null ? '' : ` — from ${c.startsIn}`}
                    </option>
                  ))}
                </select>
                <button type="button" className="button button--ghost" disabled={busy || (target[l.id] ?? '') === ''}
                  onClick={() => void onMove(l.id, target[l.id] ?? '')} data-testid="budget-orphan-move">Move</button>
                <button type="button" className="button button--ghost sizes-danger" disabled={busy}
                  onClick={() => void onDelete(l.id)}>Delete</button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
