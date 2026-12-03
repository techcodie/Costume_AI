/** The call sheets' own stylesheet (tables, paper), loaded for these pages only. */
import './call-sheets.css';

export default function CallSheetsLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
