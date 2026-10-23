# Moodboards

What exists, where it lives, and the decisions behind it. Built on the
`web/moodboards` branch; this document grows with each part of the build.

## Pinterest link import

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
