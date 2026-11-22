/**
 * THE SCAN BEHIND `links-from-registry.spec.ts`, kept out of the spec so it can
 * be tested on its own sources (and run from a script while rewriting links).
 *
 * ── IT READS CODE, NOT TEXT ──
 *
 * A regex over a file matches a comment that merely MENTIONS a route — "never
 * write `/characters/${id}` by hand" — which is the careful sentence this
 * repository's rules ask a scan to stay quiet for (CLAUDE.md: a scan for a
 * forbidden claim must not match its negation). So the file is parsed with the
 * TypeScript compiler the workspace already runs for `pnpm typecheck`, and only
 * EXPRESSIONS are examined. A comment is not a node, so it cannot match.
 *
 * ── WHAT IT FLAGS ──
 *
 * A template literal whose text, with each `${…}` written as `${}`, opens one of
 * the registry's record routes with a substitution where the identity goes
 * (`/characters/${}`), and a string literal ending in such a prefix that is
 * concatenated with something (`'/characters/' + id`). Static paths
 * (`/projects/new`) and API paths (`/api/…`, `/v1/…`) are not record links.
 */
import ts from 'typescript';

/** Record routes, as the start of a template with its first substitution marked `${}`. */
export const RECORD_ROUTE_RULES: readonly { kind: string; pattern: RegExp }[] = [
  { kind: 'production', pattern: /^\/projects\/\$\{\}/ },
  { kind: 'character', pattern: /^\/characters\/\$\{\}/ },
  { kind: 'performer', pattern: /^\/actors\/\$\{\}/ },
  { kind: 'vendor', pattern: /^\/vendors\/\$\{\}/ },
  { kind: 'tailor-request', pattern: /^\/tailor-requests\/\$\{\}/ },
  { kind: 'specification', pattern: /^\/measurements\/specs\/\$\{\}/ },
  { kind: 'scene', pattern: /^\/scenes\/\$\{\}/ },
  { kind: 'scene', pattern: /^\/scene\?(?:[^#]*&)?scene=\$\{\}/ },
  { kind: 'moodboard', pattern: /^\/moodboards\?(?:[^#]*&)?board=\$\{\}/ },
  { kind: 'script', pattern: /^\/content-studio\/\$\{\}/ },
  { kind: 'lead', pattern: /^\/gigs\/\$\{\}/ },
  { kind: 'house', pattern: /^\/houses\/\$\{\}/ },
  { kind: 'talent', pattern: /^\/graphic-designers\/\$\{\}/ },
  { kind: 'listing', pattern: /^\/marketplace\/\$\{\}/ },
  { kind: 'assignment', pattern: /^\/students\/assignments\/\$\{\}/ },
  { kind: 'design-request', pattern: /^\/design-requests\/\$\{\}/ },
  { kind: 'merch-collection', pattern: /^\/merchandise\/\$\{\}/ },
  { kind: 'tech-pack', pattern: /^\/designer\/tech-packs\/\$\{\}/ },
  { kind: 'voucher', pattern: /^\/budget\/voucher\/\$\{\}/ },
  { kind: 'sales-bill', pattern: /^\/designer\/billing\/sales\/\$\{\}/ },
  { kind: 'purchase-order', pattern: /^\/designer\/billing\/orders\/\$\{\}/ },
];

/** The same routes as a bare prefix, for `'/characters/' + id`. */
const CONCAT_PREFIXES: readonly string[] = [
  '/projects/', '/characters/', '/actors/', '/vendors/', '/tailor-requests/', '/measurements/specs/',
  '/scenes/', '/content-studio/', '/gigs/', '/houses/', '/graphic-designers/', '/marketplace/',
  '/students/assignments/', '/design-requests/', '/merchandise/', '/designer/tech-packs/',
  '/budget/voucher/', '/designer/billing/sales/', '/designer/billing/orders/',
];

export interface LinkFinding {
  file: string;
  line: number;
  kind: string;
  /** The template as written, each substitution shown as `${…}`. */
  text: string;
}

/** The template's text with every substitution written `${}`. */
function templateShape(node: ts.TemplateExpression): string {
  return node.head.text + node.templateSpans.map((s) => `\${}${s.literal.text}`).join('');
}

/** The template as written, for a finding a person can find again. */
function templateSource(node: ts.TemplateExpression, source: ts.SourceFile): string {
  return node.getText(source).replace(/\s+/g, ' ').slice(0, 160);
}

export function scanSource(file: string, text: string): LinkFinding[] {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const found: LinkFinding[] = [];
  const at = (node: ts.Node): number => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

  const visit = (node: ts.Node): void => {
    if (ts.isTemplateExpression(node)) {
      const shape = templateShape(node);
      const rule = RECORD_ROUTE_RULES.find((r) => r.pattern.test(shape));
      if (rule !== undefined) {
        found.push({ file, line: at(node), kind: rule.kind, text: templateSource(node, source) });
      }
    } else if (
      ts.isBinaryExpression(node)
      && node.operatorToken.kind === ts.SyntaxKind.PlusToken
      && (ts.isStringLiteral(node.left) || ts.isNoSubstitutionTemplateLiteral(node.left))
    ) {
      const left = node.left.text;
      const prefix = CONCAT_PREFIXES.find((p) => left === p || left.endsWith(p));
      if (prefix !== undefined && left.startsWith('/')) {
        found.push({ file, line: at(node), kind: prefix, text: node.getText(source).replace(/\s+/g, ' ').slice(0, 160) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
