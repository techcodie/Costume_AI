# Promo fixtures — invented material only

Everything a promo tour uploads comes from here, or is drawn or written at
recording time (the sample book by `../book.ts`, the pictures by
`../../demo-art.mts`). **No real screenplay ever goes in this folder**, and no
line, name or title from one goes into a tour's captions.

| file | what it is |
|---|---|
| `web-series-episode.pdf` | An invented web-series episode about a fashion studio. Copied unchanged from the synthetic script set (`packages/screenplay-parser/test/synthetic/c-web-series-episode/script.pdf`, commit `449ac2d4` on `parser/synthetic-scripts`), where it was written so its correct breakdown is known. |
| `web-series-episode.truth.json` | That script's hand-written truth: six scenes, five speaking characters. `apps/web/unit/promo-tour.test.ts` checks the Scene Studio tour's choices against it. |

The truth is the source of truth. If a tour stops agreeing with it, fix the
tour; never edit the truth to make a test pass.
