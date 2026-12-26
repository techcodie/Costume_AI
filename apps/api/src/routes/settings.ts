/**
 * SETTINGS — what is actually configured, and what is not configurable at all.
 *
 * PROPOSAL. This is `apps/api/**`, which is Ritik's area; it is on
 * `web/finish-the-nav` to be read, not merged today.
 *
 * ── THIS ENDPOINT WAS DESIGNED BY ELIMINATION ──
 *
 * `Settings` is the only sidebar item with no design section at all — the
 * prototype's link fires `notify('Settings opened')` and nothing else. So six
 * candidates were checked against the code before any of this was written, and
 * two of them are not here because they do not exist:
 *
 *   A GLOBAL MEASUREMENT UNIT. `preferred_unit` is a column on a CHARACTER's
 *   measurements and `routes/characters.ts` calls it "a DISPLAY preference" in
 *   terms. There is no org-level or project-level unit. A global cm/in toggle
 *   would write nowhere, so `measurementUnit` below reports WHERE the
 *   preference actually lives rather than offering to change it.
 *
 *   A PER-SCRIPT SPEND CEILING. There is no ceiling, cap or limit column
 *   anywhere in `schema.ts`. A control for it would be a promise of
 *   configurability that nothing backs, which is `apps/web/README.md` rule 6.
 *
 * Refusing those two is the point of the endpoint, not a shortfall in it. A
 * settings page of switches that do not work is worse than a short one.
 *
 * ── EVERY FIGURE TRACES TO SOMETHING STORED OR RESOLVED ──
 *
 * Nothing here is a default written into this file. The rate card comes from
 * `rate_cards`, the org from `orgs`, the production from `projects`, and the
 * provider from `defaultProviderName()` — the same function the analyse path
 * calls, so this cannot report one provider while another runs.
 */
import type { FastifyInstance } from 'fastify';
import {
  breakdownProviderName, compatSummary, defaultProviderName, getProvider, PRODUCTION_PROVIDER, PROMPT_VERSION, type ProviderName,
} from '@costume/llm';

import type { OrgRouteWrapper } from '../app.js';
import { currentRateCard } from '../budget/service.js';
import { imageModelFor, imageProviderName } from '../images/provider.js';
import { readTranscribeConfig } from '../transcription/config.js';

/**
 * WHICH SERVICES AND MODELS THE AI WORK RUNS ON — names only, never a key or
 * a full address, so nothing secret reaches a screen. Resolved by the same functions the work calls,
 * so this cannot name one service while another runs.
 */
function aiServices(env: NodeJS.ProcessEnv): {
  images: { provider: string | null; model: string | null; problem: string | null };
  transcription: { provider: string; model: string; ready: boolean; problem: string | null };
} {
  let images: { provider: string | null; model: string | null; problem: string | null };
  try {
    const name = imageProviderName(env);
    images = { provider: name, model: imageModelFor(name, env), problem: null };
  } catch (error) {
    images = { provider: null, model: null, problem: (error as Error).message };
  }
  const t = readTranscribeConfig(env);
  return { images, transcription: { provider: t.provider, model: t.model, ready: t.unavailable === null, problem: t.unavailable } };
}

/** Null for a model id the provider refuses: the settings screen still opens. */
function breakdownModel(name: ProviderName): string | null {
  try { return getProvider(name).modelFor({ promptVersion: PROMPT_VERSION }); } catch { return null; }
}

const NAME_MAX = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function registerSettings(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /**
   * GET /v1/settings — the configuration that exists, and the state of it.
   */
  app.get('/v1/settings', orgRoute(async ({ tx, membership, request, reply }) => {
    /*
     * THE PRODUCTION COMES FROM THE CALLER, because the API does not know it.
     * `Membership` carries a user and an org and no project — the SESSION is
     * what pins one production, and that lives in the web layer. Taking it as a
     * parameter is honest about where the fact comes from; picking "the org's
     * project" here would be this endpoint inventing a selection, and would
     * silently pick a different one the day a second production exists.
     *
     * RLS scopes the lookup, so a project in another org is simply not there.
     */
    const query = request.query as { projectId?: string };
    const projectId = query.projectId ?? null;
    if (projectId !== null && !UUID.test(projectId)) {
      return reply.code(400).send({ error: 'projectId must be a uuid' });
    }

    const [org] = await tx<{ id: string; name: string; source: string }[]>`
      select id, name, source from orgs where id = ${membership.orgId}::uuid`;
    const [project] = projectId === null
      ? [undefined]
      : await tx<{ id: string; title: string; content_type: string | null }[]>`
          select id, title, content_type from projects where id = ${projectId}::uuid`;

    const rateCard = project === undefined
      ? null
      : await currentRateCard(tx, project.id);

    /*
     * THE PROVIDER IS RESOLVED, NOT READ FROM A COLUMN. It comes from
     * LLM_PROVIDER with `fake` as the default outside production, which
     * packages/llm/src/provider.ts calls a money decision: a forgotten variable
     * must never bill anybody.
     *
     * `fake` is reported as its own fact rather than left for the client to
     * infer from the name, because every surface that renders provenance —
     * ScenePanel, SummaryPage, SceneStudio — needs the same answer and three
     * independent string comparisons is three places to get it wrong.
     */
    const provider = defaultProviderName();
    const compat = compatSummary(process.env);
    const breakdown = breakdownProviderName();

    return {
      /*
       * `source` (0077) is how a screen learns the whole org is sample data.
       * 'user' for every real and every test org; 'demo' only after
       * scripts/seed-demo.mts has run. The web shell renders a persistent
       * banner on it — the DevBanner shape — so no demo screen can be mistaken
       * for a finished product. Additive: nothing asserts the org object's
       * exact shape.
       */
      org: org === undefined ? null : { id: org.id, name: org.name, source: org.source },
      project: project === undefined ? null : {
        id: project.id,
        title: project.title,
        contentType: project.content_type,
      },
      /** `null` means no rates entered — never zeros, never defaults. */
      rateCard: rateCard === null ? null : {
        version: rateCard.version,
        currency: rateCard.currency,
        /** `seed` is the example card. The web layer carries the EXAMPLE RATES label. */
        source: rateCard.source,
      },
      llm: {
        provider,
        /** True when nothing here was written by a model. */
        fake: provider === 'fake',
        /** What ships in production, so a reader can see this is not it. */
        shipsAs: PRODUCTION_PROVIDER,
        /**
         * The text model by its own id under LLM_PROVIDER=compat (LLM_MODEL,
         * null while unset); `fake` for the fake. On Anthropic each kind of
         * work names its own model on every answer, so there is no one id.
         */
        model: provider === 'compat' ? compat.model : provider === 'fake' ? 'fake' : null,
        /**
         * The OpenAI-compatible service, by its host and model names only:
         * which variables are missing, whether a price is declared (no price
         * is "cost unknown", never free), and the model that reads pictures.
         */
        compat: provider === 'compat'
          ? { host: compat.host, model: compat.model, visionModel: compat.visionModel, priced: compat.priced, missing: compat.missing }
          : null,
        /** The service the script breakdown goes to, when BREAKDOWN_PROVIDER sends it to another one. Null when it does not. */
        breakdown: breakdown === provider ? null : { provider: breakdown, model: breakdownModel(breakdown) },
      },
      ...aiServices(process.env),
      /*
       * NOT A SETTING, AND SAID SO. The shape of this field is deliberate: it
       * carries `configurable: false` and WHERE the real preference lives,
       * rather than a value that looks adjustable.
       */
      measurementUnit: {
        configurable: false,
        scope: 'per-character',
        where: 'Set on a character’s measurements, on Sizes & Measurements.',
      },
      /*
       * Likewise. There is no ceiling column in the schema, so this says the
       * capability is absent rather than reporting a limit of null, which a
       * client could render as "unlimited".
       */
      spendCeiling: { configurable: false, exists: false },
    };
  }));

  /**
   * PATCH /v1/settings/org — rename the organisation.
   *
   * THE ONE WRITABLE THING HERE, and it is writable because it has a
   * consequence. `/v1/orgs/current` falls back to the literal string
   * "Production House" when a row is missing, and the costume sheet renders
   * `projectHouse ?? orgName` into its header — so an organisation nobody has
   * named prints those two words at the top of a document a tailor reads.
   */
  app.patch('/v1/settings/org', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const raw = body['name'];
    if (typeof raw !== 'string') {
      return reply.code(400).send({ error: 'name must be a string' });
    }
    const name = raw.trim();
    /*
     * AN EMPTY NAME IS REFUSED RATHER THAN STORED — the projects-title
     * reasoning. A blank one does not render as "unnamed" on a costume sheet;
     * it renders as a missing heading, which reads as a broken document.
     */
    if (name === '') {
      return reply.code(400).send({
        error: 'name cannot be empty',
        detail: 'This prints at the top of every costume sheet. A blank one reads as a '
          + 'broken document rather than an unnamed organisation.',
      });
    }
    if (name.length > NAME_MAX) {
      return reply.code(400).send({ error: `name must be ${NAME_MAX} characters or fewer` });
    }

    const [updated] = await tx<{ id: string; name: string }[]>`
      update orgs set name = ${name} where id = ${membership.orgId}::uuid
      returning id, name`;
    if (updated === undefined) return reply.code(404).send({ error: 'organisation not found' });
    return reply.code(200).send({ org: { id: updated.id, name: updated.name } });
  }));
}
