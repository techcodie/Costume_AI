/**
 * SIR'S EMAIL DESIGNER, THE MODEL (Costume CMS, 14 December: EDD, EDL, EDF,
 * EDR, edzHtml): fourteen blocks, their fields, and the email HTML they make
 * — tables and inline styles, the way mail programs read it.
 *
 * Where this departs from his file:
 *   - His sample pictures (his drawn garments) are not ours to mail: a
 *     picture block is empty until a picture is uploaded or linked, and the
 *     canvas says so.
 *   - His sample products, prices and quote would go out as facts if nobody
 *     changed them, so those fields start empty and the canvas asks for them.
 *   - His links point at a domain that is not this site's; a new block links
 *     to the site the panel is open on.
 *   - {uid} is not offered: nobody here has such an ID.
 *   - His faint greys (the footer and its Unsubscribe link #999, a product's
 *     price and a quote's name #888) and the canvas's violet hints (#8a7fc0)
 *     were under the 4.5:1 text needs on their grounds; each is his hue,
 *     darkened only as far as it passes (the picture tour, 21 December). A
 *     colour somebody picks for a block is theirs and is kept.
 * Every value is escaped into the HTML; a link that is not http(s), mailto or
 * a fill-in is dropped.
 */

export type BlockType = 'header' | 'hero' | 'heading' | 'text' | 'image' | 'imgtext' | 'button' | 'divider' | 'spacer' | 'columns' | 'products' | 'quote' | 'social' | 'footer';
export type Block = { id: string; t: BlockType } & Record<string, string | number>;
export interface Design { bg: string; cbg: string; w: number; font: string; link: string; radius: number; blocks: Block[] }

export const LABEL: Record<BlockType, string> = {
  header: 'Header', hero: 'Hero banner', heading: 'Heading', text: 'Text', image: 'Picture', imgtext: 'Picture and text', button: 'Button',
  divider: 'Divider', spacer: 'Spacer', columns: 'Two columns', products: 'Products', quote: 'Quote', social: 'Social links', footer: 'Footer',
};
export const GLYPH: Record<BlockType, string> = {
  header: '▭', hero: '▣', heading: 'H', text: '¶', image: '▨', imgtext: '◧', button: '◉', divider: '―', spacer: '↕', columns: '▥', products: '▦', quote: '❝', social: '@', footer: '▁',
};
export const TYPES = Object.keys(LABEL) as BlockType[];

type FieldKind = 'txt' | 'area' | 'col' | 'num' | 'sel' | 'img';
export type FieldDef = readonly [string, string, FieldKind, (readonly string[])?];
const ALIGN = ['left', 'center', 'right'] as const;
const PAD: FieldDef[] = [['pt', 'Space above', 'num'], ['pb', 'Space below', 'num']];

/** His EDF: each block's fields, in his order and words. */
export const FIELDS: Record<BlockType, FieldDef[]> = {
  header: [['logo', 'Brand name', 'txt'], ['color', 'Text colour', 'col'], ['bg', 'Background', 'col'], ['align', 'Align', 'sel', ALIGN], ...PAD],
  hero: [['kicker', 'Small label', 'txt'], ['title', 'Headline', 'txt'], ['sub', 'Sub-line', 'txt'], ['btn', 'Button text (empty hides it)', 'txt'], ['link', 'Button link', 'txt'], ['bg', 'Gradient from', 'col'], ['bg2', 'Gradient to', 'col'], ['color', 'Text colour', 'col'], ['align', 'Align', 'sel', ALIGN], ...PAD],
  heading: [['text', 'Heading', 'txt'], ['size', 'Size', 'num'], ['color', 'Colour', 'col'], ['align', 'Align', 'sel', ALIGN], ['bg', 'Background', 'col'], ...PAD],
  text: [['text', 'Text', 'area'], ['size', 'Size', 'num'], ['color', 'Colour', 'col'], ['align', 'Align', 'sel', ALIGN], ['bg', 'Background', 'col'], ...PAD],
  image: [['src', 'Picture', 'img'], ['alt', 'Describe the picture', 'txt'], ['link', 'Link when clicked', 'txt'], ['round', 'Corner roundness', 'num'], ['bg', 'Background', 'col'], ...PAD],
  imgtext: [['src', 'Picture', 'img'], ['side', 'Picture on', 'sel', ['left', 'right']], ['title', 'Title', 'txt'], ['text', 'Text', 'area'], ['btn', 'Button text', 'txt'], ['link', 'Button link', 'txt'], ['color', 'Text colour', 'col'], ['bg', 'Background', 'col'], ...PAD],
  button: [['text', 'Button text', 'txt'], ['link', 'Link', 'txt'], ['bgc', 'Button colour', 'col'], ['color', 'Text colour', 'col'], ['round', 'Corner roundness', 'num'], ['align', 'Align', 'sel', ALIGN], ['bg', 'Background', 'col'], ...PAD],
  divider: [['color', 'Colour', 'col'], ['thick', 'Thickness', 'num'], ['bg', 'Background', 'col'], ...PAD],
  spacer: [['h', 'Height', 'num'], ['bg', 'Background', 'col']],
  columns: [['t1', 'Left title', 'txt'], ['x1', 'Left text', 'area'], ['t2', 'Right title', 'txt'], ['x2', 'Right text', 'area'], ['color', 'Text colour', 'col'], ['bg', 'Background', 'col'], ...PAD],
  products: [['title', 'Title', 'txt'], ['n1', 'Product 1', 'txt'], ['p1', 'Price 1', 'txt'], ['i1', 'Photo 1', 'img'], ['n2', 'Product 2', 'txt'], ['p2', 'Price 2', 'txt'], ['i2', 'Photo 2', 'img'], ['n3', 'Product 3', 'txt'], ['p3', 'Price 3', 'txt'], ['i3', 'Photo 3', 'img'], ['btn', 'Button text', 'txt'], ['link', 'Button link', 'txt'], ['bg', 'Background', 'col'], ...PAD],
  quote: [['text', 'Quote', 'area'], ['by', 'Said by', 'txt'], ['acc', 'Accent colour', 'col'], ['color', 'Text colour', 'col'], ['bg', 'Background', 'col'], ...PAD],
  social: [['ig', 'Instagram link (empty hides)', 'txt'], ['yt', 'YouTube link', 'txt'], ['wa', 'WhatsApp link', 'txt'], ['web', 'Website link', 'txt'], ['color', 'Link colour', 'col'], ['align', 'Align', 'sel', ALIGN], ['bg', 'Background', 'col'], ...PAD],
  footer: [['text', 'Footer text', 'area'], ['color', 'Text colour', 'col'], ['bg', 'Background', 'col'], ...PAD],
};

/** His EDD, less his sample pictures, products, quote and links (see the head of this file). */
function defaults(t: BlockType, site: string): Record<string, string | number> {
  switch (t) {
    case 'header': return { bg: '#ffffff', logo: 'Costume AI Studio', color: '#111111', align: 'center', pt: 18, pb: 18 };
    case 'hero': return { bg: '#6a4fd0', bg2: '#b24fc4', kicker: 'New this month', title: 'A headline that gets opened', sub: 'One line that says why it matters to {name}.', btn: 'Read more', link: site, color: '#ffffff', align: 'center', pt: 38, pb: 38 };
    case 'heading': return { text: 'Section heading', size: 24, color: '#111111', align: 'left', bg: '', pt: 16, pb: 6 };
    case 'text': return { text: 'Hi {name}, write your message here. Keep it short, warm and useful. You can use {city} to personalise it.', size: 15, color: '#444444', align: 'left', bg: '', pt: 6, pb: 10 };
    case 'image': return { src: '', alt: 'Picture', link: '', round: 12, bg: '', pt: 10, pb: 10 };
    case 'imgtext': return { src: '', side: 'left', title: 'Feature title', text: 'A short description that sits beside the picture.', btn: 'Learn more', link: site, color: '#333333', bg: '', pt: 14, pb: 14 };
    case 'button': return { text: 'Click here', link: site, bgc: '#111111', color: '#ffffff', round: 99, align: 'center', bg: '', pt: 14, pb: 14 };
    case 'divider': return { color: '#e8e4da', thick: 1, bg: '', pt: 12, pb: 12 };
    case 'spacer': return { h: 28, bg: '' };
    case 'columns': return { t1: 'Left column', x1: 'Text for the left column.', t2: 'Right column', x2: 'Text for the right column.', color: '#333333', bg: '', pt: 12, pb: 12 };
    case 'products': return { title: 'Handpicked for you', n1: '', p1: '', i1: '', n2: '', p2: '', i2: '', n3: '', p3: '', i3: '', btn: 'Shop now', link: site, color: '#222222', bg: '', pt: 14, pb: 14 };
    case 'quote': return { text: '', by: '', color: '#333333', acc: '#6a4fd0', bg: '#f8f6ff', pt: 18, pb: 18 };
    case 'social': return { ig: '', yt: '', wa: '', web: site, color: '#6a4fd0', align: 'center', bg: '', pt: 14, pb: 14 };
    case 'footer': return { text: 'Costume AI Studio', color: '#717171', bg: '#faf8f3', pt: 18, pb: 18 };
    default: return {};
  }
}

let seq = 0;
export const blockId = (): string => { seq += 1; return `b${Date.now().toString(36)}${seq.toString(36)}`; };
export const makeBlock = (t: BlockType, site: string): Block => ({ id: blockId(), t, ...defaults(t, site) }) as Block;
export const blankDesign = (): Design => ({ bg: '#f3f1ec', cbg: '#ffffff', w: 600, font: 'Arial, Helvetica, sans-serif', link: '#6a4fd0', radius: 16, blocks: [] });
export const FONTS: [string, string][] = [['Arial, Helvetica, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['Verdana, sans-serif', 'Verdana'], ['Trebuchet MS, sans-serif', 'Trebuchet'], ['Tahoma, sans-serif', 'Tahoma'], ['Courier New, monospace', 'Courier New']];

/** His starting layouts (EDSN), with words that make no claim nobody has checked. */
export const STARTERS: Record<string, string> = { blank: 'Blank', news: 'Newsletter', promo: 'Promotion', welcome: 'Welcome', launch: 'Product launch' };
export function starter(k: string, site: string): Block[] {
  const mk = (t: BlockType, o: Record<string, string | number> = {}): Block => ({ ...makeBlock(t, site), ...o }) as Block;
  if (k === 'news') {
    return [mk('header'), mk('hero', { title: 'This month on Costume AI Studio', sub: 'Hi {name}, here is what is new.', btn: 'Read the update' }), mk('image'), mk('text'),
      mk('columns', { t1: 'New looks', x1: 'Write about it here.', t2: 'From the community', x2: 'Write about it here.' }), mk('products'), mk('social'), mk('footer')];
  }
  if (k === 'promo') {
    return [mk('header'), mk('hero', { bg: '#e0457b', bg2: '#d98a1b', kicker: 'This week only', title: 'Your offer headline', sub: 'Say what the offer is, {name}.', btn: 'Claim the offer' }),
      mk('products', { title: 'Popular right now' }), mk('quote'), mk('button'), mk('footer')];
  }
  if (k === 'welcome') {
    return [mk('header'), mk('hero', { bg: '#1f9a52', bg2: '#2c9bb5', kicker: 'Welcome', title: 'Welcome aboard, {name}', sub: 'We are glad you joined Costume AI Studio.', btn: 'Complete my profile' }),
      mk('text', { text: 'Here is how to start:\n• Complete your profile\n• Explore the Design Studio\n• Post or find a gig' }),
      mk('imgtext', { title: 'Design Studio', text: 'Try period and modern looks on your own scenes.' }), mk('social'), mk('footer')];
  }
  if (k === 'launch') {
    return [mk('header'), mk('hero', { bg: '#2f7de1', bg2: '#0e9aa7', kicker: 'Just launched', title: 'Name what is new', sub: 'One line on why it matters.', btn: 'See how it works' }),
      mk('imgtext', { title: 'Step one', text: 'Say what to do first.' }), mk('imgtext', { side: 'right', title: 'Step two', text: 'Say what happens next.' }), mk('divider'), mk('button'), mk('footer')];
  }
  return [];
}

const esc = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nl = (v: unknown): string => esc(v).replace(/\n/g, '<br>');
const COLOUR = /^#[0-9a-fA-F]{3,8}$/;
/** A colour, or the fallback: a value that is not one never reaches a style attribute. */
const col = (v: unknown, d: string): string => (typeof v === 'string' && COLOUR.test(v) ? v : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(v, 2000)) : d);
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? v as T : d);
/** A link a mail may carry: http(s), mailto, a fill-in, or our own picture address. Anything else is dropped. */
export function safeLink(v: unknown): string {
  const s = String(v ?? '').trim();
  return /^(https?:\/\/|mailto:|\{unsubscribe\}$|\/api\/cms-image\/[0-9a-f]{64}$)/i.test(s) ? s : '';
}
const font = (d: Design): string => esc(FONTS.some(([f]) => f === d.font) ? d.font : FONTS[0]?.[0] ?? 'Arial');

/** The hint the canvas shows where a block is still empty; never part of the email. */
const hint = (canvas: boolean, text: string): string => (canvas ? `<div style="border:1px dashed #c9bdf3;border-radius:10px;padding:14px;text-align:center;color:#776ab6;font:12px Arial">${esc(text)}</div>` : '');

function td(b: Block, inner: string, pad = 28): string {
  return `<td style="background:${col(b['bg'], 'transparent')};padding:${num(b['pt'], 0)}px ${pad}px ${num(b['pb'], 0)}px;">${inner}</td>`;
}

function picture(src: unknown, alt: unknown, width: number, round: number, canvas: boolean, what: string): string {
  const s = safeLink(src);
  if (s === '') return hint(canvas, `Add ${what}: upload one or paste its link`);
  return `<img src="${esc(s)}" alt="${esc(alt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border-radius:${round}px;border:0">`;
}

/** His EDR, one table cell per block. `canvas` adds the hints for empty fields. */
export function renderBlock(b: Block, d: Design, canvas: boolean): string {
  const f = font(d);
  const align = pick(b['align'], ALIGN, 'left');
  const link = safeLink(b['link']);
  switch (b.t) {
    case 'header':
      return td(b, `<div style="text-align:${align};font:800 18px ${f};letter-spacing:.14em;text-transform:uppercase;color:${col(b['color'], '#111111')}">${esc(b['logo'])}</div>`);
    case 'hero': {
      const c = col(b['color'], '#ffffff');
      return `<td style="background:${col(b['bg'], '#6a4fd0')};background-image:linear-gradient(135deg,${col(b['bg'], '#6a4fd0')},${col(b['bg2'], '#b24fc4')});padding:${num(b['pt'], 38)}px 32px ${num(b['pb'], 38)}px;text-align:${align};color:${c}">`
        + `${b['kicker'] ? `<div style="font:600 12px ${f};letter-spacing:.16em;text-transform:uppercase;opacity:.85">${esc(b['kicker'])}</div>` : ''}`
        + `<h1 style="margin:10px 0 8px;font:800 30px/1.2 ${f};color:${c}">${esc(b['title'])}</h1><div style="font:15px/1.5 ${f};opacity:.93">${esc(b['sub'])}</div>`
        + `${b['btn'] ? `<div style="margin-top:22px"><a href="${esc(link || '#')}" style="background:#ffffff;color:#111111;text-decoration:none;padding:12px 26px;border-radius:99px;font:700 14px ${f};display:inline-block">${esc(b['btn'])}</a></div>` : ''}</td>`;
    }
    case 'heading':
      return td(b, `<h2 style="margin:0;font:800 ${num(b['size'], 24)}px/1.25 ${f};color:${col(b['color'], '#111111')};text-align:${align}">${esc(b['text'])}</h2>`);
    case 'text':
      return td(b, `<div style="font:${num(b['size'], 15)}px/1.65 ${f};color:${col(b['color'], '#444444')};text-align:${align}">${nl(b['text'])}</div>`);
    case 'image': {
      const img = picture(b['src'], b['alt'], 544, num(b['round'], 12), canvas, 'a picture');
      return td(b, link !== '' && img.startsWith('<img') ? `<a href="${esc(link)}">${img}</a>` : img);
    }
    case 'imgtext': {
      const left = b['side'] !== 'right';
      const im = `<td width="42%" valign="top" style="${left ? 'padding-right' : 'padding-left'}:18px">${picture(b['src'], '', 220, 12, canvas, 'a picture')}</td>`;
      const tx = `<td valign="middle" style="font:14px/1.6 ${f};color:${col(b['color'], '#333333')}"><div style="font:800 18px ${f};margin-bottom:6px">${esc(b['title'])}</div>${nl(b['text'])}`
        + `${b['btn'] ? `<div style="margin-top:12px"><a href="${esc(link || '#')}" style="color:${col(d.link, '#6a4fd0')};font:700 14px ${f};text-decoration:none">${esc(b['btn'])} →</a></div>` : ''}</td>`;
      return td(b, `<table width="100%" cellpadding="0" cellspacing="0"><tr>${left ? im + tx : tx + im}</tr></table>`);
    }
    case 'button':
      return td(b, `<div style="text-align:${align}"><a href="${esc(link || '#')}" style="background:${col(b['bgc'], '#111111')};color:${col(b['color'], '#ffffff')};text-decoration:none;padding:13px 28px;border-radius:${num(b['round'], 99)}px;font:700 14px ${f};display:inline-block">${esc(b['text'])}</a></div>`);
    case 'divider':
      return td(b, `<div style="border-top:${num(b['thick'], 1)}px solid ${col(b['color'], '#e8e4da')};line-height:0;font-size:0">&nbsp;</div>`);
    case 'spacer':
      return `<td style="background:${col(b['bg'], 'transparent')};height:${num(b['h'], 28)}px;line-height:${num(b['h'], 28)}px;font-size:0">&nbsp;</td>`;
    case 'columns': {
      const c = col(b['color'], '#333333');
      return td(b, `<table width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" valign="top" style="padding-right:10px;font:14px/1.6 ${f};color:${c}"><b style="font-size:15px">${esc(b['t1'])}</b><br>${nl(b['x1'])}</td>`
        + `<td width="50%" valign="top" style="padding-left:10px;font:14px/1.6 ${f};color:${c}"><b style="font-size:15px">${esc(b['t2'])}</b><br>${nl(b['x2'])}</td></tr></table>`);
    }
    case 'products': {
      const c = col(b['color'], '#222222');
      const items = [1, 2, 3].filter((i) => String(b[`n${i}`] ?? '').trim() !== '');
      if (items.length === 0) return td(b, hint(canvas, 'Add up to three products: a name, a price and a photo each'));
      return td(b, `${b['title'] ? `<div style="font:800 20px ${f};color:${c};margin-bottom:12px">${esc(b['title'])}</div>` : ''}<table width="100%" cellpadding="0" cellspacing="0"><tr>`
        + items.map((i) => `<td width="33%" valign="top" style="padding:0 5px;text-align:center">${picture(b[`i${i}`], '', 160, 10, canvas, 'a photo')}<div style="font:700 13px ${f};color:${c};margin-top:8px">${esc(b[`n${i}`])}</div><div style="font:13px ${f};color:#707070">${esc(b[`p${i}`])}</div></td>`).join('')
        + `</tr></table>${b['btn'] ? `<div style="text-align:center;margin-top:16px"><a href="${esc(link || '#')}" style="background:#111111;color:#ffffff;text-decoration:none;padding:11px 24px;border-radius:99px;font:700 13px ${f};display:inline-block">${esc(b['btn'])}</a></div>` : ''}`);
    }
    case 'quote':
      if (String(b['text'] ?? '').trim() === '') return td(b, hint(canvas, 'Write the quote and who said it'));
      return td(b, `<div style="border-left:4px solid ${col(b['acc'], '#6a4fd0')};padding:4px 0 4px 16px"><div style="font:italic 17px/1.55 ${f};color:${col(b['color'], '#333333')}">“${esc(b['text'])}”</div>${b['by'] ? `<div style="font:600 12px ${f};color:#707070;margin-top:8px">${esc(b['by'])}</div>` : ''}</div>`);
    case 'social': {
      const links = ([['ig', 'Instagram'], ['yt', 'YouTube'], ['wa', 'WhatsApp'], ['web', 'Website']] as const).filter(([k]) => safeLink(b[k]) !== '');
      if (links.length === 0) return td(b, hint(canvas, 'Add at least one link'));
      return td(b, `<div style="text-align:${align};font:600 13px ${f}">${links.map(([k, l]) => `<a href="${esc(safeLink(b[k]))}" style="color:${col(b['color'], '#6a4fd0')};margin:0 9px;text-decoration:none">${l}</a>`).join('')}</div>`);
    }
    case 'footer': {
      const c = col(b['color'], '#717171');
      return td(b, `<div style="text-align:center;font:12px/1.6 ${f};color:${c}">${nl(b['text'])}<br><a href="{unsubscribe}" style="color:${c}">Unsubscribe</a></div>`);
    }
    default:
      return '<td></td>';
  }
}

/** His edzHtml: the whole email. */
export function designHtml(d: Design): string {
  const rows = d.blocks.map((b) => `<tr>${renderBlock(b, d, false)}</tr>`).join('');
  const w = num(d.w, 600);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:${col(d.bg, '#f3f1ec')}">`
    + `<table width="100%" cellpadding="0" cellspacing="0" style="background:${col(d.bg, '#f3f1ec')}"><tr><td align="center" style="padding:24px 10px">`
    + `<table width="${w}" cellpadding="0" cellspacing="0" style="width:100%;max-width:${w}px;background:${col(d.cbg, '#ffffff')};border-radius:${num(d.radius, 16)}px;overflow:hidden">${rows}</table>`
    + '</td></tr></table></body></html>';
}

/** A design read back from the server, or null when it is not one. */
export function asDesign(v: unknown): Design | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o['blocks'])) return null;
  const blocks = (o['blocks'] as unknown[]).filter((b): b is Block => typeof b === 'object' && b !== null && TYPES.includes((b as { t?: BlockType }).t as BlockType) && typeof (b as { id?: unknown }).id === 'string');
  const base = blankDesign();
  return {
    bg: typeof o['bg'] === 'string' ? o['bg'] : base.bg, cbg: typeof o['cbg'] === 'string' ? o['cbg'] : base.cbg,
    w: typeof o['w'] === 'number' ? o['w'] : base.w, font: typeof o['font'] === 'string' ? o['font'] : base.font,
    link: typeof o['link'] === 'string' ? o['link'] : base.link, radius: typeof o['radius'] === 'number' ? o['radius'] : base.radius, blocks,
  };
}
