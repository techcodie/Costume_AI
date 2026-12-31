/**
 * The email builder's HTML, taken from sir's prototype: the six designs, the Builder's blocks, the form, and the
 * .eml draft. Mail apps only render tables and inline styles, which is why it is written as strings.
 */
export const TAGS = ['Proposal', 'Follow-up', 'Quote', 'Order', 'Payment', 'Meeting', 'Sample', 'Introduction', 'Thanks'] as const;

export interface Brand { name: string; tag: string; foot: string; accent: string }
/** An email's own colour, not this app's: it travels inside the message. */
export const FIRST_BRAND: Brand = { name: '', tag: '', foot: '', accent: '#1c3a63' };
export interface Recipient { name: string; email: string; company: string }

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** {{name}} and {{company}} are each recipient's own; to many at once they read "team". */
export function merge(text: string, r: Recipient | null, sender: string, brand: string, html = false): string {
  const e = html ? esc : (v: string): string => v;
  return text
    .replace(/\{\{name\}\}/gi, () => (r ? e(r.name) : 'team'))
    .replace(/\{\{company\}\}/gi, () => (r ? e(r.company || r.name) : 'your team'))
    .replace(/\{\{sender\}\}/gi, () => e(sender))
    .replace(/\{\{brand\}\}/gi, () => e(brand || 'our studio'));
}

export const DESIGNS = [['classic', 'Classic letter', 'Accent header, white page'], ['lookbook', 'Lookbook', 'Black header, gold line'], ['side', 'Side line', 'Accent bar on the left'], ['minimal', 'Minimal', 'Clean, thin top line'], ['gold', 'Gold border', 'Cream paper, serif name'], ['dark', 'Dark studio', 'Navy card, light text']] as const;

export function wrapDesign(id: string, body: string, br: Brand): string {
  const A = esc(br.accent), N = esc(br.name), T = esc(br.tag), F = esc(br.foot);
  const B = `<div style="font-size:14px;line-height:1.6">${body}</div>`;
  const O = (bg: string, inner: string, card = ''): string => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${bg}"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:600px;max-width:100%;font-family:Arial,Helvetica,sans-serif;color:#222;${card}">${inner}</table></td></tr></table>`;
  const R = (c: string, st: string): string => `<tr><td style="${st}">${c}</td></tr>`;
  if (id === 'classic') return O('#f3f0e8', R(`<div style="font-size:22px;font-weight:700">${N}</div><div style="font-size:12px;opacity:.85;margin-top:3px">${T}</div>`, `background:${A};color:#fff;padding:22px 28px`) + R(B, 'background:#fff;padding:28px') + R(F, 'background:#fff;padding:14px 28px 20px;border-top:3px solid #d9c28a;font-size:11px;color:#777'));
  if (id === 'lookbook') return O('#e9e6df', R(`<div style="font-size:26px;letter-spacing:.22em;text-transform:uppercase;font-weight:700">${N}</div><div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#d9c28a;margin-top:6px">${T}</div>`, 'background:#111;color:#fff;padding:30px 28px;text-align:center;border-bottom:3px solid #d9c28a') + R(B, 'background:#fff;padding:30px 32px') + R(F, 'background:#111;color:#bbb;padding:16px 28px;font-size:11px;text-align:center'));
  if (id === 'side') return O('#f6f4ef', R(`<div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:${A};font-weight:700">${N}</div><div style="height:12px"></div>${B}<div style="height:18px"></div><div style="font-size:11px;color:#888;border-top:1px solid #e5e0d4;padding-top:10px">${F}</div>`, `background:#fff;padding:28px 30px;border-left:7px solid ${A}`));
  if (id === 'minimal') return O('#fff', R(`<div style="font-size:15px;font-weight:700;color:${A}">${N}</div>`, `border-top:4px solid ${A};padding:16px 0 10px`) + R(B, 'padding:6px 0 12px') + R(F, 'border-top:1px solid #e5e0d4;padding:12px 0;font-size:11px;color:#888'));
  if (id === 'gold') return O('#faf3e6', R(`<div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:${A}">${N}</div><div style="font-family:Georgia,serif;font-style:italic;font-size:12px;color:#8a7240;margin-top:4px">${T}</div><div style="height:1px;background:#d9c28a;margin:16px 40px 0"></div>`, 'text-align:center;padding:26px 20px 4px') + R(B, 'padding:18px 36px 22px') + R(F, 'text-align:center;padding:0 20px 22px;font-size:11px;color:#8a7240'), 'background:#fffdf8;border:1px solid #d9c28a');
  return O('#0b1626', R(`<div style="font-size:20px;font-weight:700;color:#d9c28a;letter-spacing:.08em;text-transform:uppercase">${N}</div><div style="font-size:11px;color:#9fb0c8;margin-top:4px">${T}</div>`, 'padding:24px 28px 8px') + R(B, 'padding:12px 28px 24px;color:#e7edf6') + R(F, 'padding:14px 28px 22px;font-size:11px;color:#8294ad;border-top:1px solid #243a5c'), 'background:#16253d;color:#e7edf6');
}

export const designThumb = (id: string, br: Brand): string =>
  `<body style="margin:0;font-family:Arial,sans-serif">${wrapDesign(id, '<p style="margin:0 0 10px">Dear Ananya,</p><p style="margin:0 0 10px">Thank you for your time. Please find our proposal for the upcoming collection, with fabrics, timeline and budget.</p><p style="margin:0">Regards</p>', br)}</body>`;

/* ── Builder blocks ─────────────────────────────────────────────── */

export const BLOCKS = [['banner', 'Banner', 'Coloured headline'], ['heading', 'Heading', 'Section title'], ['text', 'Text', 'Paragraph'], ['two', 'Two columns', 'Side by side text'], ['steps', 'Steps', 'Three numbered steps'], ['table', 'Items table', 'Item, qty, price'], ['callout', 'Callout', 'Highlight box'], ['quote', 'Quote', 'Testimonial'], ['contact', 'Contact card', 'Phone and email'], ['rate', 'Rating', '1 to 5 click scale'], ['line', 'Divider', 'Thin line'], ['space', 'Spacer', 'Empty gap'], ['sign', 'Signature', 'Name and company']] as const;

const BAR = '<span class="dirx-bk" contenteditable="false"><button type="button" data-bk="up" title="Move up">↑</button><button type="button" data-bk="down" title="Move down">↓</button><button type="button" data-bk="del" title="Remove block">×</button></span>';
/** A block in the editor: its own bar to move or remove it, stripped before sending. */
export const block = (inner: string): string => `<div class="dirx-blk">${BAR}${inner}</div>`;
export const BLOCK_BAR = BAR;

export function blockHtml(kind: string, br: Brand, replyTo: string, radius: number, button?: { label: string; url: string }): string {
  const A = esc(br.accent);
  const link = (url: string): string => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
  switch (kind) {
    case 'banner': return `<div data-acc="bg" style="background:${A};color:#fff;padding:26px 24px;border-radius:6px;text-align:center"><div style="font:700 24px Arial,sans-serif">New collection is ready</div><div style="font-size:13px;margin-top:6px;opacity:.9">A short line under the headline</div></div>`;
    case 'heading': return `<h2 data-acc="color" style="margin:14px 0 6px;font:700 20px Arial,sans-serif;color:${A}">Section heading</h2>`;
    case 'text': return '<p style="margin:0 0 10px">Write your text here.</p>';
    case 'two': return '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="50%" valign="top" style="padding-right:10px"><b>Left column</b><br>Write something here.</td><td width="50%" valign="top" style="padding-left:10px"><b>Right column</b><br>Write something here.</td></tr></table>';
    case 'btn': return `<div style="text-align:center;margin:14px 0"><a href="${esc(link(button?.url || 'https://'))}" data-acc="bg" style="display:inline-block;background:${A};color:#fff;padding:11px 24px;border-radius:${radius}px;text-decoration:none;font-weight:700;font-size:14px">${esc(button?.label || 'View details')}</a></div>`;
    case 'table': {
      const c = 'border:1px solid #d9c28a;padding:7px 9px;';
      const h = `<td style="${c}background:#faf3e6;font-weight:700">`;
      const row = `<tr><td style="${c}">&nbsp;</td><td style="${c}">&nbsp;</td><td style="${c}">&nbsp;</td></tr>`;
      return `<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px"><tr>${h}Item</td>${h}Qty</td>${h}Price</td></tr>${row.repeat(3)}</table>`;
    }
    case 'callout': return `<div data-acc="border" style="background:#faf3e6;border-left:4px solid ${A};padding:12px 16px;border-radius:4px">Highlight an offer, a deadline or something important here.</div>`;
    case 'quote': return '<div style="border-left:3px solid #d9c28a;padding:6px 14px;margin:10px 0;font-style:italic;color:#555">“Add a short customer or partner quote here.”<br><span style="font-style:normal;font-size:12px;color:#888">Name, company</span></div>';
    case 'steps': return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${[1, 2, 3].map((n) => `<td width="33%" valign="top" style="padding:0 6px"><div data-acc="bg" style="width:28px;height:28px;line-height:28px;border-radius:14px;background:${A};color:#fff;text-align:center;font-weight:700">${n}</div><div style="margin-top:6px"><b>Step ${n}</b><br>Describe this step.</div></td>`).join('')}</tr></table>`;
    case 'contact': return `<div style="background:#faf3e6;border-radius:8px;padding:14px 18px;margin:10px 0"><b>Talk to us</b><br>+91 98xxx xxxxx<br>name@company.com<br><span style="font-size:12px;color:#777">${esc(br.foot)}</span></div>`;
    case 'rate': return `<div style="text-align:center;margin:12px 0"><div style="font-weight:700;margin-bottom:8px">How was your experience?</div>${[1, 2, 3, 4, 5].map((n) => {
      const st = `display:inline-block;background:${A};color:#fff;width:38px;line-height:34px;border-radius:${radius}px;text-decoration:none;font-weight:700;margin:0 3px`;
      return replyTo ? `<a href="mailto:${esc(replyTo)}?subject=${encodeURIComponent(`Rating ${n} out of 5`)}" data-acc="bg" style="${st}">${n}</a>` : `<span data-acc="bg" style="${st}">${n}</span>`;
    }).join('')}</div>`;
    case 'line': return '<hr style="border:0;border-top:1px solid #d9c28a;margin:16px 0">';
    case 'space': return '<div style="height:24px;line-height:24px">&nbsp;</div>';
    default: return `<p style="margin:14px 0 0"><b>{{sender}}</b><br>${esc(br.name)}<br><span style="font-size:12px;color:#777">${esc(br.foot)}</span></p>`;
  }
}

/* ── Form ───────────────────────────────────────────────────────── */

export const QUESTION_TYPES = [['short', 'Text answer', '✎'], ['long', 'Long answer', '¶'], ['choice', 'Multiple choice', '◉'], ['multi', 'Checkboxes', '☑'], ['drop', 'Selection', '▾'], ['num', 'Number', '#'], ['rate', 'Rating', '★'], ['rank', 'Ranking', '⇅'], ['yn', 'Yes / No', '✓'], ['date', 'Date picker', '▦'], ['loc', 'Location', '⌖']] as const;
export const hasOptions = (t: string): boolean => ['choice', 'multi', 'drop', 'rank'].includes(t);

export interface Question { id: string; t: string; q: string; opts: string; req: boolean }
export interface MailForm { title: string; intro: string; to: string; btn: string; qs: Question[]; radius: number; style: 'filled' | 'outline' | 'shadow'; icon: boolean; pos: 'left' | 'right' }

export function formHtml(f: MailForm, br: Brand): string {
  const R = f.radius, A = esc(br.accent);
  const look = f.style === 'filled' ? 'background:#f1ede3;border:1px solid #f1ede3;' : f.style === 'shadow' ? 'background:#fff;border:1px solid #e4dfd2;box-shadow:0 2px 5px rgba(0,0,0,.18);' : 'background:#fff;border:1px solid #cfc8b8;';
  const box = (g: string, text: string): string => {
    const ic = f.icon ? `<span style="color:${A};font-size:13px">${g}</span>` : '';
    return `<div style="${look}border-radius:${R}px;padding:9px 12px;font-size:12.5px;color:#8a8a8a;margin-top:6px">${f.pos === 'right' ? `<span style="float:right">${ic}</span>${text}` : `${ic}${ic ? '&nbsp; ' : ''}${text}`}</div>`;
  };
  const pill = (x: string, extra: string): string => `<span style="${look}display:inline-block;border-radius:${R}px;font-size:12.5px;color:#555;${extra}">${x}</span>`;
  const options = (q: Question): string[] => q.opts.split('\n').map((s) => s.trim()).filter(Boolean);
  const body = (q: Question): string => {
    const o = options(q);
    switch (q.t) {
      case 'short': return box('✎', 'Type your answer');
      case 'long': return box('¶', 'Type your answer') + box('', '&nbsp;');
      case 'num': return box('#', 'Enter a number');
      case 'date': return box('▦', 'DD / MM / YYYY');
      case 'loc': return box('⌖', 'City, state or address');
      case 'choice': return o.map((x) => box('○', esc(x))).join('');
      case 'multi': return o.map((x) => box('☐', esc(x))).join('');
      case 'drop': return box('▾', `Select one: ${esc(o.join(', '))}`);
      case 'rank': return o.map((x, i) => box(String(i + 1), esc(x))).join('');
      case 'yn': return `<div style="margin-top:6px">${['Yes', 'No'].map((x) => pill(x, 'padding:8px 22px;margin-right:8px')).join('')}</div>`;
      default: return `<div style="margin-top:6px">${[1, 2, 3, 4, 5].map((n) => pill(String(n), 'width:34px;padding:8px 0;text-align:center;margin-right:6px')).join('')}</div>`;
    }
  };
  let t = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #d9c28a;border-radius:${Math.max(R, 4)}px;background:#fff;font-family:Arial,Helvetica,sans-serif"><tr><td style="padding:18px 20px"><div data-acc="color" style="font:700 18px Arial,sans-serif;color:${A}">${esc(f.title)}</div><div style="font-size:13px;color:#666;margin:4px 0 14px">${esc(f.intro)}</div>`;
  f.qs.forEach((q, i) => { t += `<div style="margin:0 0 14px"><div style="font-weight:700;font-size:13px;color:#222">${i + 1}. ${esc(q.q || 'Question')}${q.req ? ' <span style="color:#c0392b">*</span>' : ''}</div>${body(q)}</div>`; });
  if (f.to) {
    let reply = `${f.title}\n\n`;
    f.qs.forEach((q, i) => {
      const o = options(q);
      reply += `${i + 1}. ${q.q}${q.req ? ' *' : ''}\n${o.length && hasOptions(q.t) ? `   Options: ${o.join(' / ')}\n` : q.t === 'rate' ? '   Rate 1 to 5\n' : q.t === 'yn' ? '   Yes / No\n' : ''}   Answer: \n\n`;
    });
    t += `<div style="margin-top:6px"><a href="mailto:${esc(f.to)}?subject=${encodeURIComponent(`Answers: ${f.title}`)}&amp;body=${encodeURIComponent(reply)}" data-acc="bg" style="display:inline-block;background:${A};color:#fff;padding:11px 24px;border-radius:${R}px;text-decoration:none;font-weight:700;font-size:14px">${esc(f.btn || 'Send my answers')}</a></div>`;
  }
  return `${t}<div style="font-size:11px;color:#999;margin-top:10px">${f.to ? 'The button opens a reply with the questions ready. You can also just reply to this email.' : 'Please reply to this email with your answers.'}</div></td></tr></table>`;
}

/* ── Text ───────────────────────────────────────────────────────── */

export const textToHtml = (t: string): string => t.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

/** The prototype's plain rules for "Tidy up": shorthand spelt out, sentences capitalised, a greeting and a sign-off. */
export function tidy(body: string): string {
  const rules: readonly (readonly [RegExp, string])[] = [[/\bpls\b|\bplz\b/gi, 'please'], [/\bthx\b|\bthanx\b/gi, 'thank you'], [/\bu\b/gi, 'you'], [/\bur\b/gi, 'your'], [/\basap\b/gi, 'at the earliest'], [/\bcan't\b|\bcant\b/gi, 'cannot'], [/\bwon't\b/gi, 'will not'], [/\bdon't\b|\bdont\b/gi, 'do not'], [/\bI'm\b|\bim\b/g, 'I am'], [/\bI'll\b/g, 'I will'], [/\bwanna\b/gi, 'would like to'], [/\bgonna\b/gi, 'am going to'], [/\bhey\b|\bhi\b/gi, 'Hello']];
  let t = body.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  for (const [from, to] of rules) t = t.replace(from, to);
  t = t.replace(/(^|[.!?]\s+|\n)([a-z])/g, (_m, a: string, c: string) => a + c.toUpperCase()).replace(/\bi\b/g, 'I');
  if (!/[.!?:,]$/.test(t) && !/regards,?\s*\n.*$/i.test(t)) t += '.';
  if (!/^(dear|hello|hi|good)/i.test(t)) t = `Dear {{name}},\n\n${t}`;
  if (!/(regards|sincerely|thanks|thank you)[,.]?\s*(\n|$)/i.test(t)) t += '\n\nRegards,\n{{sender}}';
  return t;
}

/* ── .eml draft: the only route that carries attachments ────────── */

const b64 = (s: string): string => { let out = ''; for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b); return btoa(out); };
const wrap = (s: string): string => s.replace(/(.{76})/g, '$1\r\n');

export function emlDraft(to: readonly string[], subject: string, text: string, html: string, files: readonly { name: string; type: string; base64: string }[]): string {
  const outer = '=_mixed_costume', inner = '=_alt_costume';
  const part = (type: string, body: string): string => `--${inner}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64(body))}\r\n`;
  const attachments = files.map((f) => `--${outer}\r\nContent-Type: ${f.type || 'application/octet-stream'}\r\nContent-Disposition: attachment; filename="${f.name.replace(/["\r\n]/g, '_')}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(f.base64)}\r\n`).join('');
  return `X-Unsent: 1\r\n${to.length > 1 ? 'Bcc' : 'To'}: ${to.join(', ').replace(/[\r\n]/g, '')}\r\nSubject: =?utf-8?B?${b64(subject)}?=\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${outer}"\r\n\r\n--${outer}\r\nContent-Type: multipart/alternative; boundary="${inner}"\r\n\r\n${part('text/plain', text)}${part('text/html', html)}--${inner}--\r\n${attachments}--${outer}--\r\n`;
}
