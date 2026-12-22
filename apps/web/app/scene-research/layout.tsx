/** The teacher's Scene Research: his stylesheet and its glue, for this page only. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import '../studio-sr.css';
import '../studio-sr-app.css';

export default function SceneResearchLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
