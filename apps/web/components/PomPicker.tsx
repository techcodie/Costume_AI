/**
 * The POM name cell's input — a text field that also offers the org's POM
 * library, grouped by garment category (Outerwear/Jackets/Coats, Tops/Shirts
 * /Knitwear, ...) with each entry's short instruction underneath, matching
 * the categorized search a costume supervisor already expects from the
 * "Sample Size Chart" reference.
 *
 * The grouping is REAL DATA — `PomDefinition.categoryName`, joined from
 * `pom_definitions.category_id` — never a list hardcoded in this file. A POM
 * with no category renders under "Uncategorized" rather than being hidden;
 * that is the correct state for every POM in a fresh org, not an error case.
 *
 * Typing a name that matches nothing is still valid: blurring commits it as
 * free text, exactly as before this picker existed — this component only
 * adds a faster path for names that already exist in the library.
 */
'use client';

import { useMemo, useRef, useState } from 'react';

import type { PomDefinition } from '../lib/api';

const UNCATEGORIZED = 'Uncategorized';

interface Group {
  category: string;
  poms: PomDefinition[];
}

function groupAndFilter(poms: PomDefinition[], query: string): Group[] {
  const needle = query.trim().toLowerCase();
  const filtered = needle === '' ? poms : poms.filter((p) => p.name.toLowerCase().includes(needle));

  const order: string[] = [];
  const byCategory = new Map<string, PomDefinition[]>();
  for (const pom of filtered) {
    const category = pom.categoryName ?? UNCATEGORIZED;
    if (!byCategory.has(category)) { byCategory.set(category, []); order.push(category); }
    byCategory.get(category)?.push(pom);
  }
  // Uncategorized reads as a fallback bucket, not a peer category — sorted last
  // regardless of where it happened to land in the org's alphabetical order.
  order.sort((a, b) => (a === UNCATEGORIZED ? 1 : b === UNCATEGORIZED ? -1 : 0));
  return order.map((category) => ({ category, poms: byCategory.get(category) ?? [] }));
}

export function PomPicker({
  poms, value, testId, placeholder, onChange, onCommit, onSelect,
}: {
  poms: PomDefinition[];
  value: string;
  testId: string;
  placeholder?: string;
  onChange: (text: string) => void;
  onCommit: () => void;
  onSelect: (pom: PomDefinition) => void;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  // A menu-item click fires mousedown before the input's blur — capturing the
  // selection there (not onClick) means the closing blur never gets to run
  // first and lose the click.
  const suppressBlurRef = useRef(false);

  const groups = useMemo(() => groupAndFilter(poms, value), [poms, value]);
  const hasResults = groups.some((g) => g.poms.length > 0);

  return (
    <span className="pom-picker">
      <input
        className="field__input"
        data-testid={testId}
        placeholder={placeholder}
        value={value}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          if (suppressBlurRef.current) { suppressBlurRef.current = false; return; }
          setOpen(false);
          onCommit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur(); }
        }}
      />
      {open && poms.length > 0 ? (
        <div className="pom-picker__menu" data-testid={`${testId}-menu`} onMouseDown={() => { suppressBlurRef.current = true; }}>
          {hasResults ? groups.map((group) => (
            group.poms.length === 0 ? null : (
              <div key={group.category} className="pom-picker__group">
                <div className="pom-picker__group-label">{group.category}</div>
                {group.poms.map((pom) => (
                  <button
                    key={pom.id}
                    type="button"
                    className="pom-picker__item"
                    data-testid={`${testId}-option-${pom.code}`}
                    onClick={(e) => { e.stopPropagation(); setOpen(false); onSelect(pom); }}
                  >
                    <span className="pom-picker__item-name">{pom.name}</span>
                    {pom.description !== null && pom.description !== '' ? (
                      <span className="pom-picker__item-desc">{pom.description}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            )
          )) : <div className="pom-picker__empty">No matches — blur to save &ldquo;{value.trim()}&rdquo; as a new POM.</div>}
        </div>
      ) : null}
    </span>
  );
}
