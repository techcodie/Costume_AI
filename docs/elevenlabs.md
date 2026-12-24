# ElevenLabs for the natural voice and for listening

The client asked for a warm, human voice (assistant v2, tab 08) and named ElevenLabs as the service to trust. The API
can now use ElevenLabs in two places, each switched on by its own setting:

| Setting | What it changes | What stays as it was |
|---|---|---|
| `SPEECH_PROVIDER=elevenlabs` | Answers read aloud (Talk, the floating helper, the Ask page, Test voice in the admin) use an ElevenLabs voice. | The natural-voice switch still decides whether the voice is used at all. Visitors who are not signed in still hear the browser's voice. |
| `TRANSCRIBE_PROVIDER=elevenlabs` | Voice notes in the chat, and the few seconds the chat corner records in a browser that cannot listen itself, are turned into words by ElevenLabs. | **Video transcripts.** They need a database update first (see "Not yet" below), so they stay on OpenAI's service, or `TRANSCRIBE_BASE_URL`'s. |

Leaving either setting empty keeps OpenAI. The two can be set separately.

## The variables

Set these in the server's `.env`. Check each by its name; never print a value.

| Variable | Needed for | Meaning |
|---|---|---|
| `SPEECH_PROVIDER` | the voice | Empty for OpenAI, or `elevenlabs`. |
| `TRANSCRIBE_PROVIDER` | listening | Empty for OpenAI (or the service at `TRANSCRIBE_BASE_URL`), or `elevenlabs`. |
| `ELEVENLABS_API_KEY` | both | The ElevenLabs key. The OpenAI key is never sent to ElevenLabs. |
| `ELEVENLABS_VOICE_ID` | the voice | The id of the voice that reads answers aloud, copied from the ElevenLabs voice library. There is no default: someone has to choose the voice. |
| `ELEVENLABS_MODEL` | the voice | Optional. Default `eleven_multilingual_v2` (29 languages, Hindi among them). `eleven_flash_v2_5` is half the price and faster, also with Hindi. |
| `TRANSCRIBE_MODEL` | listening | Optional with `TRANSCRIBE_PROVIDER=elevenlabs`. Default `scribe_v3`. The live models (`scribe_v3_live`, `scribe_v2_realtime`) are refused: a recording cannot be sent to them. |
| `ELEVENLABS_API_BASE` | tests only | A local stand-in's address. Ignored under `NODE_ENV=production`; never set it on a server. |

Restart the API after changing them.

## Checking it worked

1. `/admin ▸ Settings ▸ Feature flags`, beside **Natural voice for answers read aloud**: the line names the voice in use,
   for example "ElevenLabs natural voice (eleven_multilingual_v2, voice …a1b2)". Press **Test voice** to hear one line.
   When it cannot be used it says why in plain words: a missing setting, a refused key, a voice the account cannot use,
   no credit left on the account, or its rate limit.
2. `/admin ▸ Settings ▸ Integrations`: **ElevenLabs voice and listening** reads as set up once `ELEVENLABS_API_KEY` is.
3. Every page that reads aloud says "Voice by ElevenLabs: an AI-generated voice, not a person. Answers read aloud are
   sent to ElevenLabs to be spoken."

## Cost

Read on 2026-12-24 at https://elevenlabs.io/pricing/api (list prices, the same on every plan):

- Voice: $0.08 per 1,000 characters for Multilingual v2, v3 and v4; $0.04 for Flash and Turbo.
- Listening: $0.20 an hour for Scribe v3 and v2, billed by the second.

What is spent is recorded at these prices: the voice and the chat corner's listening in the spend ledger as `speech`,
a voice note against its website's monthly assistant limit, as OpenAI's are. A model with no price on file is recorded
as unknown, never as free. A plan's included characters can make the money actually paid lower than what is recorded.
The prices carry their date in the code, and a test fails once they are older than 90 days, so they are read again.

## Not yet

- **Video transcripts through ElevenLabs.** Each transcription job records its service, and the database accepts only
  `openai`, `compat` and `fake` there. Until a migration adds `elevenlabs`, a video asked for under
  `TRANSCRIBE_PROVIDER=elevenlabs` is refused with a plain reason and nothing is queued. The code that sends a video's
  sound to ElevenLabs and times its lines is written and tested; only the database change is missing.
- Nothing here has been tried against ElevenLabs itself: every test uses a local stand-in.

## Going back

Empty `SPEECH_PROVIDER` and `TRANSCRIBE_PROVIDER` (or remove the lines) and restart the API. The ElevenLabs variables
may stay; nothing reads them then.
