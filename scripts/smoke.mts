/**
 * IS IT UP? — answered by CONTENT, never by status.
 *
 *     pnpm smoke                    check every page against the newest draft
 *     pnpm smoke --script <id>      pin it to one draft
 *     pnpm smoke --web  <url>       default http://localhost:3000
 *     pnpm smoke --api  <url>       default http://localhost:3001
 *
 * ── WHY A 200 IS NOT AN ANSWER ──
 *
 * Every failure state in this frontend is a rendered state, on purpose:
 * NO SCRIPT LOADED, API UNREACHABLE, the three NoBreakdown gaps. That is the
 * right design — a blank page tells a costume director nothing — and it has
 * one consequence nobody had drawn out.
 *
 * A PAGE THAT RENDERS ITS FAILURE RETURNS 200. It has to; it rendered.
 *
 * So `curl -o /dev/null -w %{http_code}` returns 200 whether the summary shows
 * 84 scenes or the words "no script loaded", and those are the two cases the
 * check exists to tell apart. That is exactly what happened: /summary was
 * 500ing inside the API, the page caught it, rendered an empty state, and
 * answered 200 — and "it's up" was reported off the status line.
 *
 * ── WHAT THIS DOES INSTEAD ──
 *
 * It asks the API for a value, then requires that value to APPEAR IN THE HTML
 * the page served. Two independent paths to one number: the API's own
 * arithmetic, and whatever the page did with it. Agreement is evidence.
 *
 * The expected values are READ, not written here. A hardcoded `84` would pass
 * against a database that no longer holds that script, which is the fixture
 * problem one level up — and it would need editing every time the corpus
 * moves, which is how a check becomes a thing people delete.
 *
 * ── WHAT IT DELIBERATELY DOES NOT DO ──
 *
 * It does not run a browser and it does not execute the page's JavaScript. It
 * reads server-rendered HTML. That covers the server components, which is
 * where the failure it exists for lives, and it means the check runs in a
 * second with no dependencies. A client-only regression needs Playwright, and
 * this does not pretend otherwise — see the `client-rendered` note it prints.
 *
 * Read-only. It writes nothing and it opens no transaction.
 */

interface Args {
  web: string;
  api: string;
  script: string | null;
}

function parseArgs(argv: string[]): Args {
  const at = (flag: string): string | null => {
    const i = argv.indexOf(flag);
    return i === -1 ? null : (argv[i + 1] ?? null);
  };
  return {
    web: at('--web') ?? 'http://localhost:3000',
    api: at('--api') ?? 'http://localhost:3001',
    script: at('--script'),
  };
}

const args = parseArgs(process.argv.slice(2));

const GREEN = '[32m';
const RED = '[31m';
const DIM = '[2m';
const OFF = '[0m';

interface Check {
  page: string;
  /** What was required to appear, in words a reader can check. */
  expected: string;
  ok: boolean;
  detail: string;
}

const checks: Check[] = [];
let fatal: string | null = null;

function record(page: string, expected: string, ok: boolean, detail: string): void {
  checks.push({ page, expected, ok, detail });
}

/**
 * Strip tags and decode the few entities that break a substring match.
 *
 * A count rendered as `<b>84</b> scenes` does not contain the string
 * "84 scenes" until the markup is gone, and matching against raw HTML would
 * make the check pass or fail on where somebody put a span.
 */
function text(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cookies from the dev-login, so the pages render as a signed-in user. */
async function devLogin(): Promise<string> {
  const response = await fetch(`${args.web}/api/dev-login`, { method: 'POST' });
  if (!response.ok) {
    throw new Error(
      `dev-login returned ${response.status}. The web app is up but will not issue a session, `
      + 'so every page below would render NOT SIGNED IN and every check would fail for one '
      + 'reason rather than the reasons it is testing.',
    );
  }
  const jar = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (jar === '') throw new Error('dev-login set no cookies.');
  return jar;
}

async function page(path: string, jar: string): Promise<{ status: number; body: string }> {
  const response = await fetch(`${args.web}${path}`, {
    headers: { cookie: jar },
    redirect: 'manual',
  });
  return { status: response.status, body: await response.text() };
}

try {
  /*
   * ── THE API'S OWN HEALTH FIRST ──
   *
   * Not because a 200 here proves anything, but because /health now reports
   * migration drift, and a drifted API explains every content failure below at
   * once. Diagnosing them one page at a time when the cause is shared is the
   * turn this whole exercise came out of.
   */
  const health = await fetch(`${args.api}/health`);
  const healthBody = await health.text();
  if (health.status === 503 && healthBody.includes('migration_drift')) {
    fatal = `The API reports MIGRATION DRIFT. Every page below would fail for that one `
      + `reason.\n\n${(JSON.parse(healthBody) as { detail?: string }).detail ?? healthBody}`;
    throw new Error('drift');
  }
  if (!health.ok) {
    fatal = `GET ${args.api}/health returned ${health.status}. Start the API.`;
    throw new Error('health');
  }

  const jar = await devLogin();

  // WHICH DRAFT, and what is true about it — read from the API, never assumed.
  const draftsResponse = await fetch(`${args.web}/api/drafts`, { headers: { cookie: jar } });
  if (!draftsResponse.ok) {
    fatal = `GET /api/drafts returned ${draftsResponse.status}.`;
    throw new Error('drafts');
  }
  const drafts = ((await draftsResponse.json()) as {
    scripts?: { id: string; filename: string | null; sceneCount: number | null }[];
  }).scripts ?? [];

  if (drafts.length === 0) {
    fatal = 'No scripts in this project. Every page would correctly render an empty state, '
      + 'and this check cannot tell a correct empty state from a broken one with nothing '
      + 'to compare against. Upload a script first: `pnpm dev` does it.';
    throw new Error('empty');
  }

  const draft = drafts.find((d) => d.id === args.script) ?? drafts[0];
  if (draft === undefined) {
    fatal = args.script === null ? 'No draft.' : `No draft with id ${args.script}.`;
    throw new Error('draft');
  }
  const q = `?script=${draft.id}`;

  const sceneCount = draft.sceneCount;
  if (sceneCount === null || sceneCount === 0) {
    fatal = `The chosen draft reports ${sceneCount === null ? 'no' : 'zero'} scenes, so there `
      + 'is no known value to look for. Pass --script <id> to pick an analysed one.';
    throw new Error('unanalysed');
  }

  process.stdout.write(
    `${DIM}checking against draft ${draft.id} — ${sceneCount} scenes${OFF}\n\n`,
  );

  // ── /summary: the scene count must APPEAR, and the empty state must not ──
  {
    const got = await page(`/summary${q}`, jar);
    const body = text(got.body);
    const hasCount = body.includes(String(sceneCount));
    const hasEmpty = /no script loaded|no script yet|upload a script/i.test(body);
    record(
      '/summary', `the scene count ${sceneCount} appears`,
      got.status === 200 && hasCount && !hasEmpty,
      got.status !== 200 ? `HTTP ${got.status}`
        : hasEmpty ? 'rendered an EMPTY STATE — this is the 200 that lies'
          : hasCount ? `found ${sceneCount}` : `${sceneCount} is nowhere on the page`,
    );
  }

  // ── /scene: the contact sheet must carry scene cards ──
  {
    const got = await page(`/scene${q}`, jar);
    const cards = (got.body.match(/data-testid="scene-card"/g) ?? []).length;
    const hasEmpty = /no script loaded|api unreachable/i.test(text(got.body));
    record(
      '/scene', 'at least one scene card is rendered',
      got.status === 200 && cards > 0 && !hasEmpty,
      got.status !== 200 ? `HTTP ${got.status}`
        : hasEmpty ? 'rendered an empty state'
          : cards > 0 ? `${cards} card${cards === 1 ? '' : 's'}`
            : 'no scene cards — client-rendered? then this needs Playwright, not curl',
    );
  }

  // ── /cast: the roster count must match the API's ──
  {
    const castResponse = await fetch(`${args.web}/api/scripts/${draft.id}/cast`, {
      headers: { cookie: jar },
    });
    const roster = castResponse.ok
      ? ((await castResponse.json()) as { cast?: unknown[] }).cast ?? []
      : [];
    const got = await page(`/cast${q}`, jar);
    const rows = (got.body.match(/data-testid="cast-row"/g) ?? []).length;
    record(
      '/cast', `all ${roster.length} roster rows are on the page`,
      got.status === 200 && roster.length > 0 && rows === roster.length,
      got.status !== 200 ? `HTTP ${got.status}`
        : roster.length === 0 ? 'the API returned an empty roster'
          : rows === roster.length ? `${rows} rows`
            : `page shows ${rows}, API says ${roster.length}`,
    );
  }

  // ── /costume and /history: the draft's filename must be on the page ──
  for (const path of ['/costume', '/history']) {
    const got = await page(`${path}${q}`, jar);
    const body = text(got.body);
    const name = draft.filename ?? '';
    const named = name !== '' && body.includes(name);
    const hasEmpty = /no script loaded|api unreachable/i.test(body);
    record(
      path, 'the page names the draft it is showing',
      got.status === 200 && named && !hasEmpty,
      got.status !== 200 ? `HTTP ${got.status}`
        : hasEmpty ? 'rendered an empty state'
          : named ? 'named the draft' : 'the draft name is not on the page',
    );
  }
} catch (error) {
  if (fatal === null) {
    fatal = error instanceof Error ? error.message : String(error);
  }
}

// ── report ──────────────────────────────────────────────────────────────────

if (fatal !== null) {
  process.stdout.write(`${RED}NOT UP${OFF}\n\n${fatal}\n`);
  process.exit(1);
}

const width = Math.max(...checks.map((c) => c.page.length));
for (const check of checks) {
  const mark = check.ok ? `${GREEN}ok  ${OFF}` : `${RED}FAIL${OFF}`;
  process.stdout.write(
    `  ${mark} ${check.page.padEnd(width)}  ${check.expected}\n`
    + `       ${' '.repeat(width)}  ${DIM}${check.detail}${OFF}\n`,
  );
}

const failed = checks.filter((c) => !c.ok);
process.stdout.write('\n');
if (failed.length === 0) {
  process.stdout.write(
    `${GREEN}UP${OFF} — ${checks.length} pages served a known value, not just a 200.\n`,
  );
  process.exit(0);
}
process.stdout.write(
  `${RED}NOT UP${OFF} — ${failed.length} of ${checks.length} pages answered 200 `
  + 'without the content they were asked for.\n',
);
process.exit(1);
