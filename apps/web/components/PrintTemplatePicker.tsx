'use client';

/**
 * A PRINTED BILL'S LOOK (preview36 layer 26 `BILL_TPL`): Classic, Minimal or
 * Studio. The same facts in each; only the header's type and rule change. The
 * choice is this viewer's, remembered in this browser, and the picker is not
 * printed.
 */
import { useEffect, useRef, useState } from 'react';

const TEMPLATES = [
  { key: 'classic', label: 'Classic' },
  { key: 'minimal', label: 'Minimal' },
  { key: 'studio', label: 'Studio' },
] as const;
type Template = (typeof TEMPLATES)[number]['key'];
const KEY = 'costume-print-template';
const isTemplate = (v: string | null): v is Template => TEMPLATES.some((t) => t.key === v);

export function PrintTemplatePicker(): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<Template>('classic');
  const apply = (next: Template): void => {
    setCurrent(next);
    ref.current?.closest('.print-sheet')?.setAttribute('data-template', next);
  };
  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(KEY); } catch { /* no storage: the default */ }
    apply(isTemplate(saved) ? saved : 'classic');
  }, []);
  return (
    <div ref={ref} className="ptpl no-print" role="group" aria-label="The bill's look" data-testid="print-template">
      <span className="ptpl__label">Look:</span>
      {TEMPLATES.map((t) => (
        <button
          key={t.key}
          type="button"
          className={`ptpl__option${current === t.key ? ' is-on' : ''}`}
          aria-pressed={current === t.key}
          onClick={() => {
            apply(t.key);
            try { window.localStorage.setItem(KEY, t.key); } catch { /* no storage: this page only */ }
          }}
          data-testid={`print-template-${t.key}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
