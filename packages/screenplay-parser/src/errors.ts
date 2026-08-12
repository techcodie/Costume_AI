/**
 * Fatal parse failures.
 *
 * The rule for choosing between an error and a {@link ParseWarning}: throw a
 * `ParseError` only when no useful `ParseResult` can be produced at all.
 * Everything degradable — a low-confidence margin profile, an unrecognized
 * header style, a scene we could not number — is a warning, because a partial
 * breakdown the user can correct beats a hard failure.
 */

/**
 * Stable, machine-readable failure codes. These cross the API boundary and
 * are matched on by the frontend, so treat them as a public contract: add new
 * codes freely, never repurpose or rename an existing one.
 *
 * - `UNSUPPORTED_FORMAT`        — sniffing found nothing we can read
 * - `SCANNED_PDF_NO_TEXT_LAYER` — a PDF of images; needs OCR, which we do not do
 * - `EMPTY_DOCUMENT`            — parsed fine, contained no text
 * - `CORRUPT_FILE`              — the container itself failed to open
 * - `TOO_MANY_PAGES`            — exceeded `ParseOptions.maxPages`
 * - `PDF_PASSWORD_REQUIRED`     — encrypted, no password given
 * - `PDF_PASSWORD_INCORRECT`    — encrypted, wrong password given
 */
export type ParseErrorCode =
  | 'UNSUPPORTED_FORMAT'
  | 'SCANNED_PDF_NO_TEXT_LAYER'
  | 'EMPTY_DOCUMENT'
  | 'CORRUPT_FILE'
  | 'TOO_MANY_PAGES'
  /** The PDF is encrypted and no password was supplied. */
  | 'PDF_PASSWORD_REQUIRED'
  /** A password was supplied and the PDF rejected it. */
  | 'PDF_PASSWORD_INCORRECT';

/** Options carried alongside a {@link ParseError}. */
export interface ParseErrorOptions {
  /** 1-based page the failure was detected on, when it is page-specific. */
  page?: number;

  /** Underlying error, preserved for logs. Never shown to the user. */
  cause?: unknown;
}

/** A failure that prevents any `ParseResult` from being produced. */
export class ParseError extends Error {
  /** Stable code for programmatic handling. */
  readonly code: ParseErrorCode;

  /** 1-based page number, when the failure is attributable to one page. */
  readonly page: number | undefined;

  constructor(code: ParseErrorCode, message: string, options?: ParseErrorOptions) {
    super(message, { cause: options?.cause });
    this.name = 'ParseError';
    this.code = code;
    this.page = options?.page;
  }
}
