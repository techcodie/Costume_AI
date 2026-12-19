/**
 * ParseError -> HTTP, with messages a costume director could act on.
 *
 * These are a PRODUCT SURFACE, not error strings. The refusal on a scanned PDF
 * is the single most-read thing this API will ever say to a new customer, and
 * it is the "send us the Final Draft file" nudge architecture.md §1.2 argues
 * for — the one-line change that removes the largest accuracy risk in the
 * product. "Could not parse" gets an angry email; naming the cause and the
 * remedy gets a better file.
 *
 * Every message states three things in order: what we did, why, and what to do
 * next. The "why" matters more here than in most APIs, because refusing to
 * guess is a feature the customer is paying for and it does not look like one
 * unless you say so.
 */
import { ParseError, type ParseErrorCode } from '@costume/screenplay-parser';

export interface MappedParseError {
  status: number;
  /** Stable machine code. The UI branches on this, never on the message. */
  code: ParseErrorCode;
  message: string;
  /** True when a different upload of the same material would succeed. */
  retryable: boolean;
}

const MAPPING: Record<ParseErrorCode, { status: number; message: string; retryable: boolean }> = {
  /**
   * 422 — the request was well formed; the FILE cannot be worked with.
   *
   * Not 400: nothing about the request is wrong. Not 415 either, which would
   * say we do not support PDFs when in fact we do.
   */
  SCANNED_PDF_NO_TEXT_LAYER: {
    status: 422,
    retryable: true,
    message:
      'This PDF has no text layer — it is a scan or a photograph of pages, so there are no ' +
      'characters to read, only an image. We refuse to guess rather than run OCR: OCR ' +
      'garbles sluglines, and a confidently wrong scene list is worse for you than an ' +
      'honest refusal, because every costume brief and budget line downstream inherits the ' +
      'error. Send us the Final Draft (.fdx) file if you have one — that gives an exact ' +
      'breakdown — or a Word file (.docx), or a PDF exported from the script software rather ' +
      'than scanned.',
  },

  /**
   * 422 with a different remedy. The file is readable; it holds nothing.
   * A separate message because "your file is empty" and "your file is a photo"
   * lead a user to completely different next actions.
   */
  EMPTY_DOCUMENT: {
    status: 422,
    retryable: true,
    message:
      'This file contains no text. It may be an empty export, or the wrong file — check ' +
      'that it is the script and not a cover sheet, a title page on its own, or a ' +
      'placeholder.',
  },

  /** 413 — the one genuinely about size. */
  TOO_MANY_PAGES: {
    status: 413,
    retryable: false,
    message:
      'This document is longer than we parse in one piece. A feature script is 90–130 ' +
      'pages; this is well past that, so it is most likely a series bible, a bound ' +
      'collection of episodes, or a novel. Upload episodes or parts separately.',
  },

  /**
   * 428 Precondition Required — we cannot proceed until the client supplies
   * something. Distinct from 401/403, which are about who you are: this file is
   * yours and we still cannot open it.
   */
  PDF_PASSWORD_REQUIRED: {
    status: 428,
    retryable: true,
    message:
      'This PDF is password protected. Send the password with the upload and we will open ' +
      'it, or upload an unprotected copy. Studio distribution PDFs are often locked by ' +
      'default.',
  },

  /**
   * ALSO 428, and DELIBERATELY A DIFFERENT MESSAGE.
   *
   * "We need a password" and "that password was wrong" are different facts to a
   * person, and collapsing them produces the worst possible UI: a prompt that
   * reappears with no explanation, so the user retypes the same password and it
   * fails again. The status is shared because the required action is the same —
   * supply a password — and the CODE is what the UI branches on.
   */
  PDF_PASSWORD_INCORRECT: {
    status: 428,
    retryable: true,
    message:
      'That password did not open this PDF. Check it and try again — note that owner ' +
      'passwords (which restrict printing) are not the same as the user password needed ' +
      'to open the file.',
  },

  /** 422 — malformed bytes. Not our fault and not the user's, usually a bad export. */
  CORRUPT_FILE: {
    status: 422,
    retryable: true,
    message:
      'This file is damaged and cannot be read. It may have been truncated in transfer. ' +
      'Try uploading it again, and if it fails a second time, re-export it from the ' +
      'script software.',
  },

  /**
   * 415 — the one case where the media type genuinely is the problem.
   *
   * Raised by the API before the parser runs (script-source.ts): an older Word
   * .doc, a Word file locked with a password, an RTF, a zip that is not a Word
   * document, or bytes that are not text at all. The remedy for nearly all of
   * them is the same Save As, so the message names it.
   */
  UNSUPPORTED_FORMAT: {
    status: 415,
    retryable: true,
    message:
      'We cannot read this file type, so nothing was parsed. An older Word file (.doc), a Word ' +
      'file locked with a password, and an RTF all arrive like this. Save it as .docx or PDF and ' +
      'upload again. We read Final Draft (.fdx), Word (.docx), PDFs with a text layer, Fountain ' +
      '(.fountain) and plain text; Final Draft gives an exact breakdown and is always the best ' +
      'option if you have it.',
  },
};

export function mapParseError(error: ParseError): MappedParseError {
  const mapped = MAPPING[error.code];
  return { status: mapped.status, code: error.code, message: mapped.message, retryable: mapped.retryable };
}

export function isParseError(error: unknown): error is ParseError {
  return error instanceof ParseError;
}

/** Every code has a mapping. Asserted in tests so a new code cannot ship unmapped. */
export const MAPPED_CODES = Object.keys(MAPPING) as ParseErrorCode[];
