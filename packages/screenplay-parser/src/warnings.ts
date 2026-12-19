/**
 * THE WARNING CODES, AS A TYPE-ONLY SUBPATH.
 *
 * The web app keys its plain-words copy for each parser warning on this type
 * (apps/web/lib/warning-copy.ts), so a new code without copy fails to compile.
 * The web may not import the package root (apps/web/tests/one-parse-path.spec.ts):
 * this module re-exports a type and nothing else, so it erases to nothing and
 * brings no parse path and no bytes into the client bundle.
 */
export type { ParseWarningCode } from './types.js';
