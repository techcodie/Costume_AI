/**
 * "This breakdown predates the current parser." Offer to redo it.
 *
 * `parser_version` is stored precisely so this is answerable, and until this
 * existed nothing asked. A parser fix took an 85-page script from 1 scene to
 * 112; the stored breakdown kept its 1, the de-duplication rule correctly
 * refused to make a second script row on re-upload, and the user had no way to
 * reach the fix at all.
 */
'use client';

import { useState } from 'react';

export function StaleBanner({
  scriptId, parserVersion, currentParserVersion, onReparsed,
}: {
  scriptId: string;
  parserVersion: string;
  currentParserVersion: string;
  onReparsed: () => void;
}): React.ReactElement {
  const [state, setState] = useState<'idle' | 'running' | 'failed'>('idle');
  const [detail, setDetail] = useState<string | null>(null);

  return (
    <div className="stale-banner" data-testid="stale-banner" role="status">
      <span className="stale-banner__mark" aria-hidden="true">↻</span>
      <div className="stale-banner__body">
        <p className="stale-banner__line">
          This breakdown was made with parser <b data-testid="stale-from">{parserVersion}</b>;
          the current one is <b data-testid="stale-to">{currentParserVersion}</b>. Scene
          boundaries may have improved since — re-parsing reads the file we already have and
          replaces the breakdown. Nothing needs uploading again.
        </p>
        {state === 'failed' && detail !== null ? (
          <p className="stale-banner__error" data-testid="stale-error">
            {detail} The existing breakdown is untouched.
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className="button"
        data-testid="reparse"
        disabled={state === 'running'}
        onClick={() => {
          setState('running');
          setDetail(null);
          void fetch(`/api/scripts/${scriptId}/reparse`, { method: 'POST' })
            .then(async (r) => {
              if (r.ok) { onReparsed(); setState('idle'); return; }
              const body = await r.json().catch(() => ({}));
              setDetail(typeof body.message === 'string' ? body.message : 'The re-parse failed.');
              setState('failed');
            })
            .catch(() => {
              setDetail('The re-parse could not be started.');
              setState('failed');
            });
        }}
      >
        {state === 'running' ? 'Re-parsing…' : 'Re-parse with the current parser'}
      </button>
    </div>
  );
}
