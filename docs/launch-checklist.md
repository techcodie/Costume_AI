# The launch checklist — what the owner provides

Update 5, Prompt 19.4, from Appendix F of the Update 5 pack. The app runs on the
defaults below until each item is provided, and says "not set up yet" where one
is missing; nothing in the build waits for this list. When an item is set, write
the date in its **Set on** cell.

**How each status was checked (23 Nov 2026), by name and never by value:** this
machine has no `.env` in either checkout, and none of the variable names below
is in this session's environment (a name search of `env` found 0). The
production server and its database were not contacted — no session does
(CLAUDE.md) — so "not set here" means exactly that, and the commands at the end
check the server the same way, by name. Database settings are described by what
a fresh database holds after its migrations.

## Appendix F, item by item

| # | What | Where it goes | Status, checked by name | What is needed, and from whom | Set on |
|---|---|---|---|---|---|
| 1 | The two help mailboxes, confirmed or replaced | `/admin/settings` → Care (`care.emailSoftware`, `care.emailDesigner`) | Default from 0129: `help@costumeai.studio` and `help@costumedesigner.live`, never set by an administrator | **Owner:** confirm both inboxes exist and are read, or type replacements. Care messages and call requests go to the designer address (Prompt 12) | |
| 2 | The customer-care phone number | `/admin/settings` → Care (`care.phone`) | Empty: no phone row shows anywhere | **Owner:** a number in international form (`+91 …`) | |
| 3 | Office hours, confirmed | `/admin/settings` → Care (`care.hours`) | Default from 0129: Mon–Sat · 10 am – 7 pm IST, never set by an administrator | **Owner:** confirm or replace | |
| 4 | Company legal name, GSTIN, registered state and address | `/admin/settings` → Company (`company.legalName`, `company.gstin`, `company.state`, `company.address`) | All four empty: invoices refuse to issue and checkout stays off | **Owner, with the accountant:** the four as registered for GST; and whether a SAC code is printed (Prompt 11 prints none until told) | |
| 5 | Razorpay: key id and secret, webhook secret, three plan ids | Environment: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PLUS`, `RAZORPAY_PLAN_GOLD`, `RAZORPAY_PLAN_PLATINUM` | Not set here. Checkout says "Payments are not set up yet" | **Owner:** a live Razorpay account. Create three MONTHLY plans at the price WITH 18% GST — ₹1,178.82, ₹3,538.82 and ₹7,078.82 (Prompt 11 writes each invoice from what Razorpay charged). All six together; half a setup is refused at start. In Razorpay's dashboard, point the webhook at `https://costumedesigner.live/v1/billing/webhooks/razorpay` (nginx forwards that one path to the API) with the subscription events activated, charged, updated, pending, halted, cancelled and completed | |
| 6 | SMTP credentials; SPF, DKIM and DMARC for the sending domain | Environment: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`; DNS of the sending domain | Not set here. `docker-compose.prod.yml` refuses to start without the five | **Owner:** an SMTP provider's settings; `MAIL_FROM` on a domain whose DNS carries the provider's SPF include, its DKIM record and a DMARC policy. Port 465 is TLS from the first byte, 587 upgrades | |
| 7 | `ANTHROPIC_API_KEY`; `OPENAI_API_KEY` (images and transcription); monthly AI budget per organisation | Environment; `/admin/ai-budgets` | Keys not set here: the AI features say "not set up yet". Budget: no organisation has its own, so each gets the default US$10 (`DEFAULT_TEXT_CAP_USD`) | **Owner:** the two keys (`IMAGE_API_KEY` and `TRANSCRIBE_API_KEY` may give images and transcription keys of their own; both fall back to `OPENAI_API_KEY`). Budgets per organisation at `/admin/ai-budgets` if US$10 is wrong. **To try every AI feature on free or cheap keys first:** `LLM_PROVIDER=compat` with `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` (optional `LLM_VISION_MODEL`, `LLM_PRICE_INPUT_PER_MTOK`, `LLM_PRICE_OUTPUT_PER_MTOK`) for Groq, Gemini, OpenRouter or xAI; `IMAGE_PROVIDER=cloudflare` with `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` (optional `CLOUDFLARE_IMAGE_MODEL`, `CLOUDFLARE_IMAGE_PRICE_USD`); `TRANSCRIBE_BASE_URL`, `TRANSCRIBE_MODEL`, `TRANSCRIBE_API_KEY` (optional `TRANSCRIBE_PRICE_PER_MINUTE_USD`) for Groq's whisper. `.env.example` has the block to copy; no price set reads "cost unknown", never free | |
| 8 | `PEXELS_API_KEY`, `FREEPIK_API_KEY` | Environment | Not set here: the image workspace offers only "Your pictures" | **Owner:** the two keys (Envato is not listed: it offers other apps no search API) | |
| 9 | The final sign-in video (WebM, MP4, poster) with its credit and licence | Object storage `brand/` and environment (Appendix G) | Not set here. Environment: `NEXT_PUBLIC_HERO_VIDEO_WEBM`, `NEXT_PUBLIC_HERO_VIDEO_MP4`, `NEXT_PUBLIC_HERO_POSTER`, `NEXT_PUBLIC_HERO_CREDIT`, read by the web on the server at request time (`apps/web/lib/sign-in.ts`). Without them the navy panel draws the canvas reel **v1 made on 23 Nov 2026:** an original 15-second loop (hands stitching gold zardozi on navy velvet, a dress form under a spotlight; no faces, text or logos), generated for this product, encoded by Appendix G: `hero-v1.webm` 2.8 MB, `hero-v1.mp4` 3.6 MB, `hero-v1-poster.jpg` 64 KB. The files are kept outside the repository, never committed | **Owner:** the clip, its credit and its licence; then Appendix G's steps, uploading to `brand/hero-<version>.*`. The three URLs must be on the storage domain (`S3_ENDPOINT`'s origin): the Content-Security-Policy allows media and images from there and nowhere else | |
| 10 | Training videos and their titles | `/admin/training` | None on a fresh database: "None yet" shows | **Owner:** the files and titles. Each counts in the storage of the studio it is uploaded from (Prompt 12) | |
| 11 | Logo files (SVG) and favicon, if not the "C" tile | `apps/web/public/brand/` | Not set: the folder does not exist, and there is no favicon at all (a browser's request for one is answered 404) | **Owner:** the SVG logo and a favicon; a developer adds them (a favicon as `apps/web/app/icon.svg` is served by Next without any other change) | |
| 12 | Terms of service, privacy policy, refund policy, cookie notice; a lawyer's review of the KYC consent wording (D12) | `/admin/settings` → Policies (`legal.terms`, `legal.privacy`, `legal.refunds`, `legal.cookies`) | All four empty: each `/legal/*` page says "This page is being prepared." and checkout stays off (Razorpay asks for the first three) | **Owner, with a lawyer:** the four texts, and the review of the KYC consent wording | |
| 13 | Whether costumedesigner.live shows demo accounts | Environment `DEMO_MODE` | Not set, and it must stay unset: the API and the web refuse to start when `DEMO_MODE` is set at all, even to `0` (`apps/api/src/server.ts`, `apps/web/instrumentation.ts`) | **Owner:** nothing for the live site. A separate demo host cannot turn it on today either (see the build log: the `POST /v1/auth/demo` route exists behind `DEMO_MODE=1`, which neither server will start with) | |
| 14 | The platform admin's email | The bootstrap owner (Prompt 6): `AUTH_EMAIL`, `AUTH_PASSWORD_HASH`, `AUTH_USER_ID`, `AUTH_ORG_ID`, `AUTH_PROJECT_ID` | Not set here. Under production the API refuses to start without all five | **Owner:** the email and a password (hash it with `pnpm auth:hash`, which reads it without echoing). Generate the three ids once (`uuidgen`) and keep them. The deploy's migration step creates the user, organisation, owner membership and first production from them when they do not exist (`scripts/deploy-migrate.mts`, `packages/db/src/bootstrap.ts`), so a FRESH database starts; on a database that already has them it changes nothing, and it refuses — naming the variable — an email or id that already belongs to somebody else. Optional `STUDIO_NAME` and `FIRST_PRODUCTION_TITLE` name the two rows it creates (defaults "My studio" and "First production"; rename them in the app later). The first sign-in makes that person the platform admin and their password the real one | |
| 15 | Who else receives health alerts (more platform admins) | `/admin` → People | Only the bootstrap owner is a platform admin on a fresh database | **Owner:** the people. Prompt 16's People page disables, enables and ends sessions but does not make a platform admin; until a screen does, a developer runs, as the owner role, `update users set is_platform_admin = true where email = '<their email>'` | |
| 16 | A launch-day announcement, if any | `/admin` → Announcements (`announcement.banner`) | Empty: none shows | **Owner:** the text, its level and its dates, if wanted | |

## Also needed to deploy (not in Appendix F)

All by name in `docker-compose.prod.yml`, set in the env file on the server.

| What | Names | Status | Needed, from whom |
|---|---|---|---|
| Database passwords | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_APP_PASSWORD` | Not set here | **Whoever deploys:** generate them (`openssl rand -hex 32` keeps them URL-safe). The migration step sets the `costume_app` role's password from `DATABASE_APP_PASSWORD` on every deploy, so the one written in `0001_rls.sql` is never used in production |
| The token secret | `JWT_SECRET` | Not set here | **Whoever deploys:** `openssl rand -base64 48`. Changing it signs everybody out |
| Object storage | `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Not set here | **Owner:** an S3-compatible service (development's MinIO image is not for production). The bucket must allow `PUT` from `https://costumedesigner.live` (CORS), or browser uploads fail. **Put it on a domain that is NOT a subdomain of costumedesigner.live** — see the build log: sign-in cookies are SameSite=Strict and that is the only defence against cross-site requests, and a file served from a subdomain is "same-site" to the browser. The web server needs `S3_ENDPOINT` too: its Content-Security-Policy names the storage domain, and it refuses to start in production without it |
| Backups | `BACKUP_S3_BUCKET` (and optionally `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`), `BACKUP_AT_UTC` | Not set here: with none of them, backups go to `S3_BUCKET` under `backups/postgres/` at 21:00 UTC | **Owner:** a bucket of the backups' own with its own keys (recommended: the studio's files and the whole database then do not share keys); a provider lifecycle rule is not needed, the service deletes dumps after 14 days. Then run the restore drill in `docs/operations.md` once — **it has not been run** |
| Where mail links point | `PUBLIC_WEB_URL` | Defaults to `https://costumedesigner.live` | Only if the site moves |
| Pinterest connect (optional) | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET`, `PINTEREST_REDIRECT_URI`, `PINTEREST_TOKEN_KEY` | Not set here: the feature stays off | **Owner:** a Pinterest app, if wanted |
| Courier Partners' Shiprocket connection | `SHIPROCKET_CREDENTIALS_KEY`, in the API's environment (`docker-compose.prod.yml` passes it) | Not set here: Courier Partners says "Shiprocket is not set up on this server yet" and no studio can connect; recording shipments by hand works as before | **Whoever deploys:** `openssl rand -base64 32`, and keep it — every studio's saved Shiprocket sign-in is encrypted with it, so changing it means each studio connects again. **Each studio's owner or admin** (in the app, not here): a Shiprocket account, and in Shiprocket → Settings → API → Add New API User, an API user with an email different from the account's own login; its email and password go into Courier Partners → Connect. For automatic tracking updates: in Shiprocket → Settings → API → Webhooks, the address Courier Partners shows under "Tracking updates", the same token typed into Connect, and the toggle on |
| nginx on the VPS | — | Outside the repository | **Whoever deploys:** costumedesigner.live → `127.0.0.1:3000`; `/v1/billing/webhooks/razorpay`, `/v1/courier-updates/` (Shiprocket's tracking updates, one address per studio) and `/healthz` → `127.0.0.1:3001`; send `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Request-Id $request_id`. Access logs keep one-time tokens that travel in page addresses (`/invite/…`, `/reset/…`, `/verify?token=…`, `/tailor/enter?t=…`): keep their retention short |
| Uptime watch | — | — | **Owner:** point a monitor at `https://costumedesigner.live/healthz` (Prompt 16) once nginx routes it |

## A sign-in for the demo studio (to show the app with every screen filled)

`scripts/demo-login.mts` (`pnpm demo:login`) makes the demo studio — every figure marked as sample data —
and a demo account that signs in to it with an email and a password. Run it on the server only AFTER the
bootstrap owner (item 14) has signed in once: while no account has a password, the API is waiting for that
owner, and the script refuses rather than close that window. It never changes the owner, and refuses an
email that belongs to anybody outside the demo studio. Run it again with a new password to change it.

```bash
set -a; . ./.env; set +a     # the server's env file, so the storage settings below are filled in
docker compose -f docker-compose.prod.yml run --rm \
  -e DEMO_EMAIL=demo@costumeai.studio -e DEMO_PASSWORD='<twelve or more characters>' \
  -e S3_ENDPOINT="$S3_ENDPOINT" -e S3_BUCKET="$S3_BUCKET" \
  -e S3_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e S3_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
  -e PUBLIC_WEB_URL="$PUBLIC_WEB_URL" \
  migrate node_modules/.bin/tsx scripts/demo-login.mts
```

It prints only what it made (`demo studio: …`, `demo sign-in: <email> signs in to "<studio>"`), never the
password. The demo account is an admin of the demo studio, so it can use every screen; anything it saves
lands in the demo studio only.

### The student demo (to show the students section)

The students section shows only to a student — preview36 draws it for the student role alone — so the
designer demo never sees it. The same script makes a **student** sign-in when `DEMO_STUDENT_EMAIL` is set:
a class's studio ("Demo class studio") with an invented teacher and two invented classmates, every student
screen filled (assignments not started, in progress with a parsed draft and a plan, submitted, and graded
with feedback; chat threads; community groups and posts; ten laws with official sources; prints, styles,
closet pieces, study boards and gallery pictures), the whole studio marked as sample data. It has the same
rules: twelve characters or more, it waits for the bootstrap owner, and it refuses an email that belongs to
anybody outside the class studio (or the designer demo's address). `DEMO_STUDENT_PASSWORD` falls back to
`DEMO_PASSWORD` when it is not set. Either demo can be made alone, or both in one run:

```bash
set -a; . ./.env; set +a
docker compose -f docker-compose.prod.yml run --rm \
  -e DEMO_STUDENT_EMAIL=student@costumeai.studio -e DEMO_STUDENT_PASSWORD='<twelve or more characters>' \
  -e S3_ENDPOINT="$S3_ENDPOINT" -e S3_BUCKET="$S3_BUCKET" \
  -e S3_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" -e S3_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY" \
  migrate node_modules/.bin/tsx scripts/demo-login.mts
```

Locally, against a development stack: `DEMO_FIRST=1 DEMO_STUDENT_EMAIL=student.demo@costume.dev
DEMO_STUDENT_PASSWORD='<twelve or more characters>' pnpm demo:login` (with the stack's `POSTGRES_PORT` and
`MINIO_PORT` exported). Sign in at `/sign-in`, choose **Student**, and the app opens on Assignments.

**The teacher, to show a registration being approved.** Add `-e DEMO_TEACHER_EMAIL=teacher@costumeai.studio`
to the student run above (it is refused without `DEMO_STUDENT_EMAIL`). That makes a teacher sign-in — a
designer, a `designer` member of the class studio and never its owner — and sends the demo student's
registration with the class, pending, naming that teacher, with a drawn ID card as its file.
`DEMO_TEACHER_PASSWORD` falls back to `DEMO_STUDENT_PASSWORD`, then `DEMO_PASSWORD`. Sign in as the teacher,
open `/students/registrations` (the link the registration's mail carries; preview36 gives a designer no menu
item for it), and approve; the student's sign-in then reads it approved. The registration is written once:
after somebody decides it, a second run leaves it decided. To show the flow again, delete the student's row
in `student_registrations` for the class studio and run it again.

### Every other role (to show each role's own screens)

An account sees the screens of its own role, whichever tile is chosen at sign-in, so each role needs an
account of its own. `scripts/demo-roles.mts` (`pnpm demo:roles`) makes six more, after `demo:login` has
made the demo studio:

| Email (at `DEMO_ROLES_DOMAIN`, default `costumeai.studio`) | Opens on | Set up as |
|---|---|---|
| `production@` | Productions (the house portal) | a guest of the demo studio, the production house on its production |
| `director@` | Look Reviews | a guest, the production's director |
| `cast@` | My Projects | a guest, playing the demo script's main speaking character |
| `crew@` | Home | a guest, crew on the production |
| `freelancer@` | Home | a small studio of their own (sample data) with their own profile |
| `tailor@` | the Tailor Desk | a workshop of their own (sample data) that keeps the demo workshop's desk |

All six take `DEMO_ROLES_PASSWORD` (twelve characters or more); run it again to change it. It refuses
while no account has a password, when the demo studio is missing or not marked as sample data, and for an
email that belongs to an account outside the demo studios. Nothing is added twice.

```bash
DEMO_ROLES_PASSWORD='<twelve or more characters>' pnpm demo:roles     # with DATABASE_URL set
```

It also gives the freelancer's and the tailor's own studios their sample shelf (component pictures,
articles, references, stock, a size chart, billing, a house, a team, merchandise). Those pictures are drawn
and stored, so it needs the same S3 settings as `demo:login` above — on the server, pass the same four
`-e S3_…` values to the same `migrate` container, running `scripts/demo-roles.mts` with
`-e DEMO_ROLES_PASSWORD=…`.

A server that sets `OPEN_ACCESS=1` (a local patch some deployments carry, not in this repository) signs every
visitor in as the owner and ignores sign-ins, so none of the demo accounts takes effect until it is off.

## Checking on the server, by name

The variables, inside the API's container — each name and whether it is set,
never the value:

```sh
docker compose -f docker-compose.prod.yml exec api node -e "for (const n of ['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET','RAZORPAY_PLAN_PLUS','RAZORPAY_PLAN_GOLD','RAZORPAY_PLAN_PLATINUM','SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASS','MAIL_FROM','ANTHROPIC_API_KEY','OPENAI_API_KEY','LLM_PROVIDER','LLM_BASE_URL','LLM_MODEL','LLM_API_KEY','LLM_VISION_MODEL','IMAGE_PROVIDER','CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_AI_TOKEN','TRANSCRIBE_BASE_URL','TRANSCRIBE_MODEL','TRANSCRIBE_API_KEY','PEXELS_API_KEY','FREEPIK_API_KEY','SHIPROCKET_CREDENTIALS_KEY','AUTH_EMAIL','AUTH_PASSWORD_HASH','AUTH_USER_ID','AUTH_ORG_ID','AUTH_PROJECT_ID','JWT_SECRET','S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY','DEMO_MODE']) console.log(n.padEnd(26), (process.env[n] ?? '').trim() === '' ? 'not set' : 'set')"
```

`DEMO_MODE` must read `not set`. The settings, from the database — each key,
whether it is empty, and whether an administrator has ever set it:

```sh
docker compose -f docker-compose.prod.yml exec postgres psql -U "$POSTGRES_USER" -d costume -c \
  "select key, (value is null or value = 'null'::jsonb) as empty, updated_by is not null as set_by_an_admin, updated_at from platform_settings order by key"
docker compose -f docker-compose.prod.yml exec postgres psql -U "$POSTGRES_USER" -d costume -Atc \
  "select (select count(*) from training_videos) as training_videos, (select count(*) from users where is_platform_admin) as platform_admins"
```

`/admin/health` shows the same from the other side: each service's check reads
"Not set up" until its credentials are there.
