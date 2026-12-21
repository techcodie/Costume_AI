/** The teacher's Components encyclopedia: its glue stylesheet, for these pages only (his own rules are in app/studio.css). */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import './components.css';

export default function ComponentsLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
