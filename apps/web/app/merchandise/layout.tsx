/** Movie Merchandise's own glue (merch.css): his 4 December tabs and the Select button. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import './merch.css';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
