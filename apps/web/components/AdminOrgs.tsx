'use client';

/**
 * ORGANISATIONS (Update 5, Prompt 11; D39), for the platform's administrators:
 * every organisation's plan, status and what it holds, and the three things
 * an administrator does by hand — set a plan (a grant, not a payment), extend
 * a trial, and set an Enterprise organisation's own limits.
 *
 * Anyone else reads the server's sentence and nothing more.
 *
 * PROMPT 16b: every action carries a reason, kept in the audit log; the list
 * is searchable; an organisation opens to its plan, members (names and roles
 * only), productions, exports and closure, and read-only can be imposed or
 * lifted there.
 */
import { useEffect, useState } from 'react';

import { dayWords, gbUsed, type PlanLimits } from '../lib/plans';
import { AdminReason } from './admin/AdminReason';

interface Detail {
  state: string; readOnlyImposedAt: string | null; members: { name: string; role: string }[];
  productions: { active: number; archived: number }; exports: { status: string; createdAt: string }[];
  closure: { scheduledFor: string; cancelledAt: string | null; completedAt: string | null } | null;
}

interface Row {
  orgId: string; name: string; sample: boolean; createdAt: string;
  plan: { key: string; name: string }; status: string; trialEndsAt: string | null; currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean; scheduledPlan: string | null; paying: boolean; members: number;
  limits: PlanLimits; usage: { storageBytes: number; scripts: number; productions: number; generations: number; credits: number };
}
interface Overview { plans: { key: string; name: string }[]; unmatchedWebhooks: number; orgs: Row[] }

const STATUS: Record<string, string> = { trialing: 'Trial', active: 'Active', past_due: 'Payment failed', cancelled: 'Cancelled', read_only: 'Read-only' };
/** The limits an Enterprise organisation is agreed: every one a number; images a month, which the table shows in credits (0192). */
type AgreedKey = 'storageGb' | 'generations' | 'scripts' | 'productions';
type AgreedLimits = Record<AgreedKey, number>;
const LIMIT_KEYS: AgreedKey[] = ['storageGb', 'generations', 'scripts', 'productions'];
const LIMIT_NAMES: Record<AgreedKey, string> = { storageGb: 'Storage (GB)', generations: 'Images a month', scripts: 'Scripts', productions: 'Projects' };
/** A limit as the table writes it: the count, or "no limit" where the plan sets none. */
const cap = (n: number | null): string => (n === null ? 'no limit' : n.toLocaleString('en-IN'));

export function AdminOrgs(): React.ReactElement {
  const [data, setData] = useState<Overview | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [plan, setPlan] = useState('plus');
  const [days, setDays] = useState('14');
  const [limits, setLimits] = useState<Record<AgreedKey, string>>({ storageGb: '', generations: '', scripts: '', productions: '' });
  const [reason, setReason] = useState('');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);

  const load = async (text = q): Promise<void> => {
    const r = await fetch(`/api/admin/orgs?q=${encodeURIComponent(text)}`).catch(() => null);
    const body = await r?.json().catch(() => null) as (Overview & { error?: string }) | null;
    if (r === null || r === undefined || !r.ok || body === null) { setRefused(body?.error ?? 'The organisations could not be read. Refresh to try again.'); return; }
    setData(body);
  };
  useEffect(() => { void load(); }, []);

  const readDetail = async (orgId: string): Promise<void> => {
    const r = await fetch(`/api/admin/orgs/${encodeURIComponent(orgId)}`).catch(() => null);
    const body = await r?.json().catch(() => null) as { org?: Detail } | null;
    setDetail(body?.org ?? null);
  };

  const send = async (path: string, method: 'PUT' | 'POST', body: Record<string, unknown>): Promise<void> => {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, reason }) }).catch(() => null);
    const answer = await r?.json().catch(() => null) as { error?: string } | null;
    if (r === null || r === undefined || !r.ok) { setProblem(answer?.error ?? 'Nothing was changed.'); return; }
    setProblem(null);
    setReason('');
    await load();
    if (open !== null) await readDetail(open);
  };

  const readLimits = (): AgreedLimits | null => {
    const out: Partial<AgreedLimits> = {};
    for (const k of LIMIT_KEYS) {
      const n = Number(limits[k]);
      if (limits[k].trim() === '' || !Number.isInteger(n) || n < 0) return null;
      out[k] = n;
    }
    return out as AgreedLimits;
  };

  const choose = (row: Row): void => {
    setOpen(row.orgId);
    setPlan(row.plan.key);
    setLimits({ storageGb: String(row.limits.storageGb), generations: String(row.limits.generations), scripts: String(row.limits.scripts ?? ''), productions: String(row.limits.productions ?? '') });
    setProblem(null);
    setDetail(null);
    void readDetail(row.orgId);
  };

  if (refused !== null) return <p className="prj__note" role="alert" data-testid="admin-orgs-refused">{refused}</p>;
  if (data === null) return <p className="know__hint" aria-busy="true">Reading organisations…</p>;
  return (
    <div className="plan" data-testid="admin-orgs">
      <p className="know__hint">
        Every organisation, its plan and what it holds. A plan set here is a grant, not a payment: it is active with no period, and a
        payment through Razorpay sets the plan again. Webhook deliveries that named no subscription of ours: <b data-testid="admin-orgs-unmatched">{data.unmatchedWebhooks}</b>.
      </p>
      <div className="ops__form">
        <label>Search by name
          <input className="phx__input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void load(q); }} data-testid="admin-orgs-q" />
        </label>
        <button type="button" className="button button--ghost button--sm" data-testid="admin-orgs-search" onClick={() => { void load(q); }}>Search</button>
      </div>
      <AdminReason value={reason} onChange={setReason} id="admin-orgs-reason" />
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="admin-orgs-problem">{problem}</p>}
      <table className="tlib__table">
        <thead>
          <tr><th scope="col">Organisation</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Holds</th><th scope="col">Members</th><th scope="col"><span className="visually-hidden">Change</span></th></tr>
        </thead>
        <tbody>
          {data.orgs.map((o) => (
            <tr key={o.orgId} data-testid="admin-org" data-org={o.orgId}>
              <th scope="row">{o.name}{o.sample ? ' (sample data)' : ''}</th>
              <td data-testid="admin-org-plan">{o.plan.name}{o.paying ? ' · paid through Razorpay' : ''}</td>
              <td data-testid="admin-org-status">
                {STATUS[o.status] ?? o.status}
                {o.status === 'trialing' && o.trialEndsAt !== null ? ` · ends ${dayWords(o.trialEndsAt)}` : ''}
                {o.paying && o.currentPeriodEnd !== null ? ` · ${o.cancelAtPeriodEnd ? 'ends' : 'renews'} ${dayWords(o.currentPeriodEnd)}` : ''}
              </td>
              <td data-testid="admin-org-usage">
                {gbUsed(o.usage.storageBytes)} / {o.limits.storageGb} GB · {o.usage.credits.toLocaleString('en-IN')} / {o.limits.credits.toLocaleString('en-IN')} image credits · {o.usage.scripts} / {cap(o.limits.scripts)} scripts · {o.usage.productions} / {cap(o.limits.productions)} projects · {cap(o.limits.seats)} seats
              </td>
              <td>{o.members}</td>
              <td>
                {open === o.orgId ? (
                  <div className="plan__confirm" data-testid="admin-org-form">
                    {detail === null ? <p className="know__hint" aria-busy="true">Reading the organisation…</p> : (
                      <div className="ops__card" data-testid="admin-org-detail" data-state={detail.state}>
                        <p>{detail.members.map((m) => `${m.name} (${m.role})`).join(', ')}</p>
                        <p className="ops__muted">{detail.productions.active} active and {detail.productions.archived} archived productions · {detail.exports.length} exports
                          {detail.closure === null || detail.closure.cancelledAt !== null ? '' : detail.closure.completedAt !== null ? ' · closed' : ` · closing on ${dayWords(detail.closure.scheduledFor)}`}</p>
                        {detail.readOnlyImposedAt === null ? (
                          <button type="button" className="button button--ghost button--sm" data-testid="admin-org-read-only" onClick={() => { void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/read-only`, 'POST', { on: true }); }}>Make read-only</button>
                        ) : (
                          <button type="button" className="button button--ghost button--sm" data-testid="admin-org-lift" onClick={() => { void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/read-only`, 'POST', { on: false }); }}>Lift the read-only the team imposed</button>
                        )}
                      </div>
                    )}
                    <label>Plan
                      <select className="phx__input" value={plan} onChange={(e) => setPlan(e.target.value)} data-testid="admin-org-plan-select">
                        {data.plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
                      </select>
                    </label>
                    {plan === 'enterprise' ? (
                      <fieldset className="plan__limits">
                        <legend>Enterprise limits</legend>
                        {LIMIT_KEYS.map((k) => (
                          <label key={k}>{LIMIT_NAMES[k]}<input className="phx__input" inputMode="numeric" value={limits[k]} onChange={(e) => setLimits((l) => ({ ...l, [k]: e.target.value }))} data-testid={`admin-org-limit-${k}`} /></label>
                        ))}
                      </fieldset>
                    ) : null}
                    <div className="plan__confirm-foot">
                      <button type="button" className="button button--primary button--sm" data-testid="admin-org-set-plan" onClick={() => {
                        if (plan === 'enterprise') {
                          const l = readLimits();
                          if (l === null) { setProblem('Enterprise limits are whole numbers, none of them empty.'); return; }
                          void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/plan`, 'PUT', { plan, limits: l });
                        } else {
                          void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/plan`, 'PUT', { plan });
                        }
                      }}>Set plan</button>
                      {o.plan.key === 'enterprise' && plan === 'enterprise' ? (
                        <button type="button" className="button button--ghost button--sm" data-testid="admin-org-set-limits" onClick={() => {
                          const l = readLimits();
                          if (l === null) { setProblem('Enterprise limits are whole numbers, none of them empty.'); return; }
                          void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/limits`, 'PUT', { ...l });
                        }}>Save limits only</button>
                      ) : null}
                    </div>
                    {o.paying ? null : (
                      <div className="plan__confirm-foot">
                        <label>Extend the trial by
                          <input className="phx__input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days to extend the trial by" data-testid="admin-org-days" />
                          days
                        </label>
                        <button type="button" className="button button--ghost button--sm" data-testid="admin-org-extend" onClick={() => {
                          const n = Number(days);
                          if (!Number.isInteger(n) || n < 1 || n > 365) { setProblem('A trial is extended by 1 to 365 days.'); return; }
                          void send(`/api/admin/orgs/${encodeURIComponent(o.orgId)}/trial`, 'POST', { days: n });
                        }}>Extend trial</button>
                      </div>
                    )}
                    <button type="button" className="button button--ghost button--sm" onClick={() => setOpen(null)}>Close</button>
                  </div>
                ) : (
                  <button type="button" className="button button--ghost button--sm" onClick={() => choose(o)} data-testid="admin-org-change">Change</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
