'use client';

/**
 * Sir's row of chapter buttons (`.srcs`): each chapter's code and title, opening it in the reader. Under a right
 * compared, a protection that fits, a saved answer's sources. A code the library does not hold is left out, as his
 * `filter(c => CH[c])` leaves it out; each code is drawn once.
 */
export interface ChapterButtonsProps {
  readonly codes: readonly string[];
  /** The chapter's title, or null for a code the library does not hold. */
  readonly title: (code: string) => string | null;
  readonly onOpen: (code: string) => void;
}

export function ChapterButtons({ codes, title, onOpen }: ChapterButtonsProps): React.ReactElement {
  const shown = [...new Set(codes)].flatMap((code) => {
    const t = title(code);
    return t === null ? [] : [{ code, t }];
  });
  return (
    <div className="fl-srcs">
      {shown.map(({ code, t }) => (
        <button key={code} type="button" data-chapter={code} onClick={() => onOpen(code)}><code>{code}</code>{t}</button>
      ))}
    </div>
  );
}
