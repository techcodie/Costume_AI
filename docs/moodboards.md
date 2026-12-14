# Moodboards

What exists, where it lives, and the decisions behind it. Built on the
`web/moodboards` branch; this document grows with each part of the build.

## Reference-only pictures, the consent form and Pinterest by embed (0227)

Sir's decision on 14 Dec 2026, in four parts.

**1 · Pinterest is shown by Pinterest.** Nothing is asked of Pinterest: no app,
no sign-in, no review. A person pastes the link of a public pin, board or
profile; only the address is kept (`pinterest_links`), rebuilt as one canonical
`https://www.pinterest.com/…/` form by `apps/api/src/moodboards/pinterest-url.ts`
(country sites and tracking are accepted; a `pin.it` short link is refused with
the way round it, because reading one means asking Pinterest). The page draws it
with Pinterest's own `pinit.js` inside `/api/pinterest-embed`, a frame with its
own policy, sandboxed without `allow-same-origin`, so Pinterest's script never
runs in the studio's origin. A board shows up to 50 pins; secret boards cannot be
shown. Two places: Moodboards › Pinterest (the person's own links, nobody else's)
and a board on the Pinterest mood board page (that board's links, the team's).
The old "Connect Pinterest" screens are gone from the web app; the API's connect
routes are unused and answer "not set up" on a server with no Pinterest app.

**2 · The consent form.** `components/ReferencePictures.tsx` wraps every page
where pictures are worked with: Moodboards, the Pinterest mood board page and its
plan, Reference boards, a character's and a vendor's mood board, the students'
and the person's own boards and the Image workspace. It asks once per person,
studio and version of the words (`reference_consents`, `CONSENT_VERSION`
`2026-12-14`, which the API's `REFERENCE_CONSENT_VERSION` must equal). New words
mean a new version, and everybody is asked again.

**3 · Saving is turned off, as far as a web page can.** On those pages:
right-click and dragging a picture out are refused, Ctrl/⌘+S and Ctrl/⌘+P do
nothing, printing leaves the pictures out (a student's presentation sheet,
meant to be handed in, prints them with the mark), and the pictures blur while
the window is away, while ⌘⇧ is held and for a moment after Print Screen. A
faint mark with the person's name and the date lies over the pictures. **No web
page can stop a screenshot or a phone camera**, and nothing on screen says it
does; the mark is what makes a copy traceable. Pinterest's embeds are never
marked or covered (Pinterest's rules).

**4 · Reference pictures cannot be published on the portal.** Enforced by the
database, not the page. Every picture that goes on a mood board or a reference
board, is opened in the Image workspace, or is made by the studio's AI from one
of those, has its sha256 recorded in `reference_only_pictures` by triggers
(eight sources, backfilled). The tables the portal is built from refuse a
recorded picture with SQLSTATE 55000 and constraint `reference_only_picture`:
Community works and portraits, gig pictures, Marketplace listing and portfolio
images, and every CMS image. The API answers 409 with one sentence. The record
stays when the picture is taken off a board. It matches the exact file; an
edited or re-photographed copy is a different file, which is what the consent
form and the mark are for.

Tests: `packages/db/test/constraints.test.ts` (the refusal by name),
`apps/api/test/reference-pictures.test.ts` (every portal route),
`apps/web/tests/reference-pictures.spec.ts` and `pinterest-board.spec.ts`.

## Pinterest link import

**Switched off on 14 Dec 2026, for good — not behind a setting.** The project
lead asked whether Pinterest allows keeping its pictures; its developer
guidelines (quoted below) say it does not. So:

- every route that copied a Pinterest picture into the studio answers **410**
  with one sentence and stores nothing: `POST /v1/moodboards/:id/images/from-link`,
  `…/from-pinterest`, and `POST /v1/reference-boards/:id/pinterest/import` and
  `…/pinterest/pin` (`apps/api/src/moodboards/pinterest-policy.ts` holds the
  words and the quotes);
- `GET /v1/moodboards/capabilities` says `linkFetch: false` whatever
  `MOODBOARD_LINK_FETCH` is, so no board offers the link box;
- Pinterest is shown with Pinterest's own embed (see the section above; the
  connected-account browser that came first was removed the same day);
- a picture that came from Pinterest before the switch is not edited with AI
  (422 `pinterest_not_editable`), because the guidelines also forbid making new
  content from a pin. Pictures already imported stay where they are, still
  linked back to their pin;
- the way to work on a look from Pinterest is the person's OWN picture: upload
  it to a board or to the Image workspace, mark it, and generate.

The rest of this section describes the import as it was built, for the history.

A designer pastes a link copied from Pinterest into a board's "Paste a
Pinterest link" box (or drops the link on the board), and the picture arrives on
the board as a normal reference, ready for pins, AI edits and comments.

### What it accepts

| Shape | Example | What the server does |
|---|---|---|
| Pin link, any listed Pinterest site | `https://in.pinterest.com/pin/123456789/`, `https://pinterest.co.uk/pin/123/` | keeps only the digits and requests `https://www.pinterest.com/pin/<digits>/` |
| Pin link with a title or extra parts | `/pin/red-floral-dress--123/`, `/pin/123/sent/?invite_code=…` | same; the title and the invite code are dropped |
| Short link | `https://pin.it/AbC12xYz` (3–20 letters or digits) | follows the redirects by hand, hop by hop |
| Image address | `https://i.pinimg.com/736x/ab/cd/ef/x.jpg` | downloads it (the `originals` size first) |
| Any of these inside text | "Check out this Pin https://pin.it/AbC12xYz" | takes the first http(s) URL in the first 2,000 characters |

Regional hosts are `pinterest.com`, `www.pinterest.com`, a two- or
three-letter `<xx>.pinterest.com` (not `api`), and `pinterest.<cc>` /
`www.pinterest.<cc>` for the countries listed in one constant,
`PINTEREST_COUNTRY_DOMAINS` in
`apps/api/src/moodboards/link-import/recognise.ts`.

A board link (`/<user>/<board>/`) is recognised only to say "That's a link to a
whole board"; nothing is fetched for it. Everything else is
`not_a_pinterest_link` and nothing is fetched: http, a username or password, a
port, an IP address in any spelling, any other host, `javascript:` and `data:`.

### What the server contacts, and never contacts

Only these four hosts, each a constant, over https on port 443:

- `www.pinterest.com` — the pin page, always rebuilt as `/pin/<digits>/`, so the
  host the user typed is never contacted;
- `pin.it` — a short link;
- `api.pinterest.com` — only `/url_shortener/<the same code>/redirect/`;
- `i.pinimg.com` — the image.

Short links, observed 2026-10-24: `pin.it/<code>` answers 308 to
`https://api.pinterest.com/url_shortener/<code>/redirect/`, which answers 302 to
the pin. An unknown code 302s to the Pinterest home page. 301, 302, 303, 307
and 308 are treated alike; at most 3 redirects are taken in the whole import. A
hop to any other Pinterest page (the home page, a login wall) is
`pin_unavailable`; a hop off Pinterest is `not_a_pinterest_link`. `i.pinimg.com`
redirects between sizes (600x → 564x) are followed only while they stay on
`i.pinimg.com` and are still an image address.

From the pin page the server reads, in order: `og:image`, `twitter:image`, the
`image` of an `application/ld+json` block, then the largest `i.pinimg.com`
address in the page. The title is `og:title`; the creator is the `author.name`
of the `ld+json` block whose `@type` is `SocialMediaPosting`. If either is
absent it stays empty; nothing is guessed. Both are stored and shown as plain
text.

It never uses a headless browser, a third-party downloader, or an undocumented
Pinterest endpoint (`widgets.pinterest.com` and `oembed.json` included).

### Protections, each tested

| Protection | Where | Test |
|---|---|---|
| https, port 443 and the four hosts only | `net.ts` `guardedGet`, `recognise.ts` | `link-import-recognise.test.ts`, `link-import.test.ts` |
| Address check inside the `lookup` Node connects through, both callback shapes, every address | `addresses.ts` `guardedLookup` | "the lookup Node connects through" |
| Refused before anything is opened | `net.ts` preflight | "refused before any connection" (the opener is never called) |
| No automatic redirects; every hop checked again | `import.ts` | "a redirect to a non-Pinterest host", "a chain of 4 redirects" |
| 5 s to connect, 15 s per request | `LIMITS` in `import.ts` | "a server that never answers" |
| 4 MB per page (read up to it), 20 MB per image (refused past it) | `LIMITS` | "a page over 4 MB", "an image over 20 MB" |
| The image must start with a PNG, JPEG, WEBP or GIF signature; content-type ignored | `page.ts` `sniffImage` | "HTML served as image/jpeg" |
| No cookies sent or kept; `User-Agent: CostumeAI-LinkImport/1.0`; no retry around a refusal | `net.ts` | "a public answer DOES reach the opener" |
| Proxy environment ignored (`agent: false`) | `net.ts` | — (stated; Node only applies `NODE_USE_ENV_PROXY` to its global agent) |
| Per org: 20 imports in any 10 minutes, one at a time; 429 with `retryAfterSeconds` | `limiter.ts` | "the per-org limit" |

The per-org limit is kept in memory in each API process. Two API processes
would give an org twice the allowance; move it to the database when the API
runs more than one.

Logs carry only the host contacted, the outcome, the byte size and the
duration — never the pasted text or a full URL, which can carry an invite code
and the sender's id.

### Blocked addresses

A name that resolves to ANY of these is refused (`BLOCKED_RANGES` in
`addresses.ts`, built with `node:net` `BlockList`):

- IPv4: 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16,
  172.16.0.0/12, 192.0.0.0/24, 192.0.2.0/24, 192.88.99.0/24, 192.168.0.0/16,
  198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/4, 240.0.0.0/4.
- IPv6: ::/128, ::1/128, ::/96, ::ffff:0:0/96, 64:ff9b::/96, 64:ff9b:1::/48,
  100::/64, 2001::/32, 2001:db8::/32, 2002::/16, 3fff::/20, 5f00::/16, fc00::/7,
  fe80::/10, fec0::/10, ff00::/8.
- For mapped, NAT64 and 6to4 addresses the embedded IPv4 address is also checked
  against the IPv4 list. The cloud metadata addresses 169.254.169.254,
  fd00:ec2::254 and 100.100.100.200 are inside the list and named in the tests.

### Outcomes

| Outcome | Status | Message on screen |
|---|---|---|
| `ok` | 201 | the card appears and takes focus |
| `duplicate` | 200 | "Already on this board" (focus moves to that card) |
| `not_a_pinterest_link` | 400 | "That doesn't look like a Pinterest pin or image link. In Pinterest, open the pin, tap Share, then Copy link." |
| `board_link_not_supported` | 400 | "That's a link to a whole board. Open one pin on it, tap Share, then Copy link." |
| `rights_not_confirmed` | 400 | asks for the confirmation box |
| `pin_unavailable` | 422 | "Pinterest says this pin is private or was removed." |
| `no_image_found` | 422 | "Pinterest's page didn't include the picture. Save it to your computer and upload it instead." + Upload |
| `image_too_large` | 413 | says the picture is over 20 MB |
| `not_an_image` | 415 | says the link did not lead to a picture |
| `rate_limited` | 429 | "Too many imports just now. Try again in N seconds." |
| `pinterest_refused` | 502 | "Pinterest didn't answer. Try again in a minute." (also: 403, 429, 5xx, timeouts, a blocked address, more than 3 redirects) |
| switched off | 404 | the box is not shown at all |

A failure never clears the box.

### What is stored

The bytes go to storage under `storageKeyFor(org, the board's project, sha256)`
exactly like an upload. The row gets `source_kind = 'pinterest_link'`, the
canonical `source_url` (`https://www.pinterest.com/pin/<digits>/`, or the bare
`i.pinimg.com` address that was pasted), `source_title`, `source_author`, and
`rights_confirmed_by` / `rights_confirmed_at` from the member who confirmed. The
database refuses a non-canonical link and a Pinterest row with no confirmation
(migration 0085).

### Switch and test origin

- `MOODBOARD_LINK_FETCH` — `on` (default when unset) or `off`. Off hides the box
  and answers 404 on the route. Any other value stops the API from starting.
  Switching it off needs no code change: set it and restart the API.
- `MOODBOARD_FETCH_TEST_ORIGIN` — tests only, for example
  `http://127.0.0.1:4599`. Every request for an allowed host goes to that origin
  over plain http with the original path and an `X-Original-Host` header, and the
  private-address refusal is skipped for that origin only. The API refuses to
  start if it is set with `NODE_ENV=production`. The browser tests run
  `apps/web/tests/fake-sources.mts` behind it.

### The decision, and what it conflicts with

The project lead asked for link import, and the owner decided to build it now
because few users are expected in the first months. It is in knowing conflict
with Pinterest's developer guidelines
(https://policy.pinterest.com/en/developer-guidelines), which say, word for word:

> "you may not store any information accessed through any Pinterest Materials including the API" … "call the API each time you need to access information."

> "Not cover or obscure content from Pinterest. For example, don't apply filters to Pins."

> "Not create new content from Pins that can be distributed on your app or service."

> No "automated means or form of scraping."

> "Link Pins back to their source on Pinterest" and make it "clear that the content comes from Pinterest."

What the build does about it:

- every image belongs to its creator on Pinterest; each imported picture keeps
  its canonical Pinterest link and the creator's name when the page states it,
  and its card and detail panel say "Pinterest", "Internal reference" and link
  back with "Open on Pinterest";
- the picture is used for internal design work on this production only, and the
  member confirms that before importing;
- the import is a single fetch a person asked for, never a crawl, with an honest
  User-Agent and no retry around a refusal;
- it can be switched off instantly with `MOODBOARD_LINK_FETCH=off`.

Switching it off stops new imports. It does not stop AI edits of pictures that
were already imported; a separate switch for that is proposed in the handover.

(14 Dec 2026: both now happen unconditionally — see the note at the top of this
section.)

## Pinterest connect (optional)

A designer can connect their OWN Pinterest account and browse its boards and
pins on the Pinterest tab of `/moodboards`, then add a pin to a moodboard. It
uses only Pinterest's official API v5 and asks only for read scopes
(`boards:read,pins:read,user_accounts:read`); nothing is ever posted to
Pinterest. The API has no pin search, so the app offers none — only a filter
over the boards already loaded.

### Setting it up

Set, in `.env`, then restart the API (values are never printed):

- `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` — from the Pinterest developer app
- `PINTEREST_REDIRECT_URI` — `https://<your web address>/api/pinterest/callback`,
  registered on the Pinterest app exactly
- `PINTEREST_TOKEN_KEY` — 32 random bytes in base64 (`openssl rand -base64 32`),
  used to encrypt stored tokens

With any of them missing the tab says "Pinterest connection isn't set up on this
server" (and, outside production, names the variables). `PINTEREST_API_BASE` and
`PINTEREST_OAUTH_URL` exist for tests; the API refuses to start in production if
they are changed.

### How it works

- Connect sends the person to `https://www.pinterest.com/oauth/` with a one-time
  state (64 hex characters, ten minutes, used once, bound to the person and the
  org). Pinterest returns to `/api/pinterest/callback`, which hands the code to
  the API; the API exchanges it at `/v5/oauth/token` with HTTP Basic auth.
- Tokens are stored AES-256-GCM encrypted with a fresh nonce for every value,
  never returned, never logged. The access token lasts 30 days; the refresh
  token is continuous (60 days) and every refresh returns a NEW one, which
  replaces the stored one.
- On expiry or a 401 the API refreshes once and retries. If refreshing fails
  the connection is marked `needs_reconnect` and the tab asks to reconnect.
- Browsing shows each pin's `media.images['600x']` straight from Pinterest in
  the browser (a plain `img`, no referrer); the server downloads nothing to
  browse.
- "Add to board" sends only the pin id. The server looks the pin up with
  `GET /v5/pins/{id}` using the person's own token, takes `media.images['1200x']`
  (else the largest), and downloads it through the link importer's guarded
  network layer with `i.pinimg.com` as the only allowed host — the same address
  check, caps and image-signature check. It is stored like a link import
  (canonical pin link, the pin's title, the person's confirmation). It is
  refused with 404 when `MOODBOARD_LINK_FETCH=off`; the tile then offers "Copy
  link" instead. It never reads a pin page, so it keeps working if Pinterest
  changes its HTML.

| Pinterest answers | The API answers | The tab says |
|---|---|---|
| refresh fails | 409 `pinterest_reconnect` | "Pinterest asked us to reconnect" |
| 429 | 429 `pinterest_rate_limited` (+ `resetAt` when known) | "Pinterest is limiting requests - try again in a minute" |
| 403 `PINNER_DATA_ACCESS_DENIED` | 403 `pinterest_access_denied` (not retried; the connection stays active) | "Pinterest doesn't let this app read that board yet. Boards you own still work." |
| 5xx or no answer | 502 `pinterest_unavailable` | an error, never an empty grid |

### What Pinterest's documentation says about a new app (checked 2026-10-24)

- A new app starts with **Trial access**: only the app's own (owner's) Pinterest
  account can connect, and the whole app gets **1,000 requests a day**.
- Wider (Standard) access needs Pinterest's review, which asks for a video of
  the OAuth flow; no turnaround is stated.
- Apps registered on or after **2026-09-14** can get **403
  `PINNER_DATA_ACCESS_DENIED`** when reading data that belongs to an account
  other than the one that authorised the app (for example a group board). It is
  not retryable; boards the person owns still work.
