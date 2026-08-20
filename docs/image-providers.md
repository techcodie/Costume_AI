# Image generation providers — research, August 2026

**Nothing here is built.** This is the provider decision for the costume-image
feature, with current numbers rather than priors. Prices verified against
official pricing pages on **2026-08-20**; blog aggregators disagreed with the
official pages on several points and were not used.

> **The cost per click is the design constraint**, exactly as it was for the
> mood eval. The founder asked for a per-costume button specifically to control
> it, so a price that only works at one image per costume is a different feature
> from one that survives three attempts.

---

## 1. The finding that changes the shortlist

**Two of the obvious candidates are disqualified before price is considered,
and one of them is disqualified by its own terms.**

### Black Forest Labs (FLUX) — RULED OUT on data use

The FLUX API Service Terms state that

> "the Company may use Inputs and Outputs to train and improve its artificial
> intelligence models."

and the terms **do not explicitly grant output ownership or commercial use** at
all. For this product the *input* is the problem, not the output: a costume
brief is derived from a client screenplay held under NDA, so the prompt itself
carries material we are contractually forbidden to disclose. A provider that
reserves the right to train on prompts cannot receive them.

This is the same rule as `packages/screenplay-parser/test/real/` — NDA material
does not leave, and a prompt is a way out that has no file path.

### Imagen 4 — GONE. Shut down 2026-08-17, three days ago

Google's pricing page lists Imagen 4 Fast / Standard / Ultra at
**$0.02 / $0.04 / $0.06** per image and marks them **deprecated, shut down
17 August 2026**. Any recommendation naming Imagen 4 is out of date. It has been
replaced by the Gemini image models below.

---

## 2. Current per-image cost — the viable options

| provider / model | per image | notes |
|---|---|---|
| **Gemini 3.1 Flash Lite Image** (Nano Banana 2 Lite) | **$0.0336** at 1K | cheapest credible option. **$0.0168** in batch |
| **Gemini 2.5 Flash Image** (Nano Banana) | **$0.039** | $0.0195 batch |
| **Gemini 3.1 Flash Image** (Nano Banana 2) | **$0.045** 0.5K · **$0.067** 1K · **$0.101** 2K · **$0.151** 4K | resolution is a price axis, not a flag |
| **Gemini 3 Pro Image** (Nano Banana Pro) | **$0.134** 1K/2K · **$0.24** 4K | $0.067 / $0.12 batch |
| **OpenAI gpt-image-2** | **$0.005–0.006** low · **$0.041–0.053** medium · **$0.165–0.211** high | token-billed, not per-image — see below |
| **OpenAI gpt-image-1-mini** | ~**$0.005** | legacy per-image pricing |
| FLUX.2 [pro] | $0.03 first megapixel, +$0.015/extra MP | **ruled out above regardless** |

**OpenAI bills images as output TOKENS, not per image**, which matters for
budgeting: gpt-image-2 emits 272 tokens at 1024×1024 low, 1056 medium, **4160
high**. The per-image figures above are that token count times $30/1M. A
resolution change is a ~15× cost change on the same button.

### What a per-costume button actually costs

Taking the real script measured earlier — 84 scenes, and the wardrobe on it
derives to tens of costumes:

| | 30 costumes, 1 image each | 30 costumes, 3 attempts each |
|---|---|---|
| Gemini 3.1 Flash Lite | **$1.01** | **$3.02** |
| Gemini 3.1 Flash Image, 1K | **$2.01** | **$6.03** |
| gpt-image-2 medium | **$1.23–1.59** | **$3.69–4.77** |
| Gemini 3 Pro Image, 2K | **$4.02** | **$12.06** |
| gpt-image-2 high | **$4.95–6.33** | **$14.85–18.99** |

For scale: the entire mood + costume-brief analysis of both scripts cost
**$0.0298**. **Images are two orders of magnitude more expensive than every
model call this product currently makes**, which is why the per-costume button
is the right shape and why a "generate all" button would need the same ceiling
treatment `assertUnderCeiling` got.

---

## 3. Flat, product-only garment images — the honest answer

**This is the constraint most likely to decide the feature, and the tooling
that advertises it does not do what we need.**

Every "ghost mannequin" product on the market — Photoroom, Pokecut, wearview,
Photta — is **image-to-image**. It takes a photograph of a real garment, on a
model or a mannequin, and removes the wearer. **We have no photograph.** Our
input is a text brief derived from a screenplay. None of that tooling applies.

For text-to-image, the lever is whether a model can be told *not* to include a
wearer, and the APIs split cleanly:

| | negative prompt |
|---|---|
| Gemini / Nano Banana | **none.** No `negativePrompt`, no seed, no cfg_scale, no sampler. Google's documented position is that the model should read natural language, and their guidance is to describe the intended scene positively rather than list exclusions |
| OpenAI gpt-image | **none.** Same generation family, same absence |
| Stable Diffusion / FLUX | `negative_prompt`, from classifier-free guidance — the only family where "no person, no mannequin" is a parameter rather than a hope |

So the one family that supports the constraint mechanically is the family ruled
out on NDA grounds.

**What this means, stated plainly: this needs a spike before it needs a
provider.** The question "does a flat garment-only render come back reliably
from a positive-only prompt" is answerable for about **$2** — twenty prompts
against Gemini 3.1 Flash Lite at $0.0336 — and no amount of further reading
answers it. Reliability here is not a documented property; it is a measurement,
and it is cheap.

**What I would measure:** N garment briefs × one prompt formulation, scored on
a single binary — *is there a person, mannequin or torso in the frame*. That is
the same shape as the mood eval, and for the same reason: a rate, from draws,
rather than an impression from three good-looking examples.

---

## 4. Resolution and aspect — his stated reason for avoiding models

| | sizes | limits |
|---|---|---|
| **OpenAI gpt-image-2** | 1024×1024, 1536×1024, 1024×1536, plus 2K and 4K variants | max edge **3840px**, dimensions in multiples of 16, aspect ratio **≤ 3:1**, total pixels between 655,360 and 8,294,400 |
| **Gemini 3.1 Flash Image** | 0.5K / 1K / 2K / 4K | resolution is a **billed tier**: 1K $0.067 → 4K $0.151 |
| **Gemini 3 Pro Image** | 1K / 2K / 4K | 4K is $0.24 |

**4K is available from both viable providers**, at roughly 2.3× the 1K price on
Gemini and ~4× on OpenAI's high tier. If zoom is the reason for wanting no
model in frame, the resolution is there — the cost of it is the decision, not
the availability.

---

## 5. Charges for a failed or refused generation

| | |
|---|---|
| **Google Gemini** | documented: **no charges accrue** for blocked or filtered requests |
| **OpenAI** | **not documented.** The image-generation guide does not say whether a moderation-blocked request is billed. Recorded as UNKNOWN rather than assumed to be free — this is exactly the shape of "unknown is never zero" |
| **FLUX** | no clause on billing for failed or blocked requests in the API service terms |

A refusal rate matters more here than in text: a costume brief describing
period military dress or a bloodied costume is an ordinary screenplay request
and an above-average moderation risk.

---

## 6. Storage and commercial licensing

| | ownership | training on our data | storage |
|---|---|---|---|
| **OpenAI** | assigns all right, title and interest in Output to the customer; will not claim copyright | **not trained on by default.** Abuse-monitoring logs kept ≤30 days | we download and store; nothing requires hotlinking |
| **Google Gemini** | Google claims no ownership; commercial use permitted | **paid tier: not used to improve products.** **Unpaid tier and AI Studio: IS used.** The tier is the control | ours to store |
| **FLUX** | not explicitly granted | **explicitly reserved** — trains on inputs and outputs | outputs behind time-limited retrieval URLs; download or lose them |

**Both viable providers watermark.** Gemini images carry **SynthID**, an
invisible watermark; OpenAI images carry **C2PA** content credentials, and
OpenAI has added SynthID alongside it. Neither is removable as a supported
option and neither affects visible quality — but a production circulating a
costume board should be told the images are detectable as AI-generated, because
somebody will eventually run one through a checker and it should not be a
surprise.

---

## 7. Recommendation

1. **Gemini 3.1 Flash Lite Image, $0.0336/image, paid tier**, for the spike and
   probably for the feature. Cheapest credible option, no charge for blocked
   requests, no training on paid-tier data, 4K available.
2. **gpt-image-2 as the fallback**, at medium quality. Comparable price,
   ownership terms are the clearest of the three, and API data is not trained
   on by default — but confirm the moderation-billing question before relying
   on it.
3. **FLUX is out** on NDA grounds regardless of price or negative-prompt
   support, and that is worth restating whenever somebody points out that it is
   the only one with `negative_prompt`.

**Do the $2 spike before choosing.** The provider comparison is settled enough;
the garment-without-a-wearer question is not, and it is the one that decides
whether this feature is worth building at all.

---

## Sources

- [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- [OpenAI image generation guide](https://developers.openai.com/api/docs/guides/image-generation)
- [OpenAI — your data](https://developers.openai.com/api/docs/guides/your-data)
- [OpenAI content provenance](https://developers.openai.com/api/docs/guides/content-provenance)
- [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- [Gemini API additional terms](https://ai.google.dev/gemini-api/terms)
- [Nano Banana image generation](https://ai.google.dev/gemini-api/docs/interactions/image-generation)
- [Google Cloud — Nano Banana prompting guide](https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-nano-banana)
- [SynthID — Google DeepMind](https://deepmind.google/models/synthid/)
- [Black Forest Labs pricing](https://bfl.ai/pricing)
- [FLUX API service terms](https://bfl.ai/legal/flux-api-service-terms)
- [fal.ai model pricing](https://fal.ai/docs/platform-apis/v1/models/pricing)

---

# The spike — run 2026-08-20

**20 images, $1.0643** (plus a $0.0532 single-image dry run first = **$1.1175**).
Every prompt built from a **real** entry in `costume_looks.items` — the itemised,
one-garment-per-entry, complexity-tiered structure the wardrobe already stores.
One prompt template for all twenty; tuning per garment would measure how well a
person can coax one image, which is not what the feature does.

**Run against `gpt-image-2` (medium, 1024×1024), NOT Gemini 3.1 Flash Lite.**
There is no Gemini key on this machine — `.env` carries OpenAI and Anthropic
only. gpt-image-2 is the documented fallback and the same generation family with
the same absence of negative prompting, so the capability question is the same
one; **the rates below are specific to this model.**

Cost per image came out at **$0.0532**, not the ~$0.032 the published token
table implied — 1756 output tokens rather than 1056. Worth carrying into any
budgeting: the medium tier costs about 65% more than the table suggests.

## Binary 1 — is there a person, mannequin, torso or partial body in frame?

**0 of 20. A clean sweep.** Every image is a flat, overhead, product-only shot
on a white background with no wearer of any kind, no dress form, no hanger.

This is the founder's requirement and **it is met**, from a positive-only prompt
with an exclusion clause in plain language, on a model with no negative-prompt
parameter. The concern that "some models fight it" did not materialise here.

## Binary 2 — is the garment recognisable as the item the entry names, alone?

**18 of 20 clear, 1 clear miss, 1 ambiguous.** Scored strictly: **18/20 (90%)**.

- **The miss is a DATA failure, not a model failure.** The entry names a small
  attached item and describes it *in context* — the model rendered the container
  instead of the item, alone and beautifully. The prompt was faithful to an
  entry that describes where something sits rather than what it is.
- **The ambiguous one** is an entry describing a garment worn as a different
  garment over other clothes. The model rendered the right object alone, but the
  material reads wrong.

## What the spike found that was not the question

**1. Several entries carry CONTEXT, not just an item.** "…beneath the coverall",
"…underneath", "…worn as a shawl over sweat clothes", "…(on shirt pocket)". The
model dropped the context correctly in most cases and followed it into the wrong
subject once. **The garment list was built for costing, where context is
harmless, and it is about to be used as an image prompt, where it is not.**

**2. Several entries are DISJUNCTIONS** — "boots or flats", "slippers or casual
shoes", "sweater or cardigan". The model picks one, silently. A costume
reference sheet showing one of two named options, with nothing saying a choice
was made, is the shape this codebase refuses everywhere else.

**3. THE MODEL INVENTS ATTRIBUTES THE ENTRY DOES NOT STATE** — colour, material,
finish. A t-shirt entry with no colour came back purple; an underwear entry with
no material came back red satin with lace. **This is the finding that matters
most.** An image is far more assertive than prose: a costume department handed a
purple t-shirt reference will source a purple t-shirt, and nothing in the script
said purple. It is the same failure as a rendered `Projects 12` — a confident
value where the truth is UNKNOWN — and it will be much harder to argue with,
because it is a photograph.

**4. Zero refusals in 20.** No moderation blocks on garment prompts, so the
refusal-billing question is not urgent — though it is still undocumented for
OpenAI.

## Verdict

**The capability is there.** Flat, product-only, no wearer, first try, 20 out of
20 — this does not gate the feature.

**What gates it is the input.** The garment list is good enough to cost from and
is not yet good enough to render from: it mixes items with context, offers
alternatives without choosing, and omits attributes the image will invent
anyway. Two of those are fixable in the extraction; the third is not fixable at
all and needs a UI answer — an image whose invented attributes are labelled as
invented, or a garment entry a person has confirmed before anything is drawn.

Images and contact sheets: `.local/garment-spike/` (gitignored — the prompts are
screenplay-derived). Per-garment results with token counts: `results.json`.


---

# Spike 2 — does shape-only survive contact? Run 2026-08-20

**12 images, $0.6399.** Six garments from the first spike — two structured, one
soft and draped, one workwear, one accessory, and one whose entry **specifies a
print** — each rendered two ways:

- **A · neutral photograph.** The same product shot, in undyed natural calico,
  no dye, no print, no metallic finish. Realistic drape, no colour claim.
- **B · technical flat.** The black-and-white CAD line drawing a wardrobe
  department already uses for construction. Asserts nothing about cloth *by
  construction*, not by instruction.

## The answer: the proposal is right about the board and wrong about the rule

**Neither treatment is washed out.** That was the risk and it did not
materialise — the neutral calico renders are genuinely usable shape references
with full drape and legible construction, and the technical flats are clean
industry-standard artefacts. **Usability is not the problem.**

**The problem is that both LOSE information the entry actually gave.**

Of the twenty garment entries in spike 1, **9 of 20 state a colour, material or
pattern** — "dark burgundy blazer", "black leather belt", "aloha shirt in a bold
print", "grey or charcoal knit sweater". That text is **script-derived. It is
not invention.** A neutral render throws it away.

In the six tested, four specified colour or material, and treatment A discarded
it in all four: the leather jacket lost its leather, the black belt lost black
and leather, the bold-print shirt came back plain.

**So the distinction that matters is not colour versus shape. It is SPECIFIED
versus UNSPECIFIED** — which is the distinction this codebase already draws
everywhere else, and the rule should be the same one: render what the entry
states, and mark what it does not.

## And the technical flat is worse, not better

It was the strongest candidate going in — the industry's own answer, older than
generative models. Measured, it has two faults:

1. **It drifts to a category archetype.** The gathered midi skirt came back as a
   denim A-line mini. The plain carpenter trousers came back as cargo trousers
   with six pockets. The flats are drawings of *the category*, not of the item.
2. **It moves invention from colour to CONSTRUCTION** — inventing pockets,
   topstitching and seam lines the entry never mentioned. That is worse for this
   purpose: construction is precisely what a shape reference is supposed to be
   authoritative about, so the invention lands exactly where it does most harm.

One point in its favour, and it is a real one: asked for a garment whose entry
specified a bold print, the flat **kept the print as line art** — shape and the
specified pattern, with no colour claim. That is the only output across both
spikes that held specified information without asserting unspecified
information.

## What this changes about the proposal

**Keep:** colour, fabric and finish belong on a palette and swatch board where a
person picks them. Costume departments already separate those boards and the
division is sound.

**Change:** "the image is a silhouette reference" is too blunt a rule, because
it discards script-derived colour in nearly half of all entries. The rule that
survives is:

> Render every attribute the entry STATES. Render nothing it does not. Where an
> attribute is unstated and the medium demands one, the image must SAY that the
> attribute was chosen by the renderer and not by the script.

The last clause is the unsolved part and it is a UI problem rather than a
prompting one — a caption, a swatch marked "not specified", a per-attribute
provenance line. It cannot be prompted away, because the medium requires the
commitment.

Images: `.local/garment-spike/silhouette/`, sheets `sil-1.png`, `sil-2.png`.


---

# Spike 3 — the tier. Run 2026-08-21

**12 images, $0.3577.** The same six garments as spike 2, the same prompts, once
at `low` and once at `medium`.

```
low     196 output tokens   $0.0064 each
medium 1756 output tokens   $0.0532 each     8.3x
```

## Scored on the same two binaries, plus the one that matters

| | low | medium |
|---|---|---|
| person, mannequin, torso in frame | **0 of 6** | **0 of 6** |
| recognisable as the item named | **6 of 6** | **6 of 6** |
| would a costume department accept it as a reference | **yes** | **yes** |

**There is nothing for the extra quality to buy.** What medium adds is shading
and micro-texture; a flat garment on white, used as a shape-and-style
reference, does not use either. On two of the six the low render was arguably
the better reference — a cleaner black leather jacket where medium produced
brown, and more legible tiering on a skirt.

**Resolution is unchanged.** Both are 1024×1024; `quality` is an internal effort
setting, not a size. Zoom — the founder's stated reason for wanting no model in
frame — is unaffected.

## What it changes

| 458 garments, a 35-costume feature | |
|---|---|
| medium | **$24.42** |
| **low** | **$2.93** |

**The per-garment button stops being a rationing device.** At $0.006 a press the
ceilings ($1.50 a costume, $30 a script) stop being the thing that shapes the
feature and go back to being what they should be — a backstop against a bug.

Default switched to `low`, pinned by a test, because a change to the tier is a
change to what the feature costs and should not happen by accident.

**No second provider.** Same key, same integration, same NDA review already
done — worth more than the tenths of a cent a fourth party might save.
