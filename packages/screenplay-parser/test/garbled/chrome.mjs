/**
 * Prints some of texts.json to PDF with Chrome, which labels the glyphs it does not map (/ActualText). See make.py.
 * Two are set in variable fonts, which Chrome embeds as drawings (Type 3) and not as font files.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const HERE = import.meta.dirname;
const { chromium } = createRequire(path.join(HERE, '../../../../apps/web/package.json'))('@playwright/test');
const texts = JSON.parse(readFileSync(path.join(HERE, 'texts.json'), 'utf8'));
const browser = await chromium.launch();
for (const [script, file] of [['devanagari', 'NotoSansDevanagari-VF.ttf'], ['telugu', 'NotoSansTelugu-VF.ttf'], ['arabic', 'NotoSansArabic.ttf']]) {
  const page = await browser.newPage();
  const font = readFileSync(path.join(process.argv[2], file)).toString('base64');
  await page.setContent(`<meta charset="utf8"><style>@font-face{font-family:F;src:url(data:font/ttf;base64,${font})}body{font:16px F}</style>`
    + `<body ${script === 'arabic' ? 'dir="rtl"' : ''}>${texts[script].map((t) => `<p>${t}</p>`).join('')}`);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: path.join(HERE, `${script}-chrome.pdf`) });
}
await browser.close();
