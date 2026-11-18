/**
 * `notify` — a message addressed to a person about something in the studio.
 * Further kinds (verify, reset, invite, care, receipt) are added beside this
 * file by the prompts that first send them, each a text and HTML pair through
 * `layout`.
 */
import { layout, type Rendered } from './layout.js';

export function notifyMail(input: { subject: string; heading: string; body: string; link?: { label: string; href: string } }): Rendered {
  return layout({
    subject: input.subject,
    heading: input.heading,
    paragraphs: input.body.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p !== ''),
    ...(input.link === undefined ? {} : { button: input.link }),
  });
}
