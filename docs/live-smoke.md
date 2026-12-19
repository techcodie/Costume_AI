# The live smoke check

`pnpm live-smoke` checks a deployed site by its content, not its status. It
signs in through the site's real password sign-in, opens a fixed list of pages
and the API reads behind them, and requires on each a marker that only real
data produces. Then it signs out. It is read-only, and it is safe to run
against the live site.

It closes gap G10 in `docs/checks.md` §7: after a deploy, only `/sign-in` and
`/health` were checked, and a page that renders its own failure still answers
200 (`scripts/smoke.mts` explains why).

It is not `pnpm smoke`. That one signs in through the development login, which
the live site refuses. Never run `pnpm smoke` against the live site.

## Before you run it

- **Run it from the repository at the deployed commit.** The markers it looks
  for are the ones that commit renders. An older checkout can fail against a
  newer site, or the other way round.
- **The account.** Use a designer account (one with a studio) whose opening
  production has at least one parsed script and at least one mood board.
  Without them, Scene Studio and Mood boards can only show their empty states,
  and an empty state looks the same whether the site is healthy or broken. So
  the check fails on purpose and says the account is the reason.
- **Admin is optional.** If the account is a platform administrator, `/admin`
  must open the console. If it is not, `/admin` must refuse it. Both are
  checks; the line's name tells you which one ran (`admin` or `admin-refused`).

## Usage

```sh
export BASE_URL=https://costumedesigner.live
read -r SMOKE_EMAIL && export SMOKE_EMAIL
read -rs SMOKE_PASSWORD && export SMOKE_PASSWORD
pnpm live-smoke
unset SMOKE_EMAIL SMOKE_PASSWORD
```

- `read -s` keeps the password off the screen and out of the shell's history.
  Never type `SMOKE_PASSWORD=… pnpm live-smoke` on one line: that line is
  saved in the history.
- `BASE_URL` is the site's origin only: no path, no query. It must be
  `https://`. Plain `http://` is accepted only for `localhost`, `127.0.0.1`
  and `[::1]`.
- `pnpm live-smoke --plan` prints the plan below and stops. It sends nothing.

It prints one line per check:

```
ok <name> <ms>ms
FAIL <name> <reason>
```

It exits 0 when every line is `ok`, and 1 otherwise. A check that cannot run
because an earlier one failed prints `FAIL <name> not run: <which one failed>`.
A missing variable prints `FAIL config <what is missing>`.

## The plan, and what each check proves

| # | Check | Request | Passes when | What it proves |
|---|---|---|---|---|
| 1 | `sign-in-page` | `GET /sign-in` | The sign-in form is there with at least one role card (`account-role`, each with its own `data-role`), and not the "could not be reached" note (`account-roles-unread`) | The web app is up and reads the API: the role cards come from the API's `/v1/roles` |
| 2 | `assistant-config` | `GET /api/assistant/config?path=%2F`, with no session | JSON with `on` (true or false), a bot name, at least one lane with an id, `messages` and `opening.text` | The public chat corner's settings read through the web app, signed out |
| 3 | `sign-in` | `POST /api/login` with the email and password | 200, `{ok: true}`, and the session cookie (`costume_token`) set | The real password sign-in works and issues a session |
| 4 | `api-drafts` | `GET /api/drafts` | A `scripts` list with at least one script that has scenes. The check picks one of those by id | The opening production's scripts read |
| 5 | `api-scenes` | `GET /api/scripts/<id>/scenes?limit=200`, every page | A `scenes` list, each scene with an id, and a cursor that ends | That script's scenes read in full |
| 6 | `scene` | `GET /scene?script=<id>` | Scene Studio is `ready`; its count above the contact sheet equals the API's (scenes less the ones a person added); every scene card on the page is one of that script's scenes, by id; no empty, unreachable or signed-out state | Scene Studio rendered that script from the API, not an empty or failed state |
| 7 | `api-projects` | `GET /api/projects` | A `projects` list with at least one production, each with an id | The organisation's productions read |
| 8 | `projects` | `GET /projects` | The productions table's rows (`project-row`, `data-project`) are exactly the API's productions, by id | The projects page rendered every production, and only those |
| 9 | `api-moodboards` | `GET /api/moodboards` | A `moodboards` list with at least one board, each with an id | The opening production's mood boards read |
| 10 | `moodboards` | `GET /moodboards` | The boards drawn (`moodboards-board`, `data-board`) are exactly the API's boards, by id; not the "no boards yet" state | The mood boards page rendered every board, and only those |
| 11 | `admin-access` | `GET /api/admin/cms/me` | 200 with the admin's email and modules, or the 403 every `/v1/admin` route gives a non-admin | The API decides who may open the console |
| 12 | `admin` or `admin-refused` | `GET /admin` | For an admin: the console's frame (`cms-root`) and no refusal. For anyone else: the refusal (`admin-refused`) and no console | The console opens for an administrator and stays closed to everyone else |
| 13 | `sign-out` | `POST /api/account/logout`, then `GET /api/drafts` once more with the old session | 200, `{ok: true}`, and the session cookie cleared; then the old session is refused by the API (401, and not the web's own `no session`, which would mean it was never sent) | The session ended on the server. The web's answer alone cannot show that: it says `{ok: true}` and clears the cookies even when its call to the API failed |

Pages are matched to their API reads **by id and by count**, never by
position and never by page text. A script repeats its own words (cues, scene
headings), so text cannot identify anything.

## What it does not prove

- **No JavaScript runs.** It reads the HTML the server sends. Anything the
  browser fetches or draws after the page loads is not checked: hydration
  errors, client-only panels, buttons. That is T7.3's walk in a browser.
- **One account, one production, one script.** It does not check every role,
  every page, or every script.
- **Nothing is created or changed.** Uploading, parsing, saving, payments,
  mail, image generation and every other write are not exercised.
- **Not the API's health or migrations.** T7.1's two `curl` lines check those.
  Run them first.
- **Not whether the content is right.** It proves that real rows rendered and
  agree with the API. It does not prove the breakdown, the counts or the
  boards are correct.
- **Not how anything looks.** No styling, no phone widths, no screenshots.
- **The assistant:** only that its public settings read. Not that it answers a
  question.
- **The console:** only that its frame opens for an admin. Not each admin page.

## Read-only, and what the server still records

- **Enforced in one place.** Every request goes through `Client.send` in
  `scripts/live-smoke/smoke.ts`. It sends a GET only to one of the plan's own
  reads (`READS`), and a POST only to exactly `/api/login` or
  `/api/account/logout` (`WRITES`), each matched on the whole address as it
  would be sent. Anything else throws before it is sent. A GET is not safe
  by being a GET: in this app `GET /admin/pages/open?title=…` makes a draft
  page when none matches. So a new check needs its read added to `READS`
  as well. Redirects are never followed, so the session cookie never leaves
  the site.
- **What the server still records**, because a sign-in is a sign-in
  (`apps/api/src/routes/auth.ts`, and `app.record_login` in
  `packages/db/migrations/0165_cms_people.sql`): a session, which the
  sign-out ends; a row in the login log and a "Logged in" event; and a
  "Logged out" event. `/admin`'s analytics and login geography count every
  sign-in, this one included. The device on those rows is the web server's
  own, not `costume-live-smoke`: the web's `/api/login` and
  `/api/account/logout` do not pass the user agent on to the API, so that
  name reaches the web server and stops there. A refused sign-in is logged
  as a failed login and counts towards the sign-in limit, the same as a
  person's wrong password. No production, script, board or setting
  changes.

## The credentials

- Read from `SMOKE_EMAIL` and `SMOKE_PASSWORD` by name. Sent once, in the
  sign-in's body, to `BASE_URL`. Never put in a URL.
- Never printed. Every line goes through `printable`: first `scrub`, which
  removes the email and password in every form a server could echo back (as
  typed, any letter case, URL-encoded, inside JSON, and HTML-escaped), and
  only then is a long line shortened, so a cut can never leave part of one.
  This includes error messages and a crash.
- The session cookie is kept in memory only and is dropped at the end.
- A reason names statuses, counts and marker names only, never page text. On
  the live site, page text is the client's work.

## When it fails

| Line | Usually means |
|---|---|
| `FAIL config …` | A variable is missing, or `BASE_URL` is not an https origin |
| `FAIL sign-in HTTP 401: email or password is incorrect` | Wrong email or password |
| `FAIL sign-in HTTP 429 …` | Too many sign-in attempts from this address. Wait, then run once |
| `FAIL api-drafts the opening production has no script …` | The account, not the site. Use an account whose production has a parsed script |
| `FAIL api-moodboards the opening production has no mood board …` | The account, not the site. Use one whose production has a board |
| `FAIL <page> the page rendered its api-unreachable state` | The web app could not read the API: check T7.1 and the API's logs |
| `FAIL <name> HTTP 3xx, a redirect to /sign-in` | The session was not accepted |
| `FAIL <name> HTTP 3xx, a redirect to another site, <origin>` | `BASE_URL` is not the site's own origin (for example, `www.` missing or added). Redirects are never followed |
| `FAIL sign-out the old session still reads …` | The web cleared its cookies, but the API did not end the session. Check the API's logs |
| `FAIL <name> no answer in time` | No answer within 30 seconds |
| `FAIL <name> not run: …` | An earlier check failed. Fix that one first |

## Tests

`apps/web/unit/live-smoke.test.ts`, run with the web unit tests:

```sh
cd apps/web && pnpm exec vitest run --root unit live-smoke
```

They run against a fake site served from the test's own process on
`127.0.0.1`, never a real one. They check that:

- each content check passes on a good page and fails on its empty state;
- every request between the sign-in and the sign-out is a GET, and the one
  place that sends requests refuses anything else before it is sent,
  including a GET that is not one of the plan's reads;
- the credentials never appear in stdout or stderr, whole or as any
  eight-character piece, on a passing run and on failures where the server
  echoes them back;
- every marker the check reads is still rendered by the app's source, so a
  rename fails there before a deploy.
