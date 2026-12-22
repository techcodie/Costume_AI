/** The teacher's About us pages carry their own glue (app/about/about.css) beside his copied stylesheet. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import './about.css';

export default function AboutLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
