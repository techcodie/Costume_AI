# Pictures from a mood board's notes

On a mood board, people write remarks on pictures: a note under a picture, a
note when a picture is changed, and comments on pins. **Generate images from my
notes** turns those remarks into one written prompt and asks an image service
to draw from it. The pictures appear under the board, each labelled
**AI-generated**, with the day it was made. On a server with the test provider
(`IMAGE_PROVIDER=fake`) no model runs: the board says so above the button, and
each picture is labelled **Sample picture** and says nothing in it came from
the notes.

The prompt is built by code, not by a model (`apps/api/src/images/board-prompt.ts`).
The remarks are put in the order they were written, exact repeats are dropped
and counted, and the whole prompt is capped at 8,000 characters
(`BOARD_PROMPT_MAX`); notes that do not fit are counted and named as left out,
never cut halfway. Anyone can read the exact prompt first with **See the
prompt**. Hindi and Hinglish remarks are sent as written.

## It starts switched OFF

Migration 0234 adds a switch, **AI pictures from mood-board notes**, and sets it
off. It sits under the existing **AI pictures** switch: the button shows only
when both are on. While either is off the board says so in plain words and the
server answers `503 FEATURE_OFF` to the route.

## Switching it on

A ChatGPT subscription cannot be used here. The server needs an **API key**
from the OpenAI platform, and the key is billed per picture.

1. **Deploy migration 0234** with the rest of the release (the deploy runbook's
   migration step). Nothing is drawn by the migration.
2. **Check the key by name only.** The server reads `IMAGE_API_KEY` first, then
   `OPENAI_API_KEY`. Live is understood to have `OPENAI_API_KEY` already; this
   confirms it without printing it:

   ```sh
   docker compose -f docker-compose.prod.yml exec api sh -c 'test -n "$IMAGE_API_KEY$OPENAI_API_KEY" && echo key is set || echo NO KEY'
   ```

   `IMAGE_PROVIDER` may stay empty (empty means OpenAI). `fake` is ignored under
   production.
3. **Draw one picture by hand** with the smoke script, inside the API
   container. It sends three invented notes, keeps nothing in the database, and
   prints the model, the size, the tokens and the cost of that one picture:

   ```sh
   docker compose -f docker-compose.prod.yml exec api /app/node_modules/.bin/tsx /app/scripts/image-smoke.mts /tmp/image-smoke.png
   docker compose -f docker-compose.prod.yml cp api:/tmp/image-smoke.png ./image-smoke.png
   ```

   Open the PNG and look at it. If the script prints that the service refused
   the key (HTTP 401), the key is wrong. If it prints that the organisation
   must be verified, verify the organisation on the OpenAI platform and run it
   again. Any other failure is printed with the service's own words, with any
   echo of the key masked to its last four characters.
4. **Turn the switch on** in the admin's **Settings** page (`/admin/settings`),
   tab **Feature flags**: turn on **AI pictures from mood-board notes**, and
   **AI pictures** if it is off. While AI pictures is off, the board switch
   reads "On, but waits for AI pictures, which is off" rather than "Live for
   everyone".

To switch it off again, turn the same switch off. Pictures already made stay on
their boards.

## What is sent

Only the prompt text: the remarks, a sentence saying which framing (whole
outfit, close detail, cloth, or the garment on a dress form), and fixed
sentences asking for a real photograph with no person, face, hands, text or
logo. **No picture from the board is sent**, and no name of the project,
board, studio or person.

## What is stored, for every picture

| where | what |
|---|---|
| object storage | the PNG, under the studio's own folder, named by its SHA-256 |
| `org_files` | one `picture` row for that file |
| `image_generations` | the receipt: model, size `1024`, **the exact prompt sent**, input and output tokens, cost in US dollars |
| `moodboard_generations` (0234) | which board, which framing, **which notes were used** (by picture and note identity, not by text), and how many were left out or repeated |
| `usage_events` | one `image` event with the same tokens and cost |
| `reference_only_pictures` | the picture marked `moodboard_generated` the moment it is stored |
| `wallet_entries` | a spend of `CREDITS_PER_IMAGE` credits, **only** when the plan's monthly allowance is used up and the wallet paid |

The board's own pictures (`moodboard_images`) are not touched: generated
pictures are listed under the board, not mixed into it. `moodboard_generations`
cannot be edited or deleted by the app (UPDATE and DELETE are revoked); it goes
only when its board or project goes.

The board shows its newest 12 pictures and counts them all. Each kept
picture's answer carries the board's count as its own transaction left it
(`generatedTotal`; the board's lock means no other picture is kept meanwhile),
so the count is right before the board list is read again. The board shows
the largest of that count, the list's count and the pictures on screen:
pictures are never removed, so the largest is the newest. It never adds this
visit's pictures to the list's count, which once printed 16 for a board of 14.

A refusal or a failure at the image service stores nothing and costs no
credits.

## Never publishable

A generated picture is marked reference-only by a database trigger, in the
same transaction that stores it (0227's rule, origin `moodboard_generated`).
Every table a public page is built from (the Community's portfolios and
portraits, gig pictures, Marketplace pictures, and the CMS pictures behind the
public site, the Shop and Merchandise) refuses it with
`reference_only_picture`, whichever route asks. It is labelled **AI-generated** on the
board and in its alt text; the fake provider's pictures are labelled **Sample
picture** instead and carry the word SAMPLE in the image.

## What a picture costs

Only figures already in the codebase, with their dates:

| figure | value | where, and when it was read |
|---|---|---|
| price, text input | $5 per 1M tokens | `IMAGE_PRICES` in `apps/api/src/images/image-provider.ts`, read **2026-11-22** (`IMAGE_PRICES_VERIFIED_AT`) |
| price, image input | $8 per 1M tokens | same; not used here, as no picture is sent |
| price, output | $30 per 1M tokens | same |
| one picture, measured | **196 output tokens, $0.0064**, gpt-image-2, 1024 × 1024, low quality | `docs/image-providers.md`, *Spike 3 — the tier*, run **2026-08-21** (garment prompts; repeated in the comment on `IMAGE_QUALITY`) |

A picture's cost is `(input tokens × 5 + output tokens × 30) / 1,000,000`
dollars at the 2026-11-22 prices. A board's prompt is usually longer than the
garment prompts measured in Spike 3, so its input part is larger; the output
part is set by the size and quality, which are the same (`IMAGE_SIZE`
1024 × 1024, `IMAGE_QUALITY` low). **For today's price, check the provider's
price page.** A test (`image-provider.test.ts`) fails once the price table is
more than 90 days old, so it cannot go stale silently.

The real cost of every picture drawn is on its receipt, so it is read rather
than estimated:

```sql
select g.created_at, g.input_tokens, g.output_tokens, g.cost_usd
from moodboard_generations mg join image_generations g on g.id = mg.generation_id
order by g.created_at desc, g.id desc;
```

## When it fails, the board says why

| the board shows | when |
|---|---|
| Generating 1 of 2… | while each picture is being drawn |
| "The image service turned down the platform’s account (HTTP 403)…" | the service refused the platform's account (an organisation not yet verified, say); trying again will not help, so the platform team has to fix it |
| "The image service is not taking more pictures just now (HTTP 429)…" | a rate limit, or a spent quota, on the platform's account |
| "The image service failed (HTTP 500)…" or "…could not be reached…" | the service failed, or could not be reached in 180 seconds |
| "The image service declined these words, so nothing was drawn. Nothing was kept." | a safety refusal; nothing is stored or charged |
| "Image generation is not set up for this studio yet…" | no key on the server, said on the board before anybody clicks, with "See the prompt" still there; or the service refused the key (HTTP 401) |
| "Write a note, a change or a pin on a picture on this board first…" | the board has no remarks to draw from |
| the plan's own refusal, as every picture route gives it | the monthly allowance is used and the wallet is short (402) |
| "A picture for this board is already being drawn…" | two clicks at once on the same board (409) |
| "This production is archived — restore it to change it." | the board's production is archived (409); asked before anything is drawn or paid for |
| "This is turned off for now…" | either switch is off |
| "No answer came back, so whether this picture was made is not known…" | the connection dropped, or a server in front of the API gave up waiting (a 5xx without the API's own words); the board is read again, so a picture that was kept still shows |

The board stops at the first failure in a click and says how many of the
pictures asked for were made.

**The service's own words never reach a studio.** They are the platform's:
its organisation id, its rate limits and billing, the names of the platform's
variables, and the service's own echo of the key. A studio can act on none of
it. So the API tells the studio a fixed sentence chosen from the HTTP status
alone (`noPictureSentence` in `apps/api/src/images/provider.ts`) and writes the
service's words to its own log, as `the image service returned no picture`
with `imageStatus` and `imageReason`. To read why a picture failed on live:

```sh
docker compose -f docker-compose.prod.yml logs api | grep 'returned no picture'
```

**The server in front must wait as long as a picture can take.** nginx sits
in front of the web app on live (docker-compose.prod.yml), and nginx's own
default `proxy_read_timeout` is 60 seconds. A picture slower than that would be
cut off at nginx while the API goes on to draw, pay for and keep it; the board
then says the outcome is not known and reads the list again. The live nginx
file is not in this repository, so its value has not been checked: if it is
the default, raising it to about 190 seconds for the site (just over the
API's 180) avoids this.

The other picture buttons (a garment on the costume page, a look in the Look
studio, a hairstyle, an Image workspace brief, a Pinterest board) now say why
in the same fixed sentences, instead of "no picture" or an error code, and log
the service's own words the same way. Every
request to the service is abandoned after 180 seconds (`DRAW_TIMEOUT_MS`), so
a hung service cannot hold a request open.

## A garment the costume's look lists, drawn from the Look studio

The Look studio's second step (Costumes by scene) now lists, for each
character on screen, the garments in the costume's look (the current looks
row for that costume), each with its newest picture. **Draw this garment**
uses the costume page's own garment route, so the garment must be in the
look, the prompt is the garment template, and the spend and its ceilings are
the costume page's. The picture is stored once, in `costume_images`, and shows
on both pages, labelled **AI-generated** (or **Sample picture** from the test
provider). It sits under the **AI pictures** switch only. These garment
pictures are not mood-board work, so 0227's never-publishable mark is not
applied to them; that is unchanged from before.

On an archived production the garment route, the Look studio's own look
drawing and the board's button all answer "This production is archived —
restore it to change it." before the image service is asked. Before this,
the garment and look routes drew and paid first, and only the stored row
was refused.

A viewer or a guest is refused by the garment route itself (403, "Your role
on this studio can see garment pictures but not draw them."), before anything
is read or spent. The Look studio hides the button from them too, but before
this the route checked no role, so a viewer could spend the studio's
pictures by calling it directly.

## Tests

Ran on this branch (no database needed): the prompt builder
(`apps/api/test/board-prompt.test.ts`), the provider against a local stand-in
(`apps/api/test/image-provider.test.ts`), the reasons every other picture
route now gets (`apps/api/test/provider-failure.test.ts`), the Look studio's
garment captions (`apps/web/unit/look-garments.test.ts`), the switch chain
(`apps/api/test/feature-chain.test.ts`) and the board's labels and states
(`apps/web/unit/board-generations.test.ts`).

Written and needing a database or a browser to run: 0234's refusals in
`packages/db/test/constraints.test.ts`, the route in
`apps/api/test/moodboard-generations.test.ts`, the switch in
`apps/api/test/feature-switches.test.ts`, the Look studio's garment list in
`apps/api/test/look-studio.test.ts`, and the pages in
`apps/web/tests/moodboard-generate-from-notes.spec.ts` and
`apps/web/tests/look-garment.spec.ts` (with the fake provider).
