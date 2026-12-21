/** Sir's 10 December Video analysis: his stylesheet, in his values, for this page only. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import '../studio-va.css';

export default function VideoAnalysisLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
