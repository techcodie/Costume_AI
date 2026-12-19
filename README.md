# Costume AI

AI-assisted script breakdown and costume design for film and TV pre-production.

**Only the Scene Generator is built** — the deterministic screenplay parser, the
database and API that support it, and the one screen it feeds. Everything else
in the product design is visible in the navigation, disabled, and marked SOON.

---

## Running it

One command, from a cold machine:

```bash
pnpm install
pnpm dev
```

Then open **http://localhost:3000**.

`pnpm dev` starts Postgres, Redis and MinIO in Docker, applies migrations, seeds
a development org and project, creates the object-storage bucket, verifies that
the browser will be allowed to upload to it, and starts both servers. It is one
command because a five-step README is where the third step gets skipped — and
the skipped step is always the one whose absence produces a confusing error.

**Leave the terminal open.** It prints `READY` once both servers have actually
answered a request — not before, so the address is a fact rather than an
intention. Ctrl-C or closing the window stops both servers, and the browser will
then say *connection refused* rather than showing an error page. The containers
keep running and keep your data.

Every failure names itself. Docker not running, a port already taken, a database
that will not answer: each has its own message saying what is wrong and what to
run. None of them is a stack trace.

**Automatic transcription needs ffmpeg.** Install it on your machine
(`brew install ffmpeg` on macOS, `apt-get install ffmpeg` on Debian or Ubuntu);
production installs it in the API's image. `FFMPEG_PATH` points at it when it is
not on the `PATH`. Without it, "Transcribe automatically" says it is not switched
on, and the transcription tests fail, saying ffmpeg is needed — they are never
skipped.

### If a port is already in use

Common, and 5432 especially — another project's Postgres will be on it. The
preflight refuses to start and tells you what to run instead:

```bash
POSTGRES_PORT=5433 pnpm dev
```

Overridable: `POSTGRES_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT`, `REDIS_PORT`,
`API_PORT`, `WEB_PORT`. The whole chain honours them — compose, migrations,
seed, both servers — because a chain where compose moves the port and the
migration does not produces a connection refused against a server that is
running perfectly.

Moving the port is safer than stopping whatever owns it. It may be something you
are in the middle of.

### If the services already run somewhere else: `--no-compose`

```bash
pnpm dev --no-compose                        # the services on the default ports
POSTGRES_PORT=<port> MINIO_PORT=<port> REDIS_PORT=<port> MAILPIT_SMTP_PORT=<port> \
  pnpm dev --no-compose                      # or wherever they answer
```

`pnpm dev` normally runs `docker compose up -d` first, and compose recreates any
container whose settings differ from this checkout's `docker-compose.yml`. Next
to a stack another checkout started, that restarts somebody else's database.
`--no-compose` starts no container. It checks that Postgres, MinIO, Redis and
the mail server already answer on the ports the variables name, and refuses to
go further, naming each one that does not and what to start. The rest of the
chain is unchanged: migrations, seed, bucket, both servers.

`pnpm dev` refuses a flag it does not know, so a mistyped `--no-compose` stops
before anything starts instead of running compose.

### Signing in

There is **no authentication yet**: the API verifies a JWT that nothing issues.
`pnpm dev` enables a development login shim, and the first screen offers *Sign in
as the development user*. An orange banner stays across the top for as long as it
is active.

The shim cannot ship. It is opt-in via `DEV_LOGIN`, the route 404s without it,
and the web server **throws at boot** if it is ever set alongside
`NODE_ENV=production` — refusing to start rather than warning. A test asserts it
is absent from a production build.

### Starting over

```bash
docker compose down -v     # deletes the volumes: database and uploads
pnpm dev
```

The seed is idempotent, so `pnpm dev` on an existing database changes nothing.

---

## What you should see

1. **http://localhost:3000** redirects to `/scene`, the Scene Studio.
2. A no-session panel saying authentication is not built. Click **Sign in as the
   development user**.
3. The orange development banner, and an **EMPTY** state: *"Upload a script to
   build the breakdown."*
4. Click **Attach script** and pick a screenplay — `.fdx`, `.fountain`, `.txt`,
   or a PDF with a text layer. The file goes straight from your browser to
   storage; it never passes through the API.
5. About a second later: the detected format with its confidence, a contact
   sheet, and one card per scene.

Each card carries the scene number exactly as printed, the slugline, the
setting, the time of day (with the raw form when normalisation lost something —
`NIGHT · CONTINUOUS ↩`, where `↩` means inherited from the previous scene), the
page range, the length in eighths **always with `meas.` or `est.`**, the
speaking cast with voice-only characters marked as heard-not-seen, and a mood
slot reading *not analysed*.

Mood is empty everywhere, and that is correct: nothing has analysed anything.
The slot is sized so it fills in when the LLM stage runs, rather than being
added then.

### Fixtures worth trying

From `packages/screenplay-parser/test/corpus/scripts/`:

| File | What it shows |
|---|---|
| `pdf-standard.pdf` | 15 scenes, the ordinary path |
| `pdf-shooting-script.pdf` | Locked scene numbers, and an **OMITTED** card |
| `pdf-encrypted.pdf` | The password panel. Password is `barents1962` |
| `pdf-no-tounicode.pdf` | The scanned-PDF refusal and the `.fdx` ask |
| `text-empty.txt` | A different refusal, with a different remedy |

---

## Repository

```
apps/
  api/     Fastify — auth, org context, upload, parse, persist
  web/     Next — Scene Studio
packages/
  screenplay-parser/   the deterministic parser. The product.
  db/                  Drizzle schema, migrations, row-level security
  llm/                 eval harness and provider adapters (nothing runs yet)
docs/
  architecture.md      what the system is and why
  parser-design.md     what the parser build learned, especially what failed
```

## Testing

```bash
pnpm test        # every package, including Playwright against the real stack
pnpm corpus      # the parser against its golden corpus
```

Nothing is mocked and nothing skips. A missing database or object store fails
the run with instructions.

Which check to run at each step, the walks a person does by hand, and how to
report a run: [`docs/checks.md`](docs/checks.md).
