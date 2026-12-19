/**
 * A TOUR AS A PERSON READS IT: every word that will be on screen, in order,
 * with what happens between them. For sir to approve the words of a video
 * before anybody records it — the words are the part that needs a person;
 * the clicking is the recorder's job.
 *
 * `record.mts --storyboard` prints it and opens no browser. It is built from
 * the same steps the recorder films (`stepsFor`), so it cannot describe a
 * different video from the one that would be made. Waits, pauses and other
 * steps nobody sees are left out.
 */
import { FORMATS } from './formats';
import { describe as describeTarget } from './select';
import { fileNameOf, stepsFor, type FormatId, type Step, type Tour } from './tour';

const pad = (label: string): string => `  ${label.padEnd(7)}`;
const more = (text: string): string => `${' '.repeat(9)}${text}`;

/** One step as storyboard lines; empty for a step nobody sees. */
function linesFor(step: Step): string[] {
  switch (step.kind) {
    case 'card': return [`${pad('CARD')}${step.title}`, ...(step.subtitle === undefined ? [] : [more(step.subtitle)])];
    case 'caption': return [`${pad('SAYS')}${step.text}${step.provenance === 'model' ? '   [describes model output]' : ''}`];
    case 'clearCaption': return [`${pad('does')}clears the caption`];
    case 'goto': return [`${pad('does')}opens ${step.path}`];
    case 'click': return [`${pad('does')}clicks ${describeTarget(step.target)}`];
    case 'type': return [`${pad('does')}types "${step.text}" into ${describeTarget(step.target)}`];
    case 'press': return [`${pad('does')}presses ${step.key} in ${describeTarget(step.target)}`];
    case 'select': return [`${pad('does')}chooses "${step.label}" in ${describeTarget(step.target)}`];
    case 'upload': return [`${pad('does')}uploads ${fileNameOf(step.file)}`];
    case 'scrollTo': return [`${pad('does')}scrolls to ${describeTarget(step.target)}`];
    case 'scrollBy': return [`${pad('does')}scrolls the page`];
    case 'highlight': return [`${pad('does')}rings ${describeTarget(step.target)}${step.label === undefined ? '' : ` labelled "${step.label}"`}`];
    case 'waitFor':
    case 'waitCount':
    case 'pause':
    case 'remember':
      return [];
  }
}

export function storyboard(tour: Tour, format: FormatId): string {
  const f = FORMATS[format];
  // Each `why` is what the recorder says when it refuses to start, so it is labelled as exactly that.
  const needs = tour.requires.map((r) => `If it refuses to start: ${r.why}`);
  return [
    `${tour.title} (${format}, ${f.video.width} x ${f.video.height})`,
    `Starts at ${tour.start}.`,
    ...needs,
    '',
    ...stepsFor(tour.steps, format).flatMap(linesFor),
    `${pad('END')}${tour.endCard.title}`,
    more(tour.endCard.tagline),
  ].join('\n');
}
