/**
 * The server. Auth, org context, upload, parse, persist.
 *
 * NO QUEUE and NO SSE: parsing is inline. A feature parses in well under a
 * second — pure CPU, no network — so synchronous is honest. The queue arrives
 * with the LLM stage, which is where the seconds are (architecture.md §1.1
 * splits exactly those two SLOs).
 */
import process from 'node:process';

import Fastify, {
  type FastifyInstance, type FastifyReply, type FastifyRequest, type FastifyServerOptions,
} from 'fastify';
import fastifyJwt from '@fastify/jwt';
import postgres from 'postgres';

import {
  assertNoMigrationDrift, describeDrift, migrationDrift, LedgerUnreadableError,
} from '@costume/db';

import {
  NoMembershipError,
  isMissingOrgContext,
  withOrgContext,
  type Membership,
  type OrgTx,
} from './org-context.js';
import { recordUsage, type UsageRecord } from './spend/usage.js';
import type { PreparedParse } from './persist.js';
import { requestForLog } from './log-redact.js';
import { REQUEST_ID_HEADER, requestIdFor } from './request-id.js';
import type { AuthConfig } from './auth/boot.js';
import { LoginThrottle, type ThrottleConfig } from './auth/throttle.js';
import { GUEST_REFUSED, guestMayReach, MembershipRoles } from './auth/guests.js';
import { SessionCache } from './auth/session.js';
import { isPublicAuthPath, registerAuth } from './routes/auth.js';
import { registerCharacters } from './routes/characters.js';
import { registerCostumes } from './routes/costumes.js';
// PROPOSAL — the tailor network. Migration 0072.
import { registerVendors } from './routes/vendors.js';
import { registerLedgerMail, registerLedgerNotes, registerLedgerPayments } from './routes/ledger-mail.js';
import { registerVendorMaterials } from './routes/vendor-materials.js';
// PROPOSAL — actors and families. Migration 0091.
import { registerPerformers } from './routes/performers.js';
import { registerBody } from './routes/body.js';
// PROPOSAL — the budget plan, line items per costume. Migration 0092.
import { registerBudgetPlan } from './routes/budget-plan.js';
// PROPOSAL — the Budgeting overview across productions (preview36 completion).
import { registerBudgetOverview } from './routes/budget-overview.js';
import { registerBudgetWorkspace } from './routes/budget-workspace.js';
import { registerHouseDirectory } from './routes/house-directory.js';
import { registerSizeUniverseCharts } from './routes/size-universe-charts.js';
import { registerStudioCharacters } from './routes/studio-characters.js';
import { registerCharacterTabs } from './routes/character-tabs.js';
import { registerComponentReferences } from './routes/component-references.js';
import { registerWrittenScenes } from './routes/written-scenes.js';
import { registerMeasurementSpecs } from './routes/measurement-specs.js';
import { registerDesignRequests } from './routes/design-requests.js';
import { registerFiles } from './routes/files.js';
import { registerMail } from './routes/mail.js';
import { registerSchedules } from './routes/schedules.js';
import { registerSceneResearch } from './routes/scene-research.js';
import { registerEvents } from './routes/events.js';
import { createEventBus } from './events.js';
import { dbRefusal } from './db-refusals.js';
import { registerImports } from './imports.js';
import { registerProductionRecords } from './routes/production-records.js';
import { registerKnowledge } from './routes/knowledge.js';
import { registerInvitations } from './routes/invitations.js';
import { registerDiscussion } from './routes/discussion.js';
import { registerPeopleStudio } from './routes/people-studio.js';
import { registerMadeToMeasure } from './routes/made-to-measure.js';
import { registerReferencePictures } from './routes/reference-pictures.js';
import { registerMeasurementLibrary } from './routes/measurement-library.js';
import { registerCommunity } from './routes/community.js';
import { registerMessaging } from './routes/messaging.js';
import { registerConsult } from './routes/consult.js';
import { registerNotes } from './routes/notes.js';
import { registerCollectionPlans } from './routes/collection-plans.js';
import { registerMerchandisePicks } from './routes/merchandise-picks.js';
import { registerCareSettings } from './routes/care-settings.js';
import { registerTrainingVideos } from './routes/training-videos.js';
import { registerPortals } from './routes/portals.js';
import { registerBreakdownApprovals } from './routes/breakdown-approvals.js';
import { registerPublicBoards } from './routes/public-boards.js';
import { registerOperationsPeople } from './routes/operations-people.js';
import { registerResearch } from './routes/research.js';
import { registerFashionLaw } from './routes/fashion-law.js';
import { registerResearchDocuments } from './routes/research-documents.js';
import { readWebSearchConfig, type WebSearchConfig } from './research/web.js';
import { defaultNetDeps } from './moodboards/link-import/net.js';
import { resolveShortLink, type ShortLinkResolver } from './moodboards/pinterest-url.js';
import { registerResearchTags } from './routes/research-tags.js';
import { registerProposalFigures, registerProposalReads } from './routes/proposal-reads.js';
import { registerProposalEditor } from './routes/proposal-editor.js';
import { registerPipelineLeads } from './routes/pipeline-leads.js';
import { registerWishList } from './routes/wishlist.js';
import { registerMou } from './routes/mou.js';
import { registerScriptShelf } from './routes/script-shelf.js';
import { registerSizeUniverse } from './routes/size-universe.js';
import { registerAsk } from './routes/ask.js';
import { registerSpeech } from './routes/speech.js';
import { registerVoiceAdmin } from './routes/voice-admin.js';
import { registerImageGenerations } from './routes/image-generations.js';
import { registerHairstyles } from './routes/hairstyles.js';
import { registerLookStudio } from './routes/look-studio.js';
import { registerTranscription } from './routes/transcription.js';
import { registerStockPictures } from './routes/stock-pictures.js';
// PROPOSAL — Courier Partners' Shiprocket connection (preview36 completion). Migration 0138.
import { registerShiprocket } from './routes/shiprocket.js';
import { registerPlans } from './routes/plans.js';
import { registerPayments } from './routes/payments.js';
import { registerAdminPlans } from './routes/admin-plans.js';
import { registerAdminConsole } from './routes/admin-console.js';
import { registerCms } from './routes/cms.js';
import { registerMeCms } from './routes/me-cms.js';
import { registerCmsContent } from './routes/cms-content.js';
import { registerCmsMarketing } from './routes/cms-marketing.js';
import { registerCmsPageCards } from './routes/cms-page-cards.js';
import { registerCmsLive } from './routes/cms-live.js';
import { registerCmsPageDesigner } from './routes/cms-page-designer.js';
import { registerCmsMessaging } from './routes/cms-messaging.js';
import { registerCmsPeople } from './routes/cms-people.js';
import { registerCmsSystem } from './routes/cms-system.js';
import { registerCmsCommerce } from './routes/cms-commerce.js';
import { registerCommerceStudio } from './routes/commerce-studio.js';
import { registerDesignCustomizations } from './routes/design-customizations.js';
import { registerCmsSite } from './routes/cms-site.js';
import { registerAssistant } from './routes/assistant.js';
import { registerAssistantSites } from './routes/assistant-sites.js';
import { createAssistantChats, registerAssistantChats } from './routes/assistant-chats.js';
import { registerAssistantMedia } from './routes/assistant-media.js';
import { registerHumanAssistant } from './routes/human-assistant.js';
import { registerCmsInvoices } from './routes/cms-invoices.js';
import { registerCmsRegistrations } from './routes/cms-registrations.js';
import { registerCmsScripts } from './routes/cms-scripts.js';
import { registerCmsSubscriptions } from './routes/cms-subscriptions.js';
import { registerCmsTeam } from './routes/cms-team.js';
import { registerCmsCatalog } from './routes/cms-catalog.js';
import { registerCmsInfluencers } from './routes/cms-influencers.js';
import { registerOrgConsole } from './routes/org-console.js';
import { registerOrgData } from './routes/org-data.js';
import { createOrgJobs, type OrgJobs } from './org/jobs.js';
import { createHealthRunner, healthz, type HealthRunner } from './health/checks.js';
import { presenceFrom } from './admin/connections.js';
import { CONSOLE_REFUSED, isConsolePath } from './admin/reason.js';
import { FEATURE_OFF, featuresForRoute } from './admin/features.js';
// Update 5, Prompt 15: one connected studio — a record by identity.
import { registerEntities } from './routes/entities.js';
import { registerConnections } from './connections/index.js';
import { registerSearch } from './routes/search.js';
import { registerNeedsMe } from './routes/needs-me.js';
import { registerActivity } from './activity.js';
import { registerAssistantPeople } from './routes/assistant-people.js';
import { registerNextStep } from './routes/next-step.js';
import { registerDataHealth } from './routes/data-health.js';
import type { RazorpayConfig } from './billing/razorpay.js';
import { isWrite, readOnlyRefusal, writeAllowedWhenReadOnly } from './billing/state.js';
import type { FreepikConfig } from './stock/freepik.js';
import type { ShiprocketConfig } from './couriers/shiprocket.js';
import { readTranscribeConfig, type TranscribeConfig } from './transcription/config.js';
import { createTranscriptionRunner } from './transcription/runner.js';
import type { MailConfig } from './mail/config.js';
import { startMailWorker } from './mail/worker.js';
import { registerMerchandise } from './routes/merchandise.js';
import { registerMoodboards } from './routes/moodboards.js';
import { registerMoodboardGenerations } from './routes/moodboard-generations.js';
import { registerProductionHouses } from './routes/production-houses.js';
import { registerMoodboardImports, type MoodboardImportOptions } from './routes/moodboard-imports.js';
import { registerMoodboardStudio } from './routes/moodboard-studio.js';
import { registerMoodboardEdits, type MoodboardEditOptions } from './routes/moodboard-edits.js';
import { registerMoodboardComments } from './routes/moodboard-comments.js';
import { registerPinterest } from './routes/pinterest.js';
import { registerPinterestBoards } from './routes/pinterest-boards.js';
import type { PinterestConfig } from './moodboards/pinterest.js';
import { registerStock } from './routes/stock.js';
import type { StockConfig } from './moodboards/stock.js';
import { readMoodboardConfig, type MoodboardConfig } from './moodboards/config.js';
import { registerNav } from './routes/nav.js';
import { registerTailorNetwork } from './routes/tailor-network.js';
import { registerTailorNetwork2 } from './routes/tailor-network-2.js';
import { registerTailorRequests } from './routes/tailor-requests.js';
import { registerTailorSends } from './routes/tailor-sends.js';
import { registerDesignerHome } from './routes/designer-home.js';
import { registerCloset } from './routes/closet.js';
import { registerDesignerHouse } from './routes/designer-house.js';
import { registerPortalProductions } from './routes/portal-productions.js';
import { registerPortalHouse } from './routes/portal-house.js';
import { registerBilling } from './routes/billing.js';
// PROPOSAL — Billing's create forms (preview36 completion). Migration 0134.
import { registerBillingForms } from './routes/billing-forms.js';
import { registerCatalogue } from './routes/catalogue.js';
import { registerLedger } from './routes/ledger.js';
import { registerDesignerCreate } from './routes/designer-create.js';
import { registerCharacterProfiles } from './routes/character-profiles.js';
import { registerStudents } from './routes/students.js';
import { registerStudentRegistrations } from './routes/student-registrations.js';
import { registerStudentInvites } from './routes/student-invites.js';
import { registerStudios } from './routes/studios.js';
import { registerAssignmentDrafts } from './routes/assignment-drafts.js';
import { registerTalentMarket } from './routes/talent-market.js';
import { registerSections } from './routes/sections.js';
import { registerProjects } from './routes/projects.js';
import { ParseFailure, registerScripts, renderParseFailure } from './routes/scripts.js';
import { registerScriptDelete } from './routes/script-delete.js';
import { registerSettings } from './routes/settings.js';
import { registerSpend } from './routes/spend.js';
import { registerStudyBoards } from './routes/study-boards.js';
import { registerTailorDesk } from './routes/tailor-desk.js';
import { registerTailorEnter } from './routes/tailor-enter.js';
import { registerWorkshopAccount } from './routes/workshop-account.js';
import { claimDesk, desksOf, requestsOf, touchLink } from './tailor/desk-claims.js';
import { registerVendorAccess } from './routes/vendor-access.js';
import { registerVideoAnalyses } from './routes/video-analyses.js';
import { registerVideoAnalysisCuration } from './routes/video-analysis-curation.js';
import {
  createS3Storage, StorageObjectMissingError, type Storage, type StorageConfig,
} from './storage.js';
import {
  WorkshopLinkClosedError, enterByLink, withWorkshopContext, type Workshop,
} from './tailor/desk-context.js';

export interface ServerOptions {
  databaseUrl: string;
  jwtSecret: string;
  storage: StorageConfig | Storage;
  /**
   * Pool size. Small on purpose in tests: connection REUSE is the condition
   * under which tenant context leaks, and a pool that never hands the same
   * connection to two requests cannot demonstrate the property either way.
   */
  poolSize?: number;
  /** `true` logs to stdout. A stream is for tests that read what was logged. */
  logger?: boolean | { stream: { write: (line: string) => void } };
  /**
   * Moodboard switches (link import, its test origin). Optional and additive:
   * `server.ts` reads them from the environment with `readMoodboardConfig`;
   * absent means the defaults — link import on, no test origin.
   */
  moodboards?: MoodboardConfig;
  /** Tests only: a stand-in for following a pin.it short link (moodboards/pinterest-url.ts). */
  pinterestShortLinks?: ShortLinkResolver;
  /** Tests only: a stand-in network or limiter for the link importer. */
  moodboardImports?: Omit<MoodboardImportOptions, 'config'>;
  /** Tests only: a stand-in for the AI edit provider call. */
  moodboardEdits?: Omit<MoodboardEditOptions, 'config'>;
  /**
   * Pinterest connect (optional feature). `config` null means off; `missing`
   * names the variables to set, reported outside production only.
   */
  pinterest?: { config: PinterestConfig | null; missing: string[] };
  /** Stock photo search (optional feature). Null or absent means off. */
  stock?: StockConfig | null;
  /**
   * The one credential, or absent.
   *
   * Absent means `/v1/auth/login` is not registered at all — a 404, not a 401.
   * A route that exists and always refuses tells a scanner the product has a
   * login and that it is switched off; one that does not exist says nothing.
   * `server.ts` refuses to start without this under NODE_ENV=production.
   */
  auth?: AuthConfig | undefined;
  /** See auth/throttle.ts. `undefined` hops means global cap only. */
  throttle?: ThrottleConfig | undefined;
  /** Injectable clock, so backoff can be driven in a test without sleeping. */
  now?: (() => number) | undefined;
  /**
   * Every statement this process sends, as it is sent.
   *
   * A sibling of `rawPoolForFailClosedProofOnly`: production code exposing a
   * seam so a property can be PROVEN rather than asserted in a comment. The
   * property here is that `POST /v1/auth/login` issues no query at all —
   * `test/login-touches-no-database.test.ts` fails if it issues one.
   *
   * That matters because an unauthenticated endpoint which reaches the
   * database is an oracle for it: user enumeration, a timing difference
   * between a row that exists and one that does not, and a way for a caller
   * with no credential to hold a pooled connection open. None of those are
   * possible while this stays empty, and one edit is all it takes.
   */
  onQuery?: ((sql: string) => void) | undefined;
  /**
   * SMTP for the outbox worker (Update 5, Prompt 2b). Absent or null: mail is
   * not set up — mail stays queued and says so; no worker starts.
   */
  mail?: MailConfig | null | undefined;
  /** Tests only: the worker's retry delays in seconds, in place of BACKOFF_SECONDS. */
  mailBackoffSeconds?: readonly number[] | undefined;
  /**
   * Redis for live events (Update 5, Prompt 2c). Absent: GET /v1/events
   * answers 503 and pages poll every 30 s instead.
   */
  redisUrl?: string | undefined;
  /** Where the web app is, for links in mail. */
  publicUrl?: string | undefined;
  /** POST /v1/auth/demo exists only when true (DEMO_MODE=1). */
  demoMode?: boolean | undefined;
  /**
   * ffprobe, which measures a training video's length (Update 5, Prompt 12).
   * Absent: FFPROBE_PATH, or `ffprobe` on the PATH. Care messages and call
   * requests go to the `care.emailDesigner` setting, which replaced CARE_EMAIL.
   */
  ffprobePath?: string | undefined;
  /** Automatic transcription (Update 5, Prompt 10d). Absent: read from the environment. */
  transcription?: TranscribeConfig | undefined;
  /** Freepik stock pictures (Update 5, Prompt 10e). Null or absent means not offered. */
  freepik?: FreepikConfig | null | undefined;
  /**
   * Web sources for the research box (sir's 30 November file). Absent: read
   * from the environment (BRAVE_SEARCH_API_KEY). Null: not offered.
   */
  webSearch?: WebSearchConfig | null | undefined;
  /** Razorpay Subscriptions (Update 5, Prompt 11). Null or absent: payments are not set up. */
  razorpay?: RazorpayConfig | null | undefined;
  /**
   * Courier Partners' Shiprocket connection (preview36 completion). Null or
   * absent: SHIPROCKET_CREDENTIALS_KEY is not set, and the connection is
   * unavailable — the screen says so, and nothing is stored.
   */
  shiprocket?: ShiprocketConfig | null | undefined;
  /**
   * Where provider keys are looked for, BY NAME ONLY (Update 5, Prompt 16: the
   * control room's Connections and the health checks). Absent: process.env.
   */
  environment?: Record<string, string | undefined> | undefined;
  /**
   * Background cadence for exports and closures (Prompt 16c/d) and for the
   * health checks (16f). Absent: nothing runs on a timer — tests call
   * `app.orgJobs` and `app.healthRunner` themselves. server.ts sets both.
   */
  schedules?: { exportsMs: number; closuresMs: number; healthMs: number } | undefined;
  /** Tests only: where the health checks reach the AI providers. */
  healthEndpoints?: { anthropic?: string; openai?: string } | undefined;
}

/** What a verified token carries. Deliberately minimal — identity only. */
export interface TokenPayload {
  sub: string;
  /** The session this token was issued for (Update 5, Prompt 6); checked on every request, 60 s cached. */
  sid?: string;
  persona?: string;
  role?: string;
  /**
   * 'vendor' on a workshop's token (Update 3, Prompt 4b; routes/tailor-enter.ts),
   * absent on a member's. A workshop's token is admitted to /v1/tailor/* and to
   * nothing else, and a member's token is admitted to everything else.
   */
  kind?: 'vendor';
  orgId?: string;
  vendorId?: string;
  linkId?: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    /**
     * The raw pool, exposed for ONE purpose: the test that proves a query
     * outside the org-scoped transaction fails. Route code must never touch it,
     * and `test/api.test.ts` asserts that no file under src/routes references
     * it — the rule is enforced, not agreed.
     */
    rawPoolForFailClosedProofOnly: postgres.Sql;
    /** Every route as registered, method and URL pattern — for the guest-allowlist walk (test/guest-allowlist.test.ts). */
    registeredRoutes: { method: string; url: string }[];
    /** Exports and closures, run after the request (Prompt 16c/d). */
    orgJobs: OrgJobs;
    /** The health checks (Prompt 16f). */
    healthRunner: HealthRunner;
  }
  interface FastifyRequest {
    /** Set by the auth hook. Absent means the request never got past 401. */
    userId?: string;
    /** The session the token names, when it names one (every sign-in's does). */
    sessionId?: string;
    /** Set by the auth hook for a workshop's token instead of `userId` (Prompt 4b). */
    workshop?: Workshop;
  }
}

/**
 * EVERYTHING A HANDLER MAY DO TO THE RESPONSE — recorded, not sent.
 *
 * ── WHY A HANDLER DOES NOT GET THE REAL REPLY ──
 *
 * `reply.send()` dispatches IMMEDIATELY. It does not wait for the handler's
 * promise, and every handler here runs inside `sql.begin`, so a plain
 * `return reply.code(202).send({ scriptId })` puts an id on the wire while the
 * transaction that created the row is still open. The client then reads the id
 * back on a different connection and the row is not there yet.
 *
 * Measured, not reasoned about: a probe handler that sent at 32ms and resolved
 * at 1530ms delivered its response at 32ms. And it reached users — a script
 * that parsed perfectly, committed, and is in the table now was answered with
 * `404 script not found` on the very next request, which the page rendered as
 * "The script could not be processed". Retrying cleared it, which is exactly
 * why it survived: the second attempt always worked.
 *
 * So the status, headers and body are RECORDED here and replayed onto the real
 * reply after the transaction commits. Handlers keep writing
 * `return reply.code(400).send({ error })` unchanged — the point is that no
 * handler has to know this, in the same way none of them has to remember to set
 * an org context. A rule that every route must remember is a rule that a route
 * added next year will not.
 *
 * Routes that simply `return` a value were never affected: Fastify serialises a
 * returned value when the handler's promise resolves, which is after the
 * commit. It is the explicit `.send()` that runs early, and that is the one
 * every write route uses.
 */
export interface DeferredReply {
  code(statusCode: number): DeferredReply;
  header(key: string, value: string): DeferredReply;
  send(payload: unknown): DeferredReply;
}

interface Dispatch {
  statusCode: number;
  headers: [string, string][];
  payload: unknown;
  /** Whether `.send()` was called at all. `undefined` is a legal payload. */
  sent: boolean;
}

function deferredReply(): { reply: DeferredReply; dispatch: Dispatch } {
  const dispatch: Dispatch = { statusCode: 200, headers: [], payload: undefined, sent: false };
  const reply: DeferredReply = {
    code(statusCode) { dispatch.statusCode = statusCode; return reply; },
    header(key, value) { dispatch.headers.push([key, value]); return reply; },
    send(payload) { dispatch.payload = payload; dispatch.sent = true; return reply; },
  };
  return { reply, dispatch };
}

/** Handler shape for anything that touches data. `tx` is the only query handle. */
export type OrgHandler = (args: {
  tx: OrgTx;
  membership: Membership;
  request: FastifyRequest;
  reply: DeferredReply;
  /**
   * The stored file, fetched BEFORE this transaction opened. Present only on
   * routes declaring `preloadBytes`; `undefined` means either that the route
   * does not use it, or that no key was found — which is the handler's own
   * error to report. See OrgRouteOptions.
   */
  bytes?: Uint8Array | undefined;
  /**
   * The object was named but could not be read. REPORTED, NOT ANSWERED — the
   * handler decides when, so this cannot pre-empt a validation error that
   * should come first.
   */
  bytesUnreadable?: boolean | undefined;
  /** What `prepareParse` made of the bytes. Undefined when it was not wanted or the route has none. */
  prepared?: PreparedParse | undefined;
  /**
   * RECORD MONEY SPENT. Writes on its OWN connection, outside `tx`.
   *
   * That is the entire point: §4 — a write that fails after the model ran has
   * already spent the money, and it has happened here. A receipt inside the
   * caller's transaction rolls back with it and reproduces the bug it exists
   * to catch. The pool is not reachable from route code by design, so this is
   * injected the same way `bytes` is.
   */
  recordUsage: (record: Omit<UsageRecord, 'orgId'>) => Promise<void>;
}) => Promise<unknown>;

/**
 * FETCHING A FILE OUTSIDE THE TRANSACTION THAT WILL USE IT.
 *
 * ── THE PROBLEM ──
 *
 * `storage.get` is an S3 request, and it ran between `BEGIN` and `COMMIT` on
 * both parse routes. A pooled Postgres connection sat idle for the whole round
 * trip. The parse is CPU we have to spend somewhere; this is a third party's
 * latency, and it is unbounded in a way the parse is not — retries, timeouts
 * and tail behaviour belong to them. That is the part that stops degrading
 * smoothly under load rather than merely getting slower.
 *
 * ── THE SHAPE ──
 *
 * `key` runs in a SHORT transaction of its own and answers one question: which
 * object. It commits, the fetch happens holding nothing, and only then does the
 * main transaction open. For an upload the key is in the request body and that
 * first transaction does no query at all.
 *
 * ── WHAT IS NOT TRUSTED ACROSS THE GAP ──
 *
 * Nothing. The handler re-reads whatever it needs inside its own transaction
 * and re-checks it, exactly as before; `key` only decides what to fetch. And
 * the bytes are still verified against the client's claimed digest inside the
 * transaction, so a substituted or truncated object is caught by the same check
 * in the same place. If the script is deleted in the gap, the handler answers
 * 404 as it always would and the fetched bytes are discarded.
 *
 * ── AND IT NEVER ANSWERS ON THE HANDLER'S BEHALF ──
 *
 * A first version of this returned 409 from here when the object was
 * unreadable. That MOVED THE ORDER OF VALIDATION: a request missing its
 * Idempotency-Key, which the route answers 400, started getting 409 from a
 * fetch that should never have been attempted. Caught by an existing test that
 * asserts the 400 — the check was about the header and it noticed a reordering
 * nobody was thinking about.
 *
 * So an unreadable object arrives as `bytesUnreadable`, and the handler reports
 * it at exactly the point the old `storage.get` sat. Same order, same wording,
 * same status.
 *
 * ── WHY THIS LIVES IN orgRoute ──
 *
 * Because the point is "this must happen outside the transaction orgRoute
 * owns", and orgRoute is the only thing that knows where that boundary is. The
 * alternative was a preHandler, which would need the connection pool — and the
 * pool is deliberately unreachable from route code, which is layer 2 of
 * org-context.ts. Solving a latency problem by dismantling the mechanism that
 * makes RLS unforgettable is a bad trade.
 */
export interface OrgRouteOptions {
  preloadBytes?: {
    /**
     * Which object to fetch. Runs in its own short transaction.
     *
     * `membership` IS PASSED, and that is load-bearing rather than tidy. A
     * storage key is scoped to an organisation, so a route that derives one
     * must derive it from the org the CALLER is actually a member of — the
     * same `membership` the handler below will see, from the same
     * `withOrgContext` call. Leaving it out is what made the only available
     * key the one in the request body.
     */
    key: (args: {
      tx: OrgTx; request: FastifyRequest; membership: Membership;
    }) => Promise<string | null>;
  };
  /**
   * Parse the preloaded file BEFORE the main transaction, so that a slow outside call the parse may need
   * (heading-hints.ts) holds no connection. The handler is given the result and must not parse again.
   */
  prepareParse?: {
    /** Is there anything to prepare? Runs in the short transaction that finds the file's key. */
    wanted: (args: { tx: OrgTx; request: FastifyRequest }) => Promise<boolean>;
    /** Runs in no transaction. `inOrg` opens a short one of its own. Must not throw. */
    run: (args: {
      request: FastifyRequest; bytes: Uint8Array; key: string;
      inOrg: <T>(work: (tx: OrgTx) => Promise<T>) => Promise<T>;
      recordUsage: (record: Omit<UsageRecord, 'orgId'>) => Promise<void>;
    }) => Promise<PreparedParse | undefined>;
  };
}

/**
 * The logger, with the request serializer that keeps URL-borne secrets out of
 * the log (log-redact.ts) — Update 5, Prompt 19.2. `true` and a test's stream
 * get the same serializers, so what a test reads is what production writes.
 */
function loggerOptions(logger: ServerOptions['logger']): FastifyServerOptions['logger'] {
  if (logger === undefined || logger === false) return false;
  const serializers = { req: requestForLog };
  return logger === true ? { serializers } : { stream: logger.stream, serializers };
}

export async function buildServer(options: ServerOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: loggerOptions(options.logger),
    // The web app's id for this request when it sent a usable one (request-id.ts), so one id names it in both logs.
    genReqId: (raw) => requestIdFor(raw.headers[REQUEST_ID_HEADER]),
  });
  // First of the onRequest hooks, so a refusal (the 401 below) carries the id too.
  app.addHook('onRequest', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });

  // max defaults to 10. The tests drive this to 1 to force reuse.
  const sql = postgres(options.databaseUrl, {
    ...(options.onQuery === undefined
      ? {}
      : { debug: (_c: unknown, query: string) => { options.onQuery?.(query); } }),
    max: options.poolSize ?? 10,
    onnotice: () => {},
    // A connection that carried an org context out of a transaction would be a
    // leak; `set_config(..., true)` prevents it, and this makes the pool's
    // reuse behaviour explicit rather than incidental.
    idle_timeout: 30,
  });
  app.decorate('rawPoolForFailClosedProofOnly', sql);
  app.addHook('onClose', async () => {
    await sql.end({ timeout: 5 });
  });

  /*
   * REFUSE TO BUILD ON A SCHEMA THIS CODE WAS NOT WRITTEN AGAINST.
   *
   * Before the routes are registered, so a drifted process never gets far
   * enough to answer a request. A server that starts and then 500s on the one
   * route that needed the new column is a bug report about that route, and it
   * is not about that route.
   *
   * There is no option to turn this off. A suite that could boot against a
   * stale schema would be testing the schema it happened to find.
   */
  try {
    await assertNoMigrationDrift(sql);
  } catch (error) {
    await sql.end({ timeout: 5 });
    throw error;
  }

  const storage: Storage =
    'presignUpload' in options.storage ? options.storage : createS3Storage(options.storage);

  await app.register(fastifyJwt, { secret: options.jwtSecret });

  const registeredRoutes: { method: string; url: string }[] = [];
  app.decorate('registeredRoutes', registeredRoutes);
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) if (method !== 'HEAD') registeredRoutes.push({ method, url: route.url });
  });
  const sessions = new SessionCache(async (sid) => {
    const [row] = await sql<{ alive: boolean }[]>`select app.auth_session_alive(${sid}::uuid) as alive`;
    return row?.alive === true;
  }, options.now);
  const roles = new MembershipRoles(async (userId, orgId) => {
    const [row] = await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${orgId}::uuid) as role`;
    return row?.role ?? null;
  }, options.now);

  /**
   * 401 — no usable identity.
   *
   * Runs on every route including unknown ones, so an unauthenticated probe
   * cannot distinguish "this route does not exist" from "you are not allowed
   * to know", which is a small information leak in a product whose customers
   * care a great deal about who knows what exists.
   */
  app.addHook('onRequest', async (request, reply) => {
    /*
     * `/health`, the login and the workshop's way in are the only
     * unauthenticated paths. The login must be exempt for the obvious reason:
     * otherwise a token is required to obtain a token. The workshop's way in
     * (Prompt 4b, routes/tailor-enter.ts) is exempt for the same one: the link
     * it is given IS its credential.
     */
    if (request.url === '/health') return;
    if (isPublicAuthPath(request.method, request.url.split('?')[0] ?? '')) return;
    // Prompt 16: the switches' states (the sign-up page reads them) and /healthz (Prompt 19's monitor) need no session.
    if (request.method === 'GET' && ['/v1/features', '/healthz'].includes(request.url.split('?')[0] ?? '')) return;
    if (request.method === 'POST' && request.url === '/v1/tailor/enter') return;
    let payload: TokenPayload;
    try {
      payload = await request.jwtVerify<TokenPayload>();
      if (typeof payload.sub !== 'string' || payload.sub === '') {
        throw new Error('token carries no subject');
      }
    } catch {
      // The reason is deliberately not echoed. "signature invalid" versus
      // "expired" versus "malformed" is a hint we have no reason to give.
      await reply.code(401).send({ error: 'unauthenticated' });
      return;
    }
    /*
     * TWO KINDS OF CALLER, TWO SETS OF PATHS, NO OVERLAP (Prompt 4b). A
     * workshop's token is admitted to /v1/tailor/* and nowhere else; a member's
     * token everywhere else and not there. 403, not 401: the identity is
     * established — the place is not theirs.
     */
    const path = request.url.split('?')[0] ?? '';
    const desk = path === '/v1/tailor' || path.startsWith('/v1/tailor/');
    if (payload.kind === 'vendor') {
      const { orgId, vendorId, linkId } = payload;
      if (typeof orgId !== 'string' || !isUuid(orgId) || typeof vendorId !== 'string' || !isUuid(vendorId)
        || typeof linkId !== 'string' || !isUuid(linkId)) {
        await reply.code(401).send({ error: 'unauthenticated' });
        return;
      }
      if (!desk) {
        await reply.code(403).send({ error: 'forbidden' });
        return;
      }
      request.workshop = { orgId, vendorId, linkId };
      return;
    }
    if (desk) {
      await reply.code(403).send({ error: 'forbidden' });
      return;
    }
    /* A token names its session (every sign-in's does): a revoked or expired one is refused within 60 s. */
    if (payload.sid !== undefined) {
      if (typeof payload.sid !== 'string' || !isUuid(payload.sid) || !(await sessions.alive(payload.sid))) {
        await reply.code(401).send({ error: 'unauthenticated' });
        return;
      }
      request.sessionId = payload.sid;
    }
    request.userId = payload.sub;

    /*
     * GUESTS ARE CONFINED (D32). A person invited to a production is a guest of
     * its organisation: every route is refused to them except the allowlist.
     * Hidden is not forbidden — the web hides what a role does not use, and this
     * forbids what a guest may not touch. test/guest-allowlist.test.ts walks
     * every route, so one added later without a decision fails there.
     */
    const orgHeader = request.headers['x-org-id'];
    if (typeof orgHeader === 'string' && isUuid(orgHeader) && !guestMayReach(request.routeOptions.url ?? path)) {
      if ((await roles.of(payload.sub, orgHeader)) === 'guest') {
        await reply.code(403).send({ error: GUEST_REFUSED });
        return;
      }
    }

    /*
     * THE PLATFORM CONSOLE IS FOR PLATFORM ADMINISTRATORS (Prompt 16, D58), and
     * says so before any route reads a body (after the guest rule, whose sentence a guest hears): every /v1/admin route answers
     * 403 to anyone else, whatever they send. Each route's own function
     * checks again in the database. test/admin-console.test.ts walks them all.
     */
    if (isConsolePath(path)) {
      const [me] = await sql<{ admin: boolean }[]>`select is_platform_admin as admin from app.auth_me(${payload.sub}::uuid)`;
      if (me?.admin !== true) {
        await reply.code(403).send({ error: CONSOLE_REFUSED });
        return;
      }
    }

  });

  /*
   * requireFeature (Prompt 16e). A route a switch covers (admin/features.ts)
   * answers 503 with one sentence while the platform team has that switch
   * off; the screens read GET /v1/features and say the same sentence where
   * the feature lives. Read on every covered request, so a switch takes
   * effect at once and on every process.
   */
  app.addHook('onRequest', async (request, reply) => {
    if (reply.sent) return;
    // A switch under another (0234) needs both on; the broadest is checked first, so it is the one named.
    for (const key of featuresForRoute(request.method, request.routeOptions.url ?? '')) {
      const [row] = await sql<{ on: boolean }[]>`select app.feature_on(${key}) as on`;
      if (row?.on === false) {
        await reply.code(503).send({ error: FEATURE_OFF, feature: key });
        return;
      }
    }
  });

  /*
   * /health ANSWERS THE QUESTION IT IS ASKED, which is not "is this process
   * running". A process can be running and unable to serve a single route,
   * and `{ok:true}` from one is a lie a load balancer will believe.
   *
   * Drift is re-checked on every call rather than cached from boot: the boot
   * check proves the schema was right THEN. A migration applied by another
   * branch against the same database moves it afterwards, and the whole point
   * of asking a live service is to learn the current answer.
   *
   * 503, not 500. The condition is real, external, and fixable by applying
   * migrations — exactly what "service unavailable" means. And it is not
   * behind auth: whoever needs to see this is holding a terminal, not a token.
   */
  app.get('/health', async (_request, reply) => {
    let drift;
    try {
      drift = await migrationDrift(sql);
    } catch (error) {
      /*
       * UNKNOWN IS NOT OK. If the ledger cannot be read, this endpoint cannot
       * answer the question it was asked, and the one thing it must not do is
       * fall back to `{ok:true}` — that is the failure-wearing-success shape
       * the whole check exists to remove, reappearing inside the check.
       */
      if (error instanceof LedgerUnreadableError) {
        return reply.code(503).send({
          ok: false,
          error: 'migration_ledger_unreadable',
          detail: error.message,
        });
      }
      throw error;
    }
    if (drift.inSync) {
      return {
        ok: true,
        migrations: { expected: drift.expected.length, applied: drift.applied.length },
      };
    }
    return reply.code(503).send({
      ok: false,
      error: 'migration_drift',
      /** Both versions, named. See describeDrift for why. */
      migrations: {
        codeExpects: drift.expected.at(-1) ?? null,
        databaseHas: drift.applied.at(-1) ?? null,
        notApplied: drift.missing,
        appliedButNotShipped: drift.unknown,
      },
      detail: describeDrift(drift),
    });
  });

  /**
   * Wrap a handler so it runs inside an org-scoped transaction.
   *
   * This is the ONLY way a route obtains a query handle. There is no
   * `app.db`, no exported pool for handlers, and no hook that leaves an
   * unscoped connection lying around — a handler that "forgets" has nothing
   * to call. See org-context.ts for the layers behind this one.
   */
  const orgRoute = (handler: OrgHandler, options: OrgRouteOptions = {}) =>
    async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
      const userId = request.userId;
      if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });

      const orgId = request.headers['x-org-id'];
      if (typeof orgId !== 'string' || !isUuid(orgId)) {
        // 400, not 403: the request is malformed rather than refused. Saying
        // 403 here would tell an unauthenticated caller that a well-formed
        // header would have got further.
        return reply.code(400).send({ error: 'x-org-id header must be a uuid' });
      }

      try {
        /*
         * THE FILE IS FETCHED HERE, BEFORE THE MAIN TRANSACTION OPENS.
         *
         * See OrgRouteOptions. The short transaction below exists only to find
         * out WHICH object to fetch; it commits before the S3 request starts,
         * so no pooled connection is held across it.
         */
        let preloaded: Uint8Array | undefined;
        let unreadable = false;
        let prepared: PreparedParse | undefined;
        if (options.preloadBytes !== undefined) {
          const { key: locate } = options.preloadBytes;
          let prepare = false;
          const storageKey = await withOrgContext(sql, userId, orgId, async (tx, membership) => {
            const found = await locate({ tx, request, membership });
            if (found !== null) prepare = await options.prepareParse?.wanted({ tx, request }) ?? false;
            return found;
          });
          if (storageKey !== null && storageKey !== '') {
            try {
              preloaded = await storage.get(storageKey);
            } catch (error) {
              if (!(error instanceof StorageObjectMissingError)) throw error;
              // RECORDED, NOT ANSWERED. See OrgRouteOptions — answering here
              // reorders validation and produced a 409 where a 400 belonged.
              unreadable = true;
            }
            if (prepare && preloaded !== undefined) {
              prepared = await options.prepareParse?.run({
                request, bytes: preloaded, key: storageKey,
                inOrg: (work) => withOrgContext(sql, userId, orgId, work),
                recordUsage: (record) => recordUsage(sql, { ...record, orgId }),
              });
            }
          }
          // No key is not an error either. A malformed request, a script in
          // another org, a row with no stored file — all of those are the
          // HANDLER's to report, with the status and message it already has.
        }

        const { reply: deferred, dispatch } = deferredReply();
        const returned = await withOrgContext(sql, userId, orgId, async (tx, membership) => {
          /*
           * A TEAM MEMBER OPENS THEIR SECTIONS AND NOTHING ELSE (sir's 14 December Team management, 0209). Every
           * admin route asks the database, by the route's own pattern, before it runs; only a team member is ever
           * refused here, and only the gate opens the CMS functions to them.
           */
          const route = request.routeOptions.url ?? '';
          if (route.startsWith('/v1/admin/')) {
            const [gate] = await tx<{ refusal: string | null }[]>`select app.cms_route_gate(${route}) as refusal`;
            if (gate !== undefined && gate.refusal !== null) return deferred.code(403).send({ error: gate.refusal });
          }
          /*
           * READ-ONLY (Update 5, Prompts 11 and 16). A studio that is closing,
           * or that the platform team made read-only, refuses every write
           * except billing, the person's own account, administration and
           * asking for help — here, once, rather than in each route. Reads and
           * exports are never refused, and nothing is deleted. A studio without
           * a paid plan is not read-only: it is on Starter (billing/state.ts).
           */
          if (isWrite(request.method) && !writeAllowedWhenReadOnly(request.routeOptions.url ?? '')) {
            const refused = await readOnlyRefusal(tx);
            if (refused !== null) return deferred.code(402).send(refused);
          }
          return handler({
            tx, membership, request, reply: deferred,
            bytes: preloaded, bytesUnreadable: unreadable, prepared,
            // Bound to the POOL, not to `tx` — a receipt must survive the
            // rollback of the work it paid for.
            recordUsage: (record) => recordUsage(sql, { ...record, orgId: membership.orgId }),
          });
        });

        // COMMITTED. Only now may the client learn anything, because only now
        // is what it learns readable by its next request.
        if (!dispatch.sent) return returned;
        for (const [key, value] of dispatch.headers) reply.header(key, value);
        return reply.code(dispatch.statusCode).send(dispatch.payload);
      } catch (error) {
        if (error instanceof NoMembershipError) {
          // 403 — identity established, no membership in the claimed org. The
          // body says nothing about whether the org exists.
          return reply.code(403).send({ error: 'forbidden' });
        }
        if (isArchivedRefusal(error)) {
          // 0133: a write to an archived production, refused by the database in whichever table it touched.
          return reply.code(409).send({ error: ARCHIVED_SENTENCE });
        }
        if (isReferenceRefusal(error)) {
          // 0227: a mood board or Image workspace picture, refused by the database on whichever portal table it reached.
          return reply.code(409).send({ error: REFERENCE_ONLY_SENTENCE, code: 'reference_only' });
        }
        if (error instanceof ParseFailure) {
          // The transaction has already rolled back by the time we get here —
          // that is the point. Nothing the failed parse inserted survives, and
          // the HTTP mapping happens on the way out.
          return renderParseFailure(error, reply);
        }
        if (isMissingOrgContext(error)) {
          // Should be unreachable from inside orgRoute — the context is set on
          // the first statement of the transaction. If it ever fires, the
          // mechanism is broken and that is a 500, loudly, not a silent empty
          // list.
          request.log.error({ err: error }, 'query ran without an org context');
          return reply.code(500).send({ error: 'org context missing' });
        }
        {
          // Rolled back already: a refusal the REQUEST caused (a race, a malformed id, a CHECK) is a 4xx, not a 500.
          const refused = dbRefusal(error);
          if (refused !== null) {
            request.log.warn({ err: error }, 'database refused the request');
            return reply.code(refused.status).send(refused.body);
          }
        }
        throw error;
      }
    };

  /**
   * The workshop's counterpart of `orgRoute` (Update 3, Prompt 4b): every
   * /v1/tailor/* handler runs inside `withWorkshopContext` — the org, then the
   * workshop, then its live link — and, as with orgRoute, nothing reaches the
   * client until the transaction has committed. A revoked link or a retired
   * workshop is a 401 on the very next request, not when the token runs out.
   */
  const workshopRoute: WorkshopRouteWrapper = (handler) =>
    async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
      const workshop = request.workshop;
      if (workshop === undefined) return reply.code(401).send({ error: 'unauthenticated' });
      try {
        const { reply: deferred, dispatch } = deferredReply();
        const returned = await withWorkshopContext(sql, workshop, (tx, w) =>
          handler({ tx, workshop: w, request, reply: deferred }));
        if (!dispatch.sent) return returned;
        for (const [key, value] of dispatch.headers) reply.header(key, value);
        return reply.code(dispatch.statusCode).send(dispatch.payload);
      } catch (error) {
        if (error instanceof WorkshopLinkClosedError) return reply.code(401).send({ error: 'unauthenticated' });
        if (isMissingOrgContext(error)) {
          request.log.error({ err: error }, 'query ran without an org context');
          return reply.code(500).send({ error: 'org context missing' });
        }
        {
          const refused = dbRefusal(error);
          if (refused !== null) {
            request.log.warn({ err: error }, 'database refused the request');
            return reply.code(refused.status).send(refused.body);
          }
        }
        throw error;
      }
    };

  registerProjects(app, orgRoute);
  // What the chrome reads: the signed-in user and the sidebar's counts.
  registerNav(app, orgRoute);
  // PROPOSAL — 0074. The production-house entity and the content-type vocabulary.
  registerProductionHouses(app, orgRoute);
  registerSettings(app, orgRoute);
  /*
   * THE LOGIN IS REGISTERED OUTSIDE `orgRoute`, and it is the only route that
   * is. It has no org because it is what produces one, and it has no
   * transaction because it reads nothing — see routes/auth.ts.
   */
  {
    const throttleConfig = options.throttle ?? { trustedProxyHops: undefined };
    registerAuth(app, {
      config: options.auth ?? null,
      jwtSecret: options.jwtSecret,
      sql,
      sessions,
      // Sign-up, verify, forgot, reset and refresh: per-source backoff, and a platform-sized cap across sources.
      accountThrottle: new LoginThrottle(throttleConfig, 120),
      publicUrl: options.publicUrl ?? 'http://localhost:3000',
      demoMode: options.demoMode === true,
      log: (message) => app.log.info(message),
      // Accounts mean many people signing in; the per-source backoff is what stops guessing at one of them.
      throttle: new LoginThrottle(throttleConfig, 60),
      throttleConfig,
      // One setting decides both: if we do not know who is in front of us, we
      // believe neither their x-forwarded-for nor their x-forwarded-proto.
      trustProxy: throttleConfig.trustedProxyHops !== undefined
        && throttleConfig.trustedProxyHops > 0,
      ...(options.now === undefined ? {} : { now: options.now }),
    });
  }

  registerScripts(app, orgRoute, storage);
  // The Tailor Network's profile, orders, reviews and libraries (prototype parity).
  registerTailorNetwork(app, orgRoute, storage);
  registerTailorNetwork2(app, orgRoute, storage);
  // PROPOSAL — preview25's Tailor Network: every send is a request (Update 3, Prompt 3b). Migrations 0111–0114.
  registerTailorRequests(app, orgRoute, storage);
  registerTailorSends(app, orgRoute, storage);
  /*
   * PROPOSAL — the workshop's own desk (Update 3, Prompt 4b, D8 = A). Migrations
   * 0115–0117. The access links are a member's routes; the way in is the one
   * unauthenticated path that queries, behind its own throttle with the login's
   * configuration; the desk runs as the workshop.
   */
  registerVendorAccess(app, orgRoute);
  {
    const throttleConfig = options.throttle ?? { trustedProxyHops: undefined };
    registerTailorEnter(app, {
      enter: (orgId, secret) => enterByLink(sql, orgId, secret),
      jwtSecret: options.jwtSecret,
      throttle: new LoginThrottle(throttleConfig),
      throttleConfig,
      trustProxy: throttleConfig.trustedProxyHops !== undefined && throttleConfig.trustedProxyHops > 0,
      ...(options.now === undefined ? {} : { now: options.now }),
    });
  }
  {
    /*
     * preview36 completion (D34, migration 0137): a tailor's own account keeps the desk a studio's link opens,
     * once, and its sign-in opens it afterwards. Keeping one takes a link's secret, so it has its own throttle
     * with the login's configuration, as the way in above does.
     */
    const throttleConfig = options.throttle ?? { trustedProxyHops: undefined };
    registerWorkshopAccount(app, {
      claim: (userId, orgId, secret) => claimDesk(sql, userId, orgId, secret),
      desks: (userId) => desksOf(sql, userId),
      touch: (desk) => touchLink(sql, desk),
      requests: (desk) => requestsOf(sql, desk),
      persona: async (userId) => (await sql<{ persona: string | null }[]>`select persona from app.auth_me(${userId}::uuid)`)[0]?.persona ?? null,
      jwtSecret: options.jwtSecret,
      throttle: new LoginThrottle(throttleConfig),
      throttleConfig,
      trustProxy: throttleConfig.trustedProxyHops !== undefined && throttleConfig.trustedProxyHops > 0,
      ...(options.now === undefined ? {} : { now: options.now }),
    });
  }
  registerTailorDesk(app, workshopRoute, storage);
  registerDesignerHome(app, orgRoute, storage);

  registerCloset(app, orgRoute);
  registerBilling(app, orgRoute);
  registerBillingForms(app, orgRoute, storage);
  // Sir's 7 December Operations (0176): his Inventory sheet and his Billing & Expenses app.
  registerCatalogue(app, orgRoute);
  registerLedger(app, orgRoute);
  registerLedgerMail(app, orgRoute, options.mail != null);
  registerLedgerPayments(app, orgRoute);
  registerLedgerNotes(app, orgRoute);
  registerCharacterProfiles(app, orgRoute, storage);
  registerStudents(app, orgRoute, storage);
  // Sir's 10 December "Register as Student": a student's registration with their studio, and its approval (0191).
  registerStudentRegistrations(app, orgRoute, storage, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  registerStudentInvites(app, orgRoute, sql, { publicUrl: options.publicUrl ?? 'http://localhost:3000', jwtSecret: options.jwtSecret, ...(options.now === undefined ? {} : { now: options.now }) });
  // 0191 · the studio switcher: every studio the person belongs to, and a session in one of them. The proxy rule is
  // the sign-in's (registerAuth below): no trusted hops, no believed x-forwarded-proto.
  registerStudios(app, orgRoute, sql, {
    jwtSecret: options.jwtSecret, sessions,
    trustProxy: options.throttle?.trustedProxyHops !== undefined && options.throttle.trustedProxyHops > 0,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  // The students section as preview36 draws it: an assignment's draft, its parsed scenes and the costume plan (0139).
  registerAssignmentDrafts(app, orgRoute);
  registerTalentMarket(app, orgRoute, storage);
  registerSections(app, orgRoute, storage);
  // PROPOSAL — the one delete path, with its audit row. Migration 0078.
  registerScriptDelete(app, orgRoute, storage);
  registerCharacters(app, orgRoute);
  // PROPOSAL — wardrobe spend. docs/wardrobe-spend.md, migration 0071.
  registerSpend(app, orgRoute);
  // PROPOSAL — the tailor network. Migration 0072.
  registerVendors(app, orgRoute);
  registerVendorMaterials(app, orgRoute);
  // PROPOSAL — actors and families: sizes that outlive one production. Migration 0091.
  registerPerformers(app, orgRoute);
  // PROPOSAL — the body, reached from a person: Update 5, Prompt 14, migration 0131.
  registerBody(app, orgRoute);
  // PROPOSAL — the budget plan: line items per costume, buffers, a lock. Migration 0092.
  registerBudgetPlan(app, orgRoute);
  registerBudgetOverview(app, orgRoute);
  registerBudgetWorkspace(app, orgRoute);
  registerHouseDirectory(app, orgRoute);
  registerSizeUniverseCharts(app, orgRoute);
  registerStudioCharacters(app, orgRoute, storage);
  registerCharacterTabs(app, orgRoute, storage);
  registerComponentReferences(app, orgRoute, storage);
  // Write Your Own Scenes (0154): written scenes, sent to Scene Studio through the parser.
  registerWrittenScenes(app, orgRoute, storage);
  registerCostumes(app, orgRoute, storage);
  registerMeasurementSpecs(app, orgRoute, storage);
  registerMoodboards(app, orgRoute, storage);
  // 0234: pictures drawn from a board's notes, under aiImages and aiBoardImages.
  registerMoodboardGenerations(app, orgRoute, storage);
  registerStudyBoards(app, orgRoute, storage);
  const pinterest = options.pinterest ?? { config: null, missing: [] };
  const developing = process.env['NODE_ENV'] !== 'production';
  registerMoodboardImports(app, orgRoute, storage, {
    config: options.moodboards ?? readMoodboardConfig({}),
    ...options.moodboardImports,
    extraCapabilities: {
      pinterestConnect: pinterest.config !== null,
      stockSearch: (options.stock ?? null) !== null,
      ...(developing && pinterest.config === null ? { pinterestMissing: pinterest.missing } : {}),
    },
  });
  registerPinterest(app, orgRoute, storage, { pinterest: pinterest.config, moodboards: options.moodboards ?? readMoodboardConfig({}) });
  // Sir's Pinterest mood board (0193): a Pinterest board imported page by page, his plan sheet, his generated images.
  registerPinterestBoards(app, orgRoute, storage, { pinterest: pinterest.config, moodboards: options.moodboards ?? readMoodboardConfig({}) });
  registerStock(app, orgRoute, storage, { stock: options.stock ?? null, moodboards: options.moodboards ?? readMoodboardConfig({}) });
  registerMoodboardStudio(app, orgRoute);
  registerMoodboardEdits(app, orgRoute, storage, {
    config: options.moodboards ?? readMoodboardConfig({}),
    ...options.moodboardEdits,
  });
  registerMoodboardComments(app, orgRoute);
  registerMerchandise(app, orgRoute, storage);
  registerDesignRequests(app, orgRoute, storage);
  registerFiles(app, orgRoute, storage);
  registerMail(app, orgRoute, options.mail != null);
  registerSchedules(app, orgRoute, options.mail != null);
  // The teacher's Scene Research — the brain of Content Studio (3 December 2026).
  registerSceneResearch(app, orgRoute, storage);
  const events = options.redisUrl === undefined || options.redisUrl === '' ? null : createEventBus(options.redisUrl);
  if (events !== null) {
    app.decorate('events', events);
    app.addHook('onClose', async () => { await events.close(); });
  }
  registerEvents(app, sql, events);
  // Update 5, Prompt 15e: the activity feeds, and their live event once a change has committed.
  registerActivity(app, orgRoute, events);
  // 0245 · "what did someone do?" in the chat, read by code from the same log, for those who may read it.
  registerAssistantPeople(app, orgRoute);
  // Update 5, Prompt 7: the Discussion room, the bell, care, freelancer messages, proposal send.
  registerDiscussion(app, orgRoute, events, options.publicUrl ?? 'http://localhost:3000');
  // The teacher's Made to Measure design (26 November 2026, 0141): client profiles and references, and reference boards.
  // A pin.it link pasted anywhere a Pinterest link is kept is followed through the link importer's guarded GET.
  const followShortLink: ShortLinkResolver = options.pinterestShortLinks
    ?? ((code) => resolveShortLink(code, defaultNetDeps((options.moodboards ?? readMoodboardConfig({})).fetchTestOrigin)));
  registerMadeToMeasure(app, orgRoute, followShortLink);
  registerReferencePictures(app, orgRoute, followShortLink);
  // The teacher's Measurement Library (27 November 2026, 0142): size profiles, project sets, the size chart, the training video.
  registerMeasurementLibrary(app, orgRoute);
  registerCommunity(app, orgRoute, storage);
  // 0177 · sir's 7 December People pages: who is active now, the Global forum, the tailor directory, crew requirements.
  registerPeopleStudio(app, orgRoute, storage);
  registerMessaging(app, orgRoute, events, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  // 0152 · the teacher's Consult us, and a person's own call requests; 0153 · his Notepad.
  registerConsult(app, orgRoute, storage);
  registerNotes(app, orgRoute);
  // 0160 · the teacher's 4 December "Plan a collection for movie" (My Space).
  registerCollectionPlans(app, orgRoute);
  // 0162 · the teacher's 4 December "My selected movie merchandise".
  registerMerchandisePicks(app, orgRoute);
  // Designer Home's Create section, after the event bus: sending a tech pack tells somebody (preview36 completion).
  registerDesignerCreate(app, orgRoute, storage, { events, publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  // Update 5, Prompt 12: the care details (for every page, signed out, and for administrators) and the platform's training videos.
  registerCareSettings(app, orgRoute, sql);
  registerTrainingVideos(app, orgRoute, storage, { ffprobePath: options.ffprobePath ?? ((process.env['FFPROBE_PATH'] ?? '').trim() || 'ffprobe') });
  registerPortals(app, orgRoute, events, options.publicUrl ?? 'http://localhost:3000');
  // 0233 · the breakdown as a document, sent to the director for approval (sir, 18 December 2026).
  registerBreakdownApprovals(app, orgRoute, events, options.publicUrl ?? 'http://localhost:3000', sql);
  // preview36 completion: Designer House's team hierarchy counts (studio members only).
  registerDesignerHouse(app, orgRoute);
  // preview36 completion: the productions a person is on, so a guest's pages can name theirs.
  registerPortalProductions(app, orgRoute);
  // preview36 completion: one production as its production house reads it — team, scenes, characters, script.
  registerPortalHouse(app, orgRoute, storage);
  registerPublicBoards(app, orgRoute, storage);
  registerImports(app, orgRoute);
  registerProductionRecords(app, orgRoute, storage);
  registerKnowledge(app, orgRoute, storage);
  registerInvitations(app, orgRoute, sql, { publicUrl: options.publicUrl ?? 'http://localhost:3000', jwtSecret: options.jwtSecret, ...(options.now === undefined ? {} : { now: options.now }) });
  registerOperationsPeople(app, orgRoute, storage);
  // Update 5, Prompt 10: research answers from the team's library, and the monthly AI budget.
  /* The research box (sir's 30 November file): attachments, books, a YouTube link and the web, through the link importer's guarded GET. */
  const researchDeps = {
    web: options.webSearch === undefined ? readWebSearchConfig(process.env) : options.webSearch,
    net: defaultNetDeps((options.moodboards ?? readMoodboardConfig({})).fetchTestOrigin),
  };
  registerResearch(app, orgRoute, researchDeps);
  // Sir's 16 December Fashion Law Library (0229): the library, asking it, a person's drafts and pictures, and review requests.
  registerFashionLaw(app, orgRoute, storage, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  registerResearchDocuments(app, orgRoute, storage, researchDeps);
  // Update 5, Prompt 13a: research saved into the knowledge base, tagged to pages and productions.
  registerResearchTags(app, orgRoute);
  // Update 5, Prompt 13: read-only proposal aggregates (the picker; the proposal's own figures).
  registerProposalReads(app, orgRoute);
  registerProposalFigures(app, orgRoute);
  // Sir's 7 December Send proposal: the edited document (0182).
  registerProposalEditor(app, orgRoute);
  // Sir's 7 December Leads (0185): a studio's own pipeline, from first contact to a signed job.
  registerPipelineLeads(app, orgRoute);
  registerWishList(app, orgRoute);
  registerMou(app, orgRoute, { events, publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  // Update 5, Prompt 13c: the Scripts tab's shelf — every production with its scripts.
  registerScriptShelf(app, orgRoute);
  // Update 5, Prompt 13f: Size Universe — every character's recorded sizes.
  registerSizeUniverse(app, orgRoute);
  // Update 5, Prompt 10: the Costume AI helper, answering from the app's guides.
  registerAsk(app, orgRoute);
  // Sir's 20 December point: answers read aloud in a natural voice, behind aiVoice (0240).
  registerSpeech(app, orgRoute);
  // The client's 22 December point: the admin sees which voice reads aloud and why, and can test it.
  registerVoiceAdmin(app, orgRoute);
  // Sir's 7 December Video Analysis (0183): saved analyses, the model's three runs, and transcripts to import.
  registerVideoAnalyses(app, orgRoute, storage);
  registerVideoAnalysisCuration(app, orgRoute, storage);
  // Update 5, Prompt 10: a picture drawn from an Image workspace brief.
  registerImageGenerations(app, orgRoute, storage);
  // preview36 completion: the AI hairstyle generator, through the same image generation and monthly allowance.
  registerHairstyles(app, orgRoute, storage);
  // Sir's 10 December Look studio (0189): prompts per look, the look drawn from one, a try-on, and the folder of looks.
  registerLookStudio(app, orgRoute, storage);
  // Update 5, Prompt 10: automatic transcription of uploaded videos, run after the request that queues it.
  {
    const config = options.transcription ?? readTranscribeConfig(process.env);
    const runner = createTranscriptionRunner({ sql, storage, events, config, log: (line) => app.log.warn(line) });
    app.decorate('transcriptionRunner', runner);
    app.addHook('onClose', async () => { await runner.stop(); });
    registerTranscription(app, orgRoute, runner, config);
  }
  // Update 5, Prompt 10: stock pictures from Pexels and Freepik for the Image workspace, kept with their licence.
  registerStockPictures(app, orgRoute, storage, {
    stock: options.stock ?? null, freepik: options.freepik ?? null, moodboards: options.moodboards ?? readMoodboardConfig({}),
  });
  // Preview36 completion: Courier Partners' Shiprocket connection — each studio's own account, its bookings and tracking updates.
  registerShiprocket(app, orgRoute, sql, { config: options.shiprocket ?? null, publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  // Update 5, Prompt 11: plans, payments through Razorpay, GST invoices, and the limits a plan holds.
  {
    const clock = options.now;
    registerPlans(app, orgRoute, storage, sql, { razorpay: options.razorpay ?? null, publicUrl: options.publicUrl ?? 'http://localhost:3000', ...(clock === undefined ? {} : { now: () => new Date(clock()) }) });
  }
  // 0192: the credit wallet, add-ons, one-off Razorpay payments (the Shop, the Marketplace, rentals), and sir's Billing & plans and Payouts.
  registerPayments(app, orgRoute, storage, { razorpay: options.razorpay ?? null });
  // Update 5, Prompt 11: organisations' plans and the platform's settings, for its administrators; the public policies.
  registerAdminPlans(app, orgRoute, sql);
  // Update 5, Prompt 16: the platform console, the feature switches and the announcement.
  registerAdminConsole(app, orgRoute, sql, { sessions, ...(options.now === undefined ? {} : { now: () => new Date((options.now as () => number)()) }) });
  // Sir's 7 December admin panel (docs/cms.md): its foundation, then one route file per group of his pages.
  registerCms(app, orgRoute, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  registerMeCms(app, orgRoute, storage);
  registerCmsMessaging(app, orgRoute);
  registerCmsPeople(app, orgRoute, { publicUrl: options.publicUrl ?? 'http://localhost:3000', sessions, storage });
  registerCmsContent(app, orgRoute, storage);
  registerCmsCommerce(app, orgRoute, { razorpay: options.razorpay ?? null, storage });
  // Sir's 7 December Studio, commerce (0178): the Marketplace's bookings, My Library, Share to team, the Shop's sellers.
  registerCommerceStudio(app, orgRoute, { storage, events, publicUrl: options.publicUrl ?? 'http://localhost:3000', razorpay: options.razorpay ?? null });
  // Sir's 7 December Design customizations and styling (0180): the shop, the productions it is made for, saved designs.
  registerDesignCustomizations(app, orgRoute, storage);
  registerCmsSite(app, orgRoute, sql, { storage });
  // 0244 · saved chats, a visitor's files and the page's own text, for both question routes below. The member a
  // request's session names, for this app's own corner: verified here as every token is, or none (a visitor).
  const chatMember = async (request: FastifyRequest): Promise<string | null> => {
    if (request.headers.authorization === undefined) return null;
    try {
      const payload = await request.jwtVerify<TokenPayload>();
      if (payload.kind === 'vendor' || typeof payload.sub !== 'string' || !isUuid(payload.sub)) return null;
      if (payload.sid !== undefined && (typeof payload.sid !== 'string' || !isUuid(payload.sid) || !(await sessions.alive(payload.sid)))) return null;
      return payload.sub.toLowerCase();
    } catch {
      return null;
    }
  };
  const assistantChats = createAssistantChats({ sql, storage, member: chatMember, log: (line) => app.log.warn(line) });
  // Sir's costume assistant, version 1 (0232): the chat corner for anyone, and his admin tabs.
  registerAssistant(app, orgRoute, sql, { throttle: options.throttle ?? { trustedProxyHops: undefined }, publicUrl: options.publicUrl ?? 'http://localhost:3000', jwtSecret: options.jwtSecret, chats: assistantChats });
  // 0242 · the same assistant for other websites: his Websites tab, and the public API a website's page or server calls.
  registerAssistantSites(app, orgRoute, sql, {
    throttle: options.throttle ?? { trustedProxyHops: undefined }, publicUrl: options.publicUrl ?? 'http://localhost:3000',
    net: defaultNetDeps((options.moodboards ?? readMoodboardConfig({})).fetchTestOrigin), jwtSecret: options.jwtSecret,
    chats: assistantChats,
  });
  registerAssistantChats(app, orgRoute, sql, {
    chats: assistantChats, storage, member: chatMember, publicUrl: options.publicUrl ?? 'http://localhost:3000',
    throttle: options.throttle ?? { trustedProxyHops: undefined },
  });
  // Its pictures on notes (0235), for his Add data tab; the chat route sends them with the answers that quote a note.
  registerAssistantMedia(app, orgRoute);
  // The human assistant (0243): her settings, read by the chat corner for anyone, and her tab in the assistant's admin.
  registerHumanAssistant(app, orgRoute, sql);
  // Sir's 14 December additions: Scripts, Registrations, an order's tax invoice, Subscriptions, Team management.
  registerCmsScripts(app, orgRoute, { storage });
  registerCmsRegistrations(app, orgRoute);
  registerCmsInvoices(app, orgRoute);
  registerCmsSubscriptions(app, orgRoute);
  registerCmsTeam(app, orgRoute, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  registerCmsCatalog(app, orgRoute);
  registerCmsInfluencers(app, orgRoute, storage);
  // Sir's 14 December Marketing (0215): campaigns, audiences, templates, welcome emails and the unsubscribe link.
  registerCmsMarketing(app, orgRoute, sql, { publicUrl: options.publicUrl ?? 'http://localhost:3000' });
  registerCmsPageCards(app, orgRoute, sql);
  registerCmsPageDesigner(app, orgRoute);
  registerCmsLive(app, orgRoute);
  // Update 5, Prompt 16a: the studio's control room.
  const presence = presenceFrom(options.environment ?? process.env, {
    mail: options.mail != null, razorpay: options.razorpay != null, stock: (options.stock ?? null) !== null,
    freepik: (options.freepik ?? null) !== null, redis: options.redisUrl !== undefined && options.redisUrl !== '',
  });
  // Sir's overview and system pages (0172, 0173): they read the same presence the control room reads.
  registerCmsSystem(app, orgRoute, { storage, presence, backupAtUtc: (options.environment ?? process.env)['BACKUP_AT_UTC'] ?? null });
  registerOrgConsole(app, orgRoute, {
    sessions, publicUrl: options.publicUrl ?? 'http://localhost:3000', presence,
    ...(options.now === undefined ? {} : { now: () => new Date((options.now as () => number)()) }),
  });
  // Update 5, Prompt 16c/d: export everything, and closing a studio.
  {
    const clock = options.now === undefined ? undefined : () => new Date((options.now as () => number)());
    const jobs = createOrgJobs({
      sql, storage, publicUrl: options.publicUrl ?? 'http://localhost:3000', log: (line) => app.log.warn(line),
      ...(clock === undefined ? {} : { now: clock }),
      intervals: options.schedules === undefined ? undefined : { exportsMs: options.schedules.exportsMs, closuresMs: options.schedules.closuresMs },
    });
    app.decorate('orgJobs', jobs);
    app.addHook('onClose', async () => { await jobs.stop(); });
    registerOrgData(app, orgRoute, storage, {
      jobs, razorpay: options.razorpay ?? null, publicUrl: options.publicUrl ?? 'http://localhost:3000',
      ...(clock === undefined ? {} : { now: clock }),
    });
    // Update 5, Prompt 16f: health, watched; GET /healthz answers from the same rows plus a live ping.
    const health = createHealthRunner({
      sql, storage, presence, redisUrl: options.redisUrl ?? null, mail: options.mail ?? null, razorpay: options.razorpay ?? null,
      env: options.environment ?? process.env, endpoints: options.healthEndpoints, log: (line) => app.log.warn(line),
      intervalMs: options.schedules?.healthMs, ...(clock === undefined ? {} : { now: clock }),
    });
    app.decorate('healthRunner', health);
    app.addHook('onClose', async () => { await health.stop(); });
    app.get('/healthz', async (_request, reply) => {
      const answer = await healthz(sql);
      return reply.code(answer.status).header('cache-control', 'no-store').send(answer.body);
    });
  }
  // Update 5, Prompt 15a: one read for any record, by kind and identity.
  registerEntities(app, orgRoute);
  // Update 5, Prompt 15b: the Connected rails of the eight hub pages.
  registerConnections(app, orgRoute);
  // Update 5, Prompt 15c: search everything, and recent items.
  registerSearch(app, orgRoute);
  // Update 5, Prompt 15d: what is waiting for you, computed on every read.
  // Update 5, Prompt 15f: the next step, computed from the record.
  registerNextStep(app, orgRoute);
  // Update 5, Prompt 15i: what points at something no longer there.
  registerDataHealth(app, orgRoute);
  const needsClock = options.now;
  registerNeedsMe(app, orgRoute, needsClock === undefined ? undefined : () => new Date(needsClock()));
  if (options.mail != null) {
    const worker = startMailWorker({
      sql, config: options.mail, storage,
      ...(options.mailBackoffSeconds === undefined ? {} : { backoffSeconds: options.mailBackoffSeconds }),
      log: (line) => app.log.warn(line),
    });
    app.decorate('mailWorker', worker);
    app.addHook('onClose', async () => { await worker.stop(); });
  }

  return app;
}

/** The one sentence every write to an archived production gets (0133's trigger raises it). */
export const ARCHIVED_SENTENCE = 'This production is archived — restore it to change it.';

/** True when the database refused a write because its production is archived (0133, `production_archived`). */
export function isArchivedRefusal(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: string; constraint_name?: string };
    if (pg.code === '55000' && pg.constraint_name === 'production_archived') return true;
  }
  return false;
}

export const REFERENCE_ONLY_SENTENCE = 'This picture has been on a mood board or in the Image workspace. Those pictures are for reference only and cannot be published on the portal.';

/** True when the database refused a picture on a portal table because it is reference-only (0227, `reference_only_picture`). */
export function isReferenceRefusal(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: string; constraint_name?: string };
    if (pg.code === '55000' && pg.constraint_name === 'reference_only_picture') return true;
  }
  return false;
}

/** Shape check only. A syntactically valid uuid still has to survive RLS. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export type OrgRouteWrapper = (handler: OrgHandler, options?: OrgRouteOptions) =>
  (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

/** A /v1/tailor/* handler: the workshop's transaction and the workshop, never a membership (Prompt 4b). */
export type WorkshopHandler = (args: {
  tx: OrgTx;
  workshop: Workshop;
  request: FastifyRequest;
  reply: DeferredReply;
}) => Promise<unknown>;

export type WorkshopRouteWrapper = (handler: WorkshopHandler) =>
  (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
