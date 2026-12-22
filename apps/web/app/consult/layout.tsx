/** Sir's 10 December Consult us: his stylesheet, in his values, for these pages only. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import '../studio-consult.css';

export default function ConsultLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
