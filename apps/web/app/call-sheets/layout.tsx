/** The call sheets' own stylesheet (tables, paper), loaded for these pages only. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import './call-sheets.css';

export default function CallSheetsLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
