/**
 * The page's words as the chat reads them (lib/page-text.ts `readPageText`), over a page made of plain objects: a
 * heading, paragraphs, a list and inline words, so each block's ending is checked against its neighbours.
 */
import { describe, expect, it } from 'vitest';

import { readPageText, type PageNodes } from '../lib/page-text';

type Fake = { text: string } | { kind: 'skip' | 'block' | 'inline'; children: Fake[] };

const NODES: PageNodes<Fake> = {
  text: (n) => ('text' in n ? n.text : null),
  kind: (n) => ('kind' in n ? n.kind : 'inline'),
  children: (n) => ('children' in n ? n.children : []),
};

const t = (text: string): Fake => ({ text });
const block = (...children: Fake[]): Fake => ({ kind: 'block', children });
const inline = (...children: Fake[]): Fake => ({ kind: 'inline', children });
const skip = (...children: Fake[]): Fake => ({ kind: 'skip', children });
const read = (...children: Fake[]): string => readPageText(block(...children), NODES);

describe('each block ends a sentence', () => {
  it('a heading over a paragraph is two sentences, never the heading run into the next one', () => {
    expect(read(block(t('Fittings')), block(t('Fittings for the winter collection start at nine.'))))
      .toBe('Fittings.\nFittings for the winter collection start at nine.');
  });

  it('list items each end with a full stop; one that already ends a sentence is left as it is', () => {
    expect(read(
      block(t('What to bring')),
      block(block(t('Your measurements')), block(t('Two photographs!')), block(t('A deposit (cash or card)'))),
    )).toBe('What to bring.\nYour measurements.\nTwo photographs!\nA deposit (cash or card).');
  });

  it('closing punctuation inside quotes or brackets, a colon, and the Hindi full stop all count', () => {
    expect(read(block(t('She said “come at nine.”')), block(t('Timings:')), block(t('नौ बजे से।')), block(t('(Closed on Sunday.)'))))
      .toBe('She said “come at nine.”\nTimings:\nनौ बजे से।\n(Closed on Sunday.)');
  });

  it('inline words stay in their sentence, and the block that holds them is ended once', () => {
    expect(read(block(t('Hire a '), inline(t('lehenga')), t(' for a day')), block(t('Returns within a week'))))
      .toBe('Hire a lehenga for a day.\nReturns within a week.');
  });

  it('a block inside a block is ended once, and the outer block adds nothing after it', () => {
    expect(read(block(block(t('Sizes')), block(t('Small to extra large'))), block(t('Ask us'))))
      .toBe('Sizes.\nSmall to extra large.\nAsk us.');
  });

  it('an empty block and a skipped one add no full stop of their own', () => {
    expect(read(block(t('Contact')), block(), skip(t('Your email')), block(t(' ')), block(t('Call us on weekdays'))))
      .toBe('Contact.\nCall us on weekdays.');
  });
});
