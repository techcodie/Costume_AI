# Promo videos: made from the app, posted by script

*Sources were read on 19 December 2026. Prices and platform rules change, so
read them again before the first paid clip or the first real post.*

## The short answer

**No video model runs on this laptop.** The laptop is an Apple M3 with 8 GB of
memory. The open video models we checked need more memory than that before
they make a single frame (details below). "Quick videos from a concept on the
laptop's own processor" is not something those models can do here.

**What does work here, and costs nothing per video:** the laptop films the real
app. A short text file (a "tour") says what to click and what each caption
says. The recorder opens the app, does those steps, adds title cards and
captions, and writes either of two versions:

- a wide one for YouTube and LinkedIn (the default)
- a vertical one for Instagram Reels and YouTube Shorts

Two of the tours leave their sample behind in the promo login (the script,
and a mood board the app cannot delete yet). So each version of those two
needs its own fresh promo login, and a person agrees to the pictures consent
in each.

A new video idea is a new tour file of about twenty lines, so there is no
Canva work. Three tours are written:

- Scene Studio: a script becomes a breakdown
- Research: a book on the shelf answers a question
- Mood boards: a board for one character

The recorder is written and its parts are tested, but it has not filmed the
app yet. The last section of this page says what is still to be tried.

**Posting is a script too.** It posts to YouTube, Instagram and LinkedIn. By
default it only checks and prints what it would send. It sends nothing until
someone runs it with `--post`. Nothing has been posted with it yet.

**AI clips are optional and paid.** If sir wants mood shots that are not the
app (fabric moving, a set at night), a cloud model makes them. The cost is
roughly US$1 to US$4 for 30 seconds of footage at the cheaper settings. Any
such clip has to be labelled as AI-made, and it can never be presented as what
the app produces.

## What sir needs to decide

1. **Which accounts post.**
   - Which YouTube channel and which Instagram account?
   - On LinkedIn, posting as his own profile needs only a permission LinkedIn
     gives without review. The company page needs a separate LinkedIn approval
     (see below).
2. **Approval or straight out.**
   - Today a video posts only when someone runs the post command, and YouTube
     uploads arrive private, so a person always looks first.
   - Should it stay that way, or should videos go out on a schedule with no
     check? The schedule is not built yet; it is a small addition.
3. **Installing ffmpeg.** This is a free video converter. Instagram and LinkedIn
   need it; YouTube does not.
4. **Where to film.**
   - Option one: the live site, with a separate promo login. The tours add a
     sample script, book and board to that account.
   - Option two: a copy running on the laptop.
5. **Paid AI clips.** Yes or no, and if yes, a monthly limit.
6. **Sound.** The videos are silent today. The choices are silent, his own
   licensed music, or a computer voice.
7. **What comes first.**
   - Which features should be filmed first?
   - What goes on the last frame? The site address?
   - English only, or Hindi too?
8. **A public place for Instagram's copy.**
   - Instagram fetches the video from a public web address. With the sign-in
     method this uses, it cannot be sent straight from the laptop.
   - The live site's storage would do.

## Why no model runs on this laptop

| Model | What its makers say it needs | Source |
|---|---|---|
| Wan2.2 TI2V-5B, the smallest Wan2.2 | "a GPU with at least 24GB VRAM (e.g, RTX 4090 GPU)"; "a 5-second 720P video in under 9 minutes" on that card | [github.com/Wan-Video/Wan2.2](https://github.com/Wan-Video/Wan2.2) |
| Wan2.2 A14B | "a GPU with at least 80GB VRAM" | same page |
| Wan2.1 T2V-1.3B, the smallest Wan | "requires only 8.19 GB VRAM"; "a 5-second 480P video on an RTX 4090 in about 4 minutes" | [github.com/Wan-Video/Wan2.1](https://github.com/Wan-Video/Wan2.1) |

This Mac has 8 GB (8,589,934,592 bytes) in total, and that memory is shared
with macOS and the browser. Even the smallest of them asks for more than the
whole machine has, on a graphics card far faster than this one. The arithmetic
gives the same answer: a 5-billion-parameter model stored at 2 bytes per
parameter is 10 GB of weights alone. Neither page says anything about Apple
computers or processor-only running.

## What AI clips cost, if sir wants them

All of these run in the cloud and are paid per second of video made. Prices
are for video without generated sound unless the row says otherwise.

| Model | Price per second | 30 seconds | Source |
|---|---|---|---|
| Veo 3.1 Lite, 720p | $0.03 | $0.90 | [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing) |
| Veo 3.1 Lite, 1080p | $0.05 | $1.50 | same |
| Veo 3.1 Fast, 1080p | $0.10 | $3.00 | same |
| Veo 3.1, 1080p | $0.20 ($0.40 with sound) | $6.00 ($12.00) | same |
| Runway gen4_turbo | 5 credits at $0.01 = $0.05 | $1.50 | [Runway API pricing](https://docs.dev.runwayml.com/guides/pricing/) |
| Runway gen4.5 | 12 credits = $0.12 | $3.60 | same |
| Gemini Omni 1.2 Flash, 720p, sound included | about $0.07 (Google's own estimate; billed by tokens; at most 15 s per clip) | about $2.10 | [Google AI Studio pricing](https://aistudio.google.com/docs/pricing) |

**One caution on the Veo rows.** Google's Vertex table lists these per "count"
and does not define the word in the part we read. A user on Google's developer
forum
[reported](https://discuss.ai.google.dev/t/veo-3-1-lite-pricing-shows-0-05-per-video-but-actually-costs-8-times-more/143844)
the bill arriving per second: an 8-second Lite clip billed at $0.40. So the
table reads them as per second. Check the first invoice.

OpenAI's Sora video API is not an option. Several reports say OpenAI shut it
down on 24 September 2026. That comes from news reports and not from OpenAI's
own page, which we did not open
([one such report](https://www.eesel.ai/blog/en/sora-2-in-the-api-reviews.md)).

On Instagram, a post can declare that it used AI through an optional
`is_ai_generated` field
([Instagram media reference](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media)).
Any clip a model made should be declared that way. The posting script does not
set the field today, because the recordings show the real app.

## How a video is made and posted

The commands run from the repository. Videos are written outside it to
`~/costume-promo-videos`, and nothing is ever written inside the repository.
Full options are in [`scripts/promo/README.md`](../scripts/promo/README.md).

```sh
# 0. Read every word each video will show, in order. Opens no browser.
#    This is the page to approve before anything is recorded.
pnpm exec tsx scripts/promo/record.mts --storyboard --format landscape

# 1. Check the tours against the rules. Opens no browser.
pnpm exec tsx scripts/promo/record.mts --check

# 2. Record. The app must be running; the recorder signs in as the promo account.
PROMO_EMAIL=... PROMO_PASSWORD=... \
  pnpm exec tsx scripts/promo/record.mts --tour scene-studio --format landscape

# 3. See what posting would do. Sends nothing.
pnpm exec tsx scripts/promo/publish.mts --video ~/costume-promo-videos/<name>.webm --to youtube,linkedin

# 4. Post.
pnpm exec tsx scripts/promo/publish.mts --video ~/costume-promo-videos/<name>.webm --to youtube --post
```

On 19 December the tour check gave these planned lengths:

| Tour | Vertical | Wide |
|---|---|---|
| Scene Studio | at least 36 s | at least 35 s |
| Research | at least 26 s | at least 26 s |
| Mood boards | at least 26 s | at least 26 s |

Recording one should take about as long as the video plays, plus the
sign-in. That is an estimate until the first real recording.

The tours follow the same honesty rules as the app.

- No caption says a model builds the breakdown.
- No number appears on screen unless the app drew it.
- The only scripts used are invented ones, never a client's.

The posting script keeps a few safeguards of its own.

- It posts only a file whose fingerprint matches the recording's own record.
  Its text is the captions the video showed.
- It refuses to post the same video to the same place twice unless someone
  passes `--again`.
- It never prints a key. Only the last four characters are shown.

## The one-time setup for each platform

All three accounts must be set up by somebody who holds them. Keys go in the
environment of the machine that posts, never in the repository.

### YouTube

Read: [videos.insert](https://developers.google.com/youtube/v3/docs/videos/insert),
[revision history](https://developers.google.com/youtube/v3/revision_history),
[Google OAuth](https://developers.google.com/identity/protocols/oauth2).

- **Setup.**
  - Create a Google Cloud project, turn on the YouTube Data API v3, and create
    an OAuth client of type "Desktop app". That gives `YOUTUBE_CLIENT_ID` and
    `YOUTUBE_CLIENT_SECRET`.
  - The channel owner signs in once to give upload permission (the
    `youtube.upload` scope). The sign-in script does this. It opens Google's
    page, waits for the owner to allow uploads, and saves all three values,
    including `YOUTUBE_REFRESH_TOKEN`, to a file only its owner can read,
    outside the repository:

    ```sh
    YOUTUBE_CLIENT_ID=... YOUTUBE_CLIENT_SECRET=... pnpm exec tsx scripts/promo/youtube-signin.mts
    set -a; . ~/.config/costume-promo/youtube.env; set +a   # before publishing
    ```

    It follows Google's desktop-app flow
    ([native apps](https://developers.google.com/identity/protocols/oauth2/native-app)):
    the browser comes back to this machine and the code is protected with
    PKCE. It has been tried offline, without a real Google account.
    Refusals and a cancelled sign-in work. The real exchange has not been
    tried.
- **Publish the consent screen.** Move it out of "Testing". Google issues
  refresh tokens that expire in 7 days to projects still in Testing.
- **Limits.** "default limits of 100 uploads per day". Uploads have their own
  quota since 1 June 2026.
- **Privacy.** Since 2 November 2026, uploads from unverified projects are "no
  longer restricted" to private. The script still uploads as private unless
  told otherwise.
- **Format.** The recording goes up as it is, with no conversion. A vertical
  video of three minutes or less becomes a Short.

### Instagram

Read: [content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing),
[token refresh](https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token).

- **Account.** It must be a professional account (Business or Creator).
- **App.** Create a Meta developer app using "Instagram API with Instagram
  Login". It needs the permissions `instagram_business_basic` and
  `instagram_business_content_publish`. No Facebook Page is needed.
- **Values.**
  - `INSTAGRAM_USER_ID`: the numeric account id.
  - `INSTAGRAM_ACCESS_TOKEN`: a long-lived token.
  - `IG_GRAPH_VERSION`: Meta's own examples show `v27.0`.
- **Token.** It lasts 60 days and can be refreshed once it is at least a day
  old. Refreshing is not automated yet.
- **Limit.** "100 API-published posts within a 24-hour moving period". The
  carousel part of the same page says 50.
- **The video needs a public address.** Instagram fetches the video itself.
  The script makes the MP4, someone puts it at a public `https` address, and
  the script downloads it back and refuses unless it is the identical file.
- **Converter.** ffmpeg is needed to make the MP4.
- **Unknown.** Meta's page lists both "Standard" and "Advanced" access. It does
  not say which one an app posting only to its own account needs. That will be
  found out during setup.

### LinkedIn

Read: [Videos API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api),
[Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api),
[Share on LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin),
[token lifetimes](https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens).

- **Personal profile.**
  - Create a LinkedIn developer app. Add two self-serve products:
    - "Share on LinkedIn", which gives `w_member_social`;
    - "Sign In with LinkedIn using OpenID Connect", which gives `openid` and
      `profile` and is used to find the person's id.
  - Get the token from LinkedIn's own
    [token generator](https://www.linkedin.com/developers/tools/oauth/token-generator)
    with those three scopes. That is `LINKEDIN_ACCESS_TOKEN`. LinkedIn's guide
    asks for an https address to receive a sign-in
    ([3-legged OAuth](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow)),
    which this machine does not have, so there is no sign-in script for
    LinkedIn as there is for YouTube.
  - `LINKEDIN_AUTHOR_URN` is `urn:li:person:` followed by the `sub` that
    LinkedIn's userinfo returns
    ([OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)).
    This prints it without printing the token:

    ```sh
    curl -s -H "Authorization: Bearer $LINKEDIN_ACCESS_TOKEN" https://api.linkedin.com/v2/userinfo \
      | python3 -c 'import json,sys; print("urn:li:person:" + json.load(sys.stdin)["sub"])'
    ```
- **Company page.**
  - It needs `w_organization_social`, and the person signing in must be an
    admin of the page.
  - That permission comes with LinkedIn's Community Management API, which
    LinkedIn has to grant. This is carried forward from our planning notes and
    was not re-read on 19 December.
- **Tokens.**
  - Access tokens last 60 days.
  - Refresh tokens are offered only to "approved Marketing Developer Platform
    (MDP) partners", so someone signs in again every 60 days.
- **Version.**
  - `LINKEDIN_VERSION` defaults to `202611`.
  - Version 202601 "will be sunset on January 15, 2027".
- **Format.** MP4 only, 3 seconds to 30 minutes, 75 KB to 500 MB. ffmpeg is
  needed.
- **Unconfirmed.** The self-serve page (last updated December 2023) still shows
  LinkedIn's older posting method. The script uses the newer Videos and Posts
  APIs, whose pages list `w_member_social`. The first real post will confirm
  that a self-serve app may use them.

## What is built, and what has not been tried

**Built and tested without a network or a browser:**

- the tour format and its rules
- the captions and the subtitle file
- the safety checks: where videos may be written, and which site may be filmed
- the three tours
- the posting rules
- all three platforms' request sequences, against a fake network

The tests also check that every button and panel a tour uses is still
marked the same way in the app, and still carries the details the tour looks
for. They cannot check every value the app shows, so a first recording can
still stop part-way; the recorder then keeps a screenshot of where.

**Not yet run:**

- **The recorder has never filmed the app.**
  - Record the wide version first. The vertical one uses the phone layout,
    where things move, and needs a second fresh promo login.
  - Chrome may send the vertical video's frames smaller than 1080 × 1920. If
    it does, the recorder refuses rather than writing a grey-edged video, and
    the vertical version needs another approach.
  - The browser's built-in encoder writes about 1 Mbit/s. Small text may blur
    while scrolling.
- **Nothing has been posted to any real account.**
- **Two things are still missing:**
  - there is no way yet to delete a sample mood board, so it stays on the
    promo account;
  - nothing runs these on a schedule yet. When sir decides how often posts
    should go out, that is a small addition.
