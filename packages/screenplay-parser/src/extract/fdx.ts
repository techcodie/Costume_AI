import type { ClassifiedLine, ElementType, RevisionInfo } from '../types.js';
import { decodeXmlEntities } from '../text-utils.js';
import { finishDocument, makeLine, type LineDraft } from './common.js';
import type { ExtractedDocument } from './types.js';

// ---------------------------------------------------------------------------
// Minimal XML scanner
// ---------------------------------------------------------------------------
//
// Final Draft emits machine-generated XML over a tiny element vocabulary, so a
// hand-written scanner is both sufficient and preferable to a dependency: we
// never have to trust a general parser's handling of a file we will feed it
// straight from a client. It handles start/end/self-closing tags, quoted
// attributes, comments, CDATA and the declaration. It does NOT handle
// namespaces, DTDs or processing instructions beyond skipping them, none of
// which appear in an .fdx.

interface Tag {
  kind: 'tag';
  name: string;
  attrs: Record<string, string>;
  closing: boolean;
  selfClosing: boolean;
}

interface TextNode {
  kind: 'text';
  value: string;
}

type Node = Tag | TextNode;

function scanXml(source: string): Node[] {
  const nodes: Node[] = [];
  let i = 0;
  const n = source.length;

  while (i < n) {
    const lt = source.indexOf('<', i);
    if (lt === -1) {
      const tail = source.slice(i);
      if (tail) nodes.push({ kind: 'text', value: tail });
      break;
    }
    if (lt > i) nodes.push({ kind: 'text', value: source.slice(i, lt) });

    // <!-- comment -->, <![CDATA[...]]>, <?xml ... ?>, <!DOCTYPE ...>
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      const value = source.slice(lt + 9, end === -1 ? n : end);
      nodes.push({ kind: 'text', value });
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (source.startsWith('<?', lt) || source.startsWith('<!', lt)) {
      const end = source.indexOf('>', lt);
      i = end === -1 ? n : end + 1;
      continue;
    }

    // Ordinary tag. Walk to '>' while respecting quoted attribute values.
    let j = lt + 1;
    let quote: string | null = null;
    while (j < n) {
      const ch = source[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j += 1;
    }
    if (j >= n) break;

    let body = source.slice(lt + 1, j);
    const closing = body.startsWith('/');
    if (closing) body = body.slice(1);
    const selfClosing = body.endsWith('/');
    if (selfClosing) body = body.slice(0, -1);

    const nameMatch = /^[^\s/>]+/.exec(body);
    const name = nameMatch ? nameMatch[0] : '';
    nodes.push({
      kind: 'tag',
      name,
      attrs: parseAttributes(body.slice(name.length)),
      closing,
      selfClosing,
    });
    i = j + 1;
  }
  return nodes;
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const key = match[1];
    const value = match[3] ?? match[4] ?? '';
    if (key) attrs[key] = decodeXmlEntities(value);
  }
  return attrs;
}

// ---------------------------------------------------------------------------
// Paragraph Type mapping
// ---------------------------------------------------------------------------

/**
 * Final Draft's paragraph vocabulary, mapped onto ours.
 *
 * "General" is Final Draft's catch-all for an unstyled paragraph and behaves
 * as action in every script we have seen. Anything unrecognised becomes
 * 'unknown' rather than being guessed at — a wrong declared type is worse
 * than an honest one, because layout analysis trusts it.
 */
const TYPE_MAP: Record<string, ElementType> = {
  'Scene Heading': 'slugline',
  Action: 'action',
  Character: 'character',
  Dialogue: 'dialogue',
  Parenthetical: 'parenthetical',
  Transition: 'transition',
  Shot: 'shot',
  General: 'action',
};

/**
 * Parse a Final Draft Length attribute into a count of eighths.
 *
 * Final Draft writes scene length the way the industry prints it: `"1 2/8"`
 * is one page and two eighths, `"6/8"` is six eighths, `"0"` is nothing.
 * This is Final Draft's own pagination measurement, so a value parsed here is
 * `eighthsSource: 'measured'` — strictly better than any estimate we could
 * derive from a format that has no vertical geometry.
 */
export function parseEighths(length: string): number | null {
  const match = /^\s*(?:(\d+)\s+)?(?:(\d+)\s*\/\s*8)?\s*$/.exec(length);
  if (!match) return null;
  const pages = match[1] ? Number.parseInt(match[1], 10) : 0;
  const eighths = match[2] ? Number.parseInt(match[2], 10) : 0;
  if (match[1] === undefined && match[2] === undefined) {
    const plain = Number.parseInt(length.trim(), 10);
    return Number.isFinite(plain) ? plain * 8 : null;
  }
  return pages * 8 + eighths;
}

/** Blocks whose contents are not screenplay body and are skipped wholesale. */
const SKIPPED_BLOCKS = new Set(['TitlePage', 'Watermarking', 'SmartType']);

export function extractFdx(source: string): ExtractedDocument {
  const nodes = scanXml(source);
  const lines: ClassifiedLine[] = [];
  const sceneNumbers = new Map<number, string>();
  const sceneLengths = new Map<number, number>();
  let revision: RevisionInfo | undefined;

  let skipDepth = 0;
  let skipName: string | null = null;

  let inContent = false;
  let dualGroup: string | null = null;
  let dualIndex = 0;
  let dualCueCount = 0;

  // Current paragraph state.
  let paragraphType: ElementType | null = null;
  let paragraphNumber: string | null = null;
  let paragraphEighths: number | null = null;
  let paragraphRevised = false;
  let paragraphBold = false;
  let paragraphText = '';
  let inParagraph = false;
  let inText = false;

  let currentPage = 1;

  const pushParagraph = (): void => {
    if (!inParagraph) return;
    inParagraph = false;
    const text = paragraphText.replace(/\s+/g, ' ').trim();
    const type = paragraphType ?? 'unknown';
    if (!text) {
      paragraphText = '';
      return;
    }

    // Inside a <DualDialogue>, the first speech is the left column and the
    // second is the right. Column is tracked separately from type: the left
    // column holds a Character line AND a Parenthetical AND Dialogue, so
    // "left" could never be the element type itself.
    let column: 'left' | 'right' | null = null;
    if (dualGroup !== null) {
      if (type === 'character') dualCueCount += 1;
      column = dualCueCount <= 1 ? 'left' : 'right';
    }

    const draft: LineDraft = {
      type,
      text,
      rawText: text,
      page: currentPage,
      blankBefore: 0,
      revisionMark: paragraphRevised,
      isBold: paragraphBold,
      declaredType: type,
      column,
      dualGroupId: dualGroup,
      confidence: 1,
      reason: `fdx:Paragraph[Type=${type}]${dualGroup ? ' dual' : ''}`,
    };
    const index = lines.length;
    lines.push(makeLine(index, draft));
    if (type === 'slugline' && paragraphNumber !== null) {
      sceneNumbers.set(index, paragraphNumber);
    }
    if (type === 'slugline' && paragraphEighths !== null) {
      sceneLengths.set(index, paragraphEighths);
    }
    paragraphText = '';
  };

  for (const node of nodes) {
    if (node.kind === 'text') {
      if (skipDepth > 0) continue;
      if (inText) paragraphText += decodeXmlEntities(node.value);
      continue;
    }

    const { name, attrs, closing, selfClosing } = node;

    if (skipDepth > 0) {
      if (!selfClosing && name === skipName) skipDepth += closing ? -1 : 1;
      if (skipDepth === 0) skipName = null;
      continue;
    }
    if (!closing && !selfClosing && SKIPPED_BLOCKS.has(name)) {
      skipDepth = 1;
      skipName = name;
      continue;
    }
    if (selfClosing && SKIPPED_BLOCKS.has(name)) continue;

    switch (name) {
      case 'Content':
        inContent = !closing;
        break;

      case 'DualDialogue':
        if (closing) {
          dualGroup = null;
          dualCueCount = 0;
        } else {
          dualIndex += 1;
          dualGroup = `dual-${dualIndex}`;
          dualCueCount = 0;
        }
        break;

      case 'Paragraph': {
        if (closing) {
          pushParagraph();
          break;
        }
        if (!inContent) break;
        // A Paragraph never nests; a missing close tag must not swallow the
        // next one.
        pushParagraph();
        inParagraph = true;
        paragraphText = '';
        paragraphRevised = false;
        paragraphBold = false;
        const declared = attrs['Type'] ?? '';
        paragraphType = TYPE_MAP[declared] ?? 'unknown';
        paragraphNumber = attrs['Number'] ?? null;
        paragraphEighths = null;
        if (selfClosing) pushParagraph();
        break;
      }

      case 'SceneProperties': {
        const page = Number.parseInt(attrs['Page'] ?? '', 10);
        if (Number.isFinite(page) && page > 0) currentPage = page;
        const length = attrs['Length'];
        if (length !== undefined) paragraphEighths = parseEighths(length);
        break;
      }

      case 'Text': {
        if (closing) {
          inText = false;
          break;
        }
        inText = !selfClosing;
        // Final Draft marks revised text by tagging the run, not the
        // paragraph, so one revised run makes the whole line revision-marked.
        if (attrs['RevisionID'] !== undefined) paragraphRevised = true;
        if ((attrs['Style'] ?? '').includes('Bold')) paragraphBold = true;
        break;
      }

      case 'Revision': {
        if (revision === undefined) {
          const color = attrs['Name'] ?? attrs['Color'];
          revision = {
            ...(attrs['Name'] ? { label: attrs['Name'] } : {}),
            ...(color ? { color: color.toUpperCase() } : {}),
          };
        }
        break;
      }

      default:
        break;
    }
  }
  pushParagraph();

  return finishDocument(lines, sceneNumbers, {
    sceneLengths,
    ...(revision ? { revision } : {}),
  });
}
