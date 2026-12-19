/**
 * ERROR — full panel, where the contact sheet would be.
 *
 * The prototype had no error state at all: zero occurrences of "error",
 * "failed" or "retry" across 612 KB. For this product that is the wrong way
 * round. Refusing to guess is a FEATURE the customer is paying for, and it does
 * not look like one unless the refusal says so.
 *
 * Each code gets its own remedy. The API already sends a good message; this
 * adds the structure and the ACTION, because a remedy buried in body text is a
 * remedy nobody takes.
 */
import type { ApiFailure } from '../lib/api';

interface Remedy {
  headline: string;
  /** The one thing to do. Rendered as a button-weight affordance, not prose. */
  primary: string;
  /** Everything else worth knowing. */
  detail: string;
  /** Shown when the situation is genuinely not the user's fault. */
  reassure?: string;
}

const REMEDIES: Record<string, Remedy> = {
  /**
   * THE ONE THIS PRODUCT WILL SHOW MOST OFTEN, and the one that earns the most
   * care. Studio distribution PDFs are frequently flattened scans.
   *
   * The .fdx ask is the primary action, not body text — architecture.md §1.2
   * calls it the one-line change that removes the largest accuracy risk in the
   * product, and it only works if somebody reads it.
   */
  SCANNED_PDF_NO_TEXT_LAYER: {
    headline: 'This PDF is a picture of a script, not a script',
    primary: 'Send the Final Draft (.fdx) file instead',
    detail:
      'There is no text layer — the pages are images, so there are no characters to read. ' +
      'We could run OCR and guess, and we will not: OCR garbles sluglines, and a confidently ' +
      'wrong scene list is worse for you than an honest refusal, because every costume brief ' +
      'and budget line downstream inherits the error.',
    reassure:
      'A .fdx gives an exact breakdown — no heuristics at all. A Word file (.docx), or a PDF ' +
      'exported from the script software rather than scanned or printed-then-photographed, ' +
      'also works.',
  },

  EMPTY_DOCUMENT: {
    headline: 'This file contains no text',
    primary: 'Check you uploaded the script itself',
    detail:
      'It may be an empty export, a cover sheet on its own, or a placeholder. The file was ' +
      'readable — there was simply nothing in it.',
  },

  TOO_MANY_PAGES: {
    headline: 'This is longer than one script',
    primary: 'Upload episodes or parts separately',
    detail:
      'A feature runs 90–130 pages. This is well past that, so it is most likely a series ' +
      'bible, a bound collection of episodes, or a novel. Split it and each part gets its own ' +
      'breakdown, which is what you want on a schedule anyway.',
  },

  /**
   * Two 428s that MUST read differently.
   *
   * "We need a password" and "that password was wrong" are different sentences
   * to a person. Collapsing them produces the worst possible interaction: a
   * prompt that reappears with no explanation, so the user retypes the same
   * password and it fails again.
   */
  PDF_PASSWORD_REQUIRED: {
    headline: 'This PDF is locked',
    primary: 'Enter the password and upload again',
    detail:
      'Studio distribution copies are often password protected by default. Send the password ' +
      'with the upload and we will open it, or upload an unprotected copy.',
  },

  PDF_PASSWORD_INCORRECT: {
    headline: 'That password did not open this PDF',
    primary: 'Check the password and try once more',
    detail:
      'The file is locked and the password supplied was not the right one. Note that an OWNER ' +
      'password — the kind that restricts printing — is not the same as the USER password ' +
      'needed to open the file. If you were given one and it does not work, ask for the other.',
  },

  CORRUPT_FILE: {
    headline: 'This file is damaged',
    primary: 'Upload it again',
    detail:
      'It may have been truncated in transfer. If a second attempt fails the same way, ' +
      're-export it from the script software.',
  },

  UNSUPPORTED_FORMAT: {
    headline: 'We cannot read this file type',
    primary: 'Upload a .fdx, Word (.docx), text-layer PDF, .fountain or .txt file',
    detail:
      'Final Draft gives an exact breakdown and is always the best option if you have it.',
  },
};

/** A failure with no mapping still gets a panel, never a blank screen. */
const FALLBACK: Remedy = {
  headline: 'The script could not be processed',
  primary: 'Try uploading again',
  detail: 'If it keeps failing, the message below is what to quote to us.',
};

export function ParseErrorPanel({
  failure, onRetry, onPassword,
}: {
  failure: ApiFailure;
  onRetry: () => void;
  onPassword?: ((password: string) => void) | undefined;
}): React.ReactElement {
  const remedy = REMEDIES[failure.code] ?? FALLBACK;
  const needsPassword =
    failure.code === 'PDF_PASSWORD_REQUIRED' || failure.code === 'PDF_PASSWORD_INCORRECT';

  // `data-status` is published for the same reason `data-code` is: when this
  // panel appears in CI, the HTTP status is the difference between "the object
  // was not readable" and "the parser refused the file", and the rendered copy
  // deliberately says neither.
  return (
    <section
      className="panel panel--error"
      data-testid="parse-error"
      data-code={failure.code}
      data-status={failure.status}
    >
      <div className="panel__eyebrow">
        <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span>
        NOT PARSED · {failure.code}
      </div>
      <h2 className="panel__headline" data-testid="error-headline">{remedy.headline}</h2>
      <p className="panel__primary" data-testid="error-primary">{remedy.primary}</p>
      <p className="panel__detail">{remedy.detail}</p>
      {remedy.reassure !== undefined ? (
        <p className="panel__detail panel__detail--soft">{remedy.reassure}</p>
      ) : null}

      {needsPassword && onPassword !== undefined ? (
        <form
          className="panel__form"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get('password');
            if (typeof value === 'string' && value !== '') onPassword(value);
          }}
        >
          <label className="field">
            <span className="field__label">PDF password</span>
            <input name="password" type="password" autoComplete="off" data-testid="pdf-password" />
          </label>
          <button type="submit" className="button">Unlock and parse</button>
        </form>
      ) : (
        <button type="button" className="button" onClick={onRetry} data-testid="error-retry">
          {failure.retryable ? 'Upload a different file' : 'Start again'}
        </button>
      )}

      {/* The API's own wording, kept verbatim and secondary. It is good, and a
          support conversation needs the exact text the server sent. */}
      <details className="panel__raw">
        <summary>What the parser said</summary>
        <p data-testid="error-server-message">{failure.message}</p>
      </details>
    </section>
  );
}

export const REMEDY_CODES = Object.keys(REMEDIES);
