/**
 * PINTEREST, DRAWN BY PINTEREST (0227). `GET /api/pinterest-embed?url=<canonical address>&w=<px>` is a tiny page that
 * holds one Pinterest pin, board or profile and Pinterest's own widget script (`pinit.js`). The widget needs no app
 * and no approval, and draws only what is public on Pinterest; nothing it shows is stored here.
 *
 * THE PAGE IS SEALED. It is shown in an iframe sandboxed WITHOUT allow-same-origin (components/PinterestEmbed.tsx), so
 * Pinterest's script runs in an opaque origin: it cannot read the studio's pages, cookies or storage, and the studio's
 * own policy does not have to allow Pinterest's scripts anywhere else. It sits under /api/ because the middleware gives
 * every other path the studio's policy; this one carries its own, below, which allows Pinterest's two script hosts
 * and nothing else to run.
 *
 * THE ADDRESS IS RE-CHECKED HERE against the same three canonical shapes the database keeps
 * (`pinterest_links_url_canonical`), so this page cannot be pointed at anything but a Pinterest pin, board or profile.
 * Every character those shapes allow is safe inside an HTML attribute.
 *
 * Its height goes to the page that holds it by postMessage — a number, nothing else.
 */
import { randomBytes } from 'node:crypto';

const PIN = /^https:\/\/www\.pinterest\.com\/pin\/[0-9]{1,25}\/$/;
const BOARD = /^https:\/\/www\.pinterest\.com\/[A-Za-z0-9_]{3,30}\/[A-Za-z0-9_%.-]{1,120}\/$/;
const PROFILE = /^https:\/\/www\.pinterest\.com\/[A-Za-z0-9_]{3,30}\/$/;

/** Pinterest's own widget, and the host its data comes from. Nothing else may run in this page. */
const SCRIPT_HOSTS = 'https://assets.pinterest.com https://widgets.pinterest.com';

function policy(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${SCRIPT_HOSTS}`,
    'img-src https://*.pinimg.com https://log.pinterest.com data:',
    'media-src https://*.pinimg.com',
    "style-src 'unsafe-inline'",
    'connect-src https://*.pinterest.com',
    'frame-src https://*.pinterest.com',
    "base-uri 'none'",
    "form-action 'none'",
    // Only the studio's own pages may hold it.
    "frame-ancestors 'self'",
  ].join('; ');
}

export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const url = params.get('url') ?? '';
  const kind = PIN.test(url) ? 'pin' : BOARD.test(url) ? 'board' : PROFILE.test(url) ? 'profile' : null;
  if (kind === null) {
    return new Response('Not a Pinterest pin, board or profile address.', {
      status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' },
    });
  }
  const asked = Number(params.get('w'));
  const width = Number.isInteger(asked) ? Math.min(1100, Math.max(236, asked)) : 600;
  const nonce = randomBytes(16).toString('base64');
  const anchor = kind === 'pin'
    ? `<a data-pin-do="embedPin" data-pin-width="${width >= 600 ? 'large' : width >= 345 ? 'medium' : 'small'}" href="${url}" target="_blank" rel="noopener noreferrer">Open this pin on Pinterest</a>`
    : `<a data-pin-do="${kind === 'board' ? 'embedBoard' : 'embedUser'}" data-pin-board-width="${width - 16}" data-pin-scale-height="420" data-pin-scale-width="80" href="${url}" target="_blank" rel="noopener noreferrer">Open on Pinterest</a>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pinterest</title>
<style>html,body{margin:0;background:transparent;font:13px/1.4 system-ui,sans-serif;color:#555}body>a{display:inline-block;padding:10px 0;color:#b60000}</style>
</head><body data-kind="${kind}">${anchor}
<script nonce="${nonce}">(function(){var last=0;function post(){var h=Math.ceil(document.documentElement.scrollHeight);if(h!==last){last=h;parent.postMessage({type:'pinterest-embed-height',height:h},'*');}}
if('ResizeObserver' in window){new ResizeObserver(post).observe(document.body);}window.addEventListener('load',post);setInterval(post,1000);post();})();</script>
<script nonce="${nonce}" async defer src="https://assets.pinterest.com/js/pinit.js"></script>
</body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': policy(nonce),
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin',
      'cache-control': 'no-store',
    },
  });
}
