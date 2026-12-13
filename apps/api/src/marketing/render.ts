/**
 * ONE MARKETING EMAIL, ADDRESSED (0215). Sir's composer writes HTML with three
 * fill-ins, {name}, {city} and {unsubscribe}; here they become one person's.
 *
 * EVERY NEWSLETTER, OFFER AND WELCOME CARRIES A WORKING UNSUBSCRIBE LINK. Where
 * the HTML has no {unsubscribe}, a footer line with the link is added before
 * the closing body, so no campaign can go out without one. The plain-text part
 * (the outbox never sends HTML alone) is made from the same HTML and ends with
 * the link too.
 */
const esc = (s: string): string => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface Person { name: string; city: string | null; token: string }

export const unsubscribeUrl = (publicUrl: string, token: string): string => `${publicUrl.replace(/\/$/, '')}/unsubscribe?t=${encodeURIComponent(token)}`;

const FOOTER = (url: string): string =>
  `<p style="font-family:Arial,sans-serif;font-size:12px;color:#999999;text-align:center;margin:18px 0">`
  + `You get this because you are on Costume AI Studio. <a href="${esc(url)}" style="color:#999999">Unsubscribe</a></p>`;

/** The HTML with the unsubscribe link guaranteed: his {unsubscribe}, or a footer line added. */
export function withUnsubscribe(html: string): string {
  if (html.includes('{unsubscribe}')) return html;
  const line = FOOTER('{unsubscribe}');
  const at = html.search(/<\/body>/i);
  return at < 0 ? `${html}${line}` : `${html.slice(0, at)}${line}${html.slice(at)}`;
}

/**
 * {name}, {city} and {unsubscribe} filled for one person. Names and cities are escaped: they are typed by people.
 * A picture uploaded in the email designer is kept at the site's own address (/api/cms-image/<sha>, 0174); a mail
 * program has no site to resolve it against, so it is made whole here.
 */
export function personalise(html: string, p: Person, publicUrl: string): string {
  const site = publicUrl.replace(/\/$/, '');
  return withUnsubscribe(html)
    .replace(/(src|href)="\/api\/cms-image\/([0-9a-f]{64})"/g, (_m, attr: string, sha: string) => `${attr}="${esc(site)}/api/cms-image/${sha}"`)
    .replace(/\{name\}/g, esc(p.name))
    .replace(/\{city\}/g, esc(p.city ?? ''))
    .replace(/\{unsubscribe\}/g, esc(unsubscribeUrl(publicUrl, p.token)));
}

/** The subject line filled the same way (plain text, so nothing is escaped). */
export const personaliseSubject = (subject: string, p: Person): string =>
  subject.replace(/\{name\}/g, p.name).replace(/\{city\}/g, p.city ?? '').replace(/\{unsubscribe\}/g, '');

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** A readable plain-text version of an email's HTML: links kept as "text (address)", blocks as lines. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const words = label.replace(/<[^>]+>/g, '').trim();
      return words === '' || words === href ? href : `${words} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr|li|table|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_m, k: string) => ENTITIES[k] ?? '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
