/**
 * THE ONE MAIL LAYOUT — a plain-text body and an HTML body with a single
 * button, in the studio's navy and gold (Prompt 17 refines the colours).
 * Every template builds both; a mail never goes out as HTML alone.
 */
const escape = (s: string): string => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface Rendered { subject: string; text: string; html: string }

export function layout(input: { subject: string; heading: string; paragraphs: string[]; button?: { label: string; href: string } }): Rendered {
  const text = [input.heading, '', ...input.paragraphs.flatMap((p) => [p, '']),
    ...(input.button === undefined ? [] : [`${input.button.label}: ${input.button.href}`, '']),
    '— CostumeAI Studio'].join('\n');
  const button = input.button === undefined ? '' : `<p style="margin:24px 0"><a href="${escape(input.button.href)}" style="background:#1b3a5c;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">${escape(input.button.label)}</a></p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#efe8d8;font-family:Inter,Arial,sans-serif;color:#1b2a3a">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#fffdf5">
<p style="margin:0 0 4px;font-family:Fraunces,Georgia,serif;font-size:20px;color:#1b3a5c">CostumeAI <span style="color:#c48a2c">Studio</span></p>
<h1 style="font-family:Fraunces,Georgia,serif;font-size:24px;color:#1b3a5c">${escape(input.heading)}</h1>
${input.paragraphs.map((p) => `<p style="font-size:15px;line-height:1.6">${escape(p)}</p>`).join('\n')}
${button}
</div></body></html>`;
  return { subject: input.subject, text, html };
}
