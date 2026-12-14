/**
 * PINTEREST'S EMBED SCRIPT, ANSWERED IN THE TEST. app/api/pinterest-embed draws a pin, board or profile with
 * Pinterest's own `pinit.js`; a test must not reach Pinterest, so the script is answered here with one that marks
 * what it was asked to draw, and every other Pinterest address is refused.
 *
 * The stub is served at Pinterest's address, so it passes the frame's own policy exactly as the real script does.
 */
import type { BrowserContext } from '@playwright/test';

const STUB = `document.querySelectorAll('a[data-pin-do]').forEach(function (a) {
  var d = document.createElement('div');
  d.setAttribute('data-testid', 'pinit-stub');
  d.setAttribute('data-pin-do', a.getAttribute('data-pin-do') || '');
  d.setAttribute('data-url', a.getAttribute('href') || '');
  d.style.height = '320px';
  d.textContent = 'Drawn by Pinterest';
  a.replaceWith(d);
});`;

/** Playwright runs the LAST matching route first, so the refusal is registered first and the stub after it. */
export async function pinitStub(context: BrowserContext): Promise<void> {
  await context.route(/^https:\/\/([a-z0-9-]+\.)*(pinterest\.com|pinimg\.com)\//, (r) => r.abort());
  await context.route('https://assets.pinterest.com/js/pinit.js', (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
}
