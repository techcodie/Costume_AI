/**
 * WARDROBE SPEND — what a production actually paid, and the variance it makes
 * answerable.
 *
 * PROPOSAL. This file is in `apps/api/**`, which is Ritik's area; it is on
 * `feat/wardrobe-spend` to be read, not merged as it stands. Specified in
 * `docs/wardrobe-spend.md`, table in migration 0071.
 *
 * ── THE TWO KINDS OF MONEY, AND THE RULE THAT DECIDES THIS FILE ──
 *
 * The product holds two quantities both called money, and they are not the same
 * kind of thing:
 *
 *   wardrobe cost   INR paise, bigint, SCRIPT-scoped, from rate_cards and now
 *                   from this table
 *   API cost        USD, numeric(12,8), ORG-scoped, from `usage_events`, which
 *                   carries no script_id and no project_id at all
 *
 * **Nothing here may add, net, compare or return them in one figure.** Variance
 * reads `wardrobe_spend` and `rate_cards` and NEVER touches `usage_events`. At
 * today's magnitudes an API charge is fractions of a dollar against lakhs of
 * rupees, so mixing them would be invisible in the total and categorically
 * wrong — which is the worst version, because nothing looks off.
 *
 * `GET /v1/spend` is the org-wide API ledger and stays exactly where it is.
 * This module does not read it, import it, or mention its numbers.
 *
 * ── V1 RECORDS INVOICES ONLY ──
 *
 * A commitment, an invoice and a payment are the same shape, so the table has a
 * `kind` column. Nothing relates a payment to the invoice it settles, so
 * admitting all three would let one coat recorded three ways read as three
 * times the money. The CHECK admits only `'invoice'`; this route does not
 * accept a `kind` field at all, so a caller cannot even attempt one.
 *
 * ── WRITE AND READ. NO UPDATE, NO DELETE ──
 *
 * A corrected invoice INSERTS and marks the original. There is no PATCH and no
 * DELETE here, deliberately: `garment_choices` is updated in place and 6 of 140
 * rows have `updated_at > created_at` with nothing recording what they used to
 * say. A money record that loses its previous value cannot be reconciled
 * against a supplier's own ledger, which is the only external check it gets.
 *
 * ── NOTHING ENTERS A NUMBER WITHOUT A HUMAN BEHIND IT ──
 *
 * architecture.md §4.4b. `created_by` comes from the authenticated membership
 * and is never a field of the request body — a caller cannot attribute a row to
 * somebody else, and there is no service account. A model may fill a form
 * field; it may never reach this route.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { budgetFor } from '../budget/service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The same vocabulary the column's CHECK enforces, so a bad key is a 400 with a
 * reason rather than a 500 from the database.
 *
 * Width-agnostic on the hash on purpose: `p:` is 32 hex and `m:` is 16, so
 * pinning a width would refuse a legitimate merged-scene anchor. Its job is to
 * refuse a `scenes` ROW UUID and pin the vocabulary.
 */
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;

/** ISO 4217, as `rate_cards` stores it. */
const CURRENCY = /^[A-Z]{3}$/;

/** `YYYY-MM-DD`. The DOCUMENT's date, never the clock's. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const NOTE_MAX = 500;

interface SpendRow {
  id: string;
  change_key: string;
  amount_minor: string;
  currency: string;
  payee: string | null;
  reference: string | null;
  incurred_on: string;
  note: string | null;
  supersedes: string | null;
  superseded_by: string | null;
  voided_reason: string | null;
  created_by: string;
  created_at: string;
  author_email: string | null;
  // 0105 — optional; null for every row recorded before them.
  vendor_id: string | null;
  due_on: string | null;
  paid_on: string | null;
  overdue: boolean;
}

/** The wire shape. `amountMinor` is a number of PAISE, never a float of rupees. */
function toDto(r: SpendRow) {
  return {
    id: r.id,
    changeKey: r.change_key,
    amountMinor: Number(r.amount_minor),
    currency: r.currency,
    payee: r.payee,
    reference: r.reference,
    incurredOn: r.incurred_on,
    note: r.note,
    supersedes: r.supersedes,
    supersededBy: r.superseded_by,
    voidedReason: r.voided_reason,
    /** Current means: not corrected by a later row, and not withdrawn. */
    current: r.superseded_by === null && r.voided_reason === null,
    enteredBy: r.author_email,
    enteredAt: r.created_at,
    vendorId: r.vendor_id,
    dueOn: r.due_on,
    paidOn: r.paid_on,
    /** Paid when a payment date is recorded; overdue when the due date has passed unpaid; else pending. Computed, never stored. */
    payStatus: r.paid_on !== null ? 'paid' : r.overdue ? 'overdue' : 'pending',
  };
}

async function readRows(tx: OrgTx, scriptId: string): Promise<SpendRow[]> {
  return tx<SpendRow[]>`
    select s.id, s.change_key, s.amount_minor::text as amount_minor, s.currency,
           s.payee, s.reference, s.incurred_on::text as incurred_on, s.note,
           s.supersedes, s.superseded_by, s.voided_reason,
           s.created_by, s.created_at, u.email as author_email,
           s.vendor_id, s.due_on::text as due_on, s.paid_on::text as paid_on,
           (s.paid_on is null and s.due_on is not null and s.due_on < current_date) as overdue
    from wardrobe_spend s
    left join users u on u.id = s.created_by
    where s.script_id = ${scriptId}::uuid
    order by s.incurred_on asc, s.created_at asc`;
}

export function registerSpend(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /**
   * POST /v1/scripts/:id/spend — record ONE invoice.
   *
   * No `kind` in the body. V1 records invoices only and the route does not
   * offer the field, so widening is a deliberate change here as well as in the
   * database rather than a value a caller can guess at.
   */
  app.post('/v1/scripts/:id/spend', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const [script] = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * THE RETIRED FIELD IS REFUSED BY NAME rather than ignored.
     *
     * A caller sending `kind: 'payment'` believes it recorded a payment. Ignoring
     * the field would accept the request, store an invoice, and report success —
     * the shape `storage-key-is-not-an-input.test.ts` exists to prevent one layer
     * down. So it 400s and says why.
     */
    if ('kind' in body) {
      return reply.code(400).send({
        error: 'kind is not an input',
        detail:
          'V1 records invoices only. A commitment or a payment cannot be recorded '
          + 'because nothing relates a payment to the invoice it settles, so the three '
          + 'together would read as three times the money. See docs/wardrobe-spend.md.',
      });
    }
    /*
     * Attribution is not an input either. `created_by` comes from the
     * authenticated membership; accepting it from the body would let a caller
     * put somebody else's name on a figure of money.
     */
    if ('createdBy' in body || 'enteredBy' in body) {
      return reply.code(400).send({
        error: 'createdBy is not an input',
        detail: 'A money row is attributed to the authenticated user, never to a field.',
      });
    }

    const changeKey = body['changeKey'];
    if (typeof changeKey !== 'string' || !CHANGE_KEY.test(changeKey)) {
      return reply.code(400).send({
        error: 'changeKey must be a derived costume key',
        detail:
          'Expected `c:CHARACTER:<p|m|a>:<key>`. A scenes row uuid is refused: rows are '
          + 'deleted and reinserted on every re-parse, so a uuid here would empty silently.',
      });
    }

    const amountMinor = body['amountMinor'];
    if (typeof amountMinor !== 'number' || !Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      return reply.code(400).send({
        error: 'amountMinor must be a non-negative integer',
        detail:
          'Minor units — paise. Zero is allowed: a donated or borrowed costume is a real '
          + 'entry at 0. A correction is a new row, never a negative amount.',
      });
    }

    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) {
      return reply.code(400).send({ error: 'currency must be an ISO 4217 code' });
    }

    const incurredOn = body['incurredOn'];
    if (typeof incurredOn !== 'string' || !ISO_DATE.test(incurredOn)) {
      return reply.code(400).send({
        error: 'incurredOn must be a YYYY-MM-DD date',
        detail:
          "The document's date, not today's. An invoice dated last month is last month's "
          + 'cost, and defaulting to the clock makes every figure a fact about data entry.',
      });
    }

    const optionalText = (key: string): string | null | 'bad' => {
      const v = body[key];
      if (v === undefined || v === null) return null;
      if (typeof v !== 'string') return 'bad';
      const t = v.trim();
      return t === '' ? null : t;
    };
    const payee = optionalText('payee');
    const reference = optionalText('reference');
    const note = optionalText('note');
    if (payee === 'bad' || reference === 'bad' || note === 'bad') {
      return reply.code(400).send({ error: 'payee, reference and note must be strings' });
    }
    if (note !== null && note.length > NOTE_MAX) {
      return reply.code(400).send({ error: `note must be ${NOTE_MAX} characters or fewer` });
    }

    /*
     * 0105 — ADDITIVE AND OPTIONAL. Which workshop sent the invoice, and when it
     * falls due and was paid. Absent means exactly what it meant before.
     */
    const vendorId = body['vendorId'] ?? null;
    if (vendorId !== null) {
      if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
      const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
      if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    }
    const dueOn = body['dueOn'] ?? null;
    const paidOn = body['paidOn'] ?? null;
    for (const [key, v] of [['dueOn', dueOn], ['paidOn', paidOn]] as const) {
      if (v !== null && (typeof v !== 'string' || !ISO_DATE.test(v))) {
        return reply.code(400).send({ error: `${key} must be a YYYY-MM-DD date` });
      }
    }

    /*
     * A CORRECTION IS A NEW ROW THAT MARKS THE OLD ONE, in one transaction.
     *
     * `supersedes` names the row being corrected. The partial unique index
     * refuses a second correction of the same row, so a fork — two rows both
     * claiming to replace one original — is impossible rather than discouraged.
     */
    const supersedes = body['supersedes'];
    if (supersedes !== undefined && supersedes !== null) {
      if (typeof supersedes !== 'string' || !UUID.test(supersedes)) {
        return reply.code(400).send({ error: 'supersedes must be a uuid' });
      }
      const [target] = await tx<{ id: string; superseded_by: string | null }[]>`
        select id, superseded_by from wardrobe_spend
        where id = ${supersedes}::uuid and script_id = ${scriptId}::uuid`;
      if (target === undefined) {
        return reply.code(404).send({ error: 'the row being corrected was not found' });
      }
      if (target.superseded_by !== null) {
        return reply.code(409).send({
          error: 'already corrected',
          detail:
            'That row has already been superseded. Correct the current row instead — a '
            + 'fork would give "which is current" two answers.',
        });
      }
    }

    /*
     * THE AUTHOR IS RESOLVED ON THE WAY OUT, NOT LEFT NULL.
     *
     * This first returned a literal null for author_email — RETURNING cannot
     * join — and the 201 came back with enteredBy null for a row that IS
     * attributed. On a table whose reason for existing is that nothing enters a
     * number without a human behind it, a response saying the human is unknown
     * is the one thing it must not say. The scalar subquery below fixes it.
     */
    const [row] = await tx<SpendRow[]>`
      insert into wardrobe_spend
        (org_id, script_id, change_key, amount_minor, currency,
         payee, reference, incurred_on, note, supersedes, created_by,
         vendor_id, due_on, paid_on)
      values
        (${membership.orgId}::uuid, ${scriptId}::uuid, ${changeKey},
         ${amountMinor}, ${currency},
         ${payee}, ${reference}, ${incurredOn}::date, ${note},
         ${(supersedes as string | undefined) ?? null}, ${membership.userId}::uuid,
         ${vendorId as string | null}, ${dueOn as string | null}::date, ${paidOn as string | null}::date)
      returning id, change_key, amount_minor::text as amount_minor, currency, payee,
                reference, incurred_on::text as incurred_on, note, supersedes,
                superseded_by, voided_reason, created_by, created_at,
                (select email from users where id = ${membership.userId}::uuid)
                  as author_email,
                vendor_id, due_on::text as due_on, paid_on::text as paid_on,
                (paid_on is null and due_on is not null and due_on < current_date) as overdue`;
    if (row === undefined) {
      throw new Error('impossible: the insert returned no row and did not throw');
    }

    if (typeof supersedes === 'string') {
      await tx`
        update wardrobe_spend set superseded_by = ${row.id}::uuid
        where id = ${supersedes}::uuid`;
    }

    return reply.code(201).send({ entry: toDto(row) });
  }));

  /**
   * GET /v1/scripts/:id/spend — every recorded row for one script.
   *
   * The whole chain, not only current rows. A superseded invoice is still a
   * fact about what was believed and when, and hiding it would make the
   * supersession chain unreadable from the outside.
   */
  app.get('/v1/scripts/:id/spend', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const [script] = await tx<{ id: string }[]>`
      select id from scripts where id = ${scriptId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    const rows = await readRows(tx, scriptId);
    return {
      scriptId,
      entries: rows.map(toDto),
      /**
       * Stated on the response so a renderer cannot present this as the
       * production's whole spend. V1 records invoices only.
       */
      records: 'invoices' as const,
    };
  }));

  /**
   * GET /v1/scripts/:id/variance — the estimate against what was invoiced.
   *
   * READS `wardrobe_spend` AND THE BUDGET, NEVER `usage_events`. See the header.
   */
  app.get('/v1/scripts/:id/variance', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const [script] = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from scripts where id = ${scriptId}::uuid`;
    if (script === undefined) return reply.code(404).send({ error: 'script not found' });

    const { costumes, budget, rateCard } = await budgetFor(tx, {
      scriptId, projectId: script.project_id,
    });

    /*
     * THE DENOMINATOR IS THE DERIVATION, NOT A COUNT OF STORED ROWS.
     *
     * `deriveCostumes` is what EXISTS; a stored look is a DESCRIPTION of a
     * costume and can outlive its subject. /stages settled this — it reads
     * "34 of 36 costumes described · 1 described a span that no longer exists"
     * for exactly this reason.
     */
    const changes = costumes
      .map((c) => ({ costumeId: c.id, character: c.character, changeKey: c.changeKey }))
      .filter((c): c is { costumeId: string; character: string; changeKey: string } =>
        typeof c.changeKey === 'string');
    const liveKeys = new Set(changes.map((c) => c.changeKey));

    const rows = await readRows(tx, scriptId);
    const current = rows.filter((r) => r.superseded_by === null && r.voided_reason === null);

    /*
     * ONE CURRENCY PER RESPONSE, OR THE COMPARISON REFUSES.
     *
     * This system holds no exchange rate. A row in another currency is not
     * converted and not silently dropped — it is counted and named, and the
     * money figures stay in the rate card's currency.
     */
    const rateCurrency = rateCard?.currency ?? 'INR';
    const wrongCurrency = current.filter((r) => r.currency !== rateCurrency);
    const comparable = current.filter((r) => r.currency === rateCurrency);

    /*
     * ORPHANS ARE COUNTED AND NAMED, AND ADDED TO NOTHING.
     *
     * A costume_split can leave a row whose change no longer begins anywhere.
     * Continuing produces a TRUE BUT PARTIAL answer — the total is right about
     * the rows it covers — so this COUNTS rather than throwing, and the count
     * travels on the interface rather than sitting in a log, because the caller
     * is what decides whether the answer meant anything.
     */
    const orphaned = comparable.filter((r) => !liveKeys.has(r.change_key));
    const attached = comparable.filter((r) => liveKeys.has(r.change_key));

    const invoicedByChange = new Map<string, number>();
    for (const r of attached) {
      invoicedByChange.set(
        r.change_key, (invoicedByChange.get(r.change_key) ?? 0) + Number(r.amount_minor),
      );
    }

    /*
     * WITH NO RATE CARD THERE IS NOTHING TO COMPARE AGAINST.
     *
     * /costume already prints CANNOT ESTIMATE rather than a number when no
     * rates are set, because a guessed figure is the one a crew gets planned
     * around. The same refusal, one level out: the invoiced totals are still
     * reported — they are facts — but no difference is computed.
     */
    if (budget.status !== 'ok') {
      return {
        scriptId,
        status: 'cannot_compare' as const,
        reason: budget.reason,
        detail: budget.detail,
        currency: rateCurrency,
        costumesTotal: changes.length,
        costumesInvoiced: invoicedByChange.size,
        invoicedMinor: attached.reduce((n, r) => n + Number(r.amount_minor), 0),
        orphanedRows: orphaned.length,
        wrongCurrencyRows: wrongCurrency.length,
        records: 'invoices' as const,
      };
    }

    const estimateByCostume = new Map(budget.costumes.map((c) => [c.costumeId, c.total]));
    const perChange = changes.map((c) => {
      const estimate = estimateByCostume.get(c.costumeId) ?? null;
      const invoiced = invoicedByChange.get(c.changeKey) ?? null;
      return {
        costumeId: c.costumeId,
        character: c.character,
        changeKey: c.changeKey,
        estimateMinor: estimate,
        invoicedMinor: invoiced,
        /*
         * NULL WHEN EITHER SIDE IS ABSENT, never 0. A costume nobody has
         * invoiced has an UNKNOWN difference, not a difference of nothing —
         * and "0" there would read as "came in exactly on estimate".
         */
        differenceMinor: estimate === null || invoiced === null ? null : invoiced - estimate,
      };
    });

    return {
      scriptId,
      status: 'ok' as const,
      currency: rateCurrency,
      /** `seed` means EXAMPLE RATES — not this production's. Carried, not hidden. */
      rateCardSource: budget.rateCardSource,
      rateCardVersion: budget.rateCardVersion,
      /** The denominator. deriveCostumes, never a count of stored rows. */
      costumesTotal: changes.length,
      costumesInvoiced: invoicedByChange.size,
      estimateMinor: budget.total,
      invoicedMinor: attached.reduce((n, r) => n + Number(r.amount_minor), 0),
      perChange,
      /** Counted, named, and in NO total above. */
      orphanedRows: orphaned.length,
      orphanedMinor: orphaned.reduce((n, r) => n + Number(r.amount_minor), 0),
      wrongCurrencyRows: wrongCurrency.length,
      records: 'invoices' as const,
    };
  }));
}
