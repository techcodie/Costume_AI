/** Plan a collection's own glue (collection-plan.css), loaded with its page. */
/* The studio's stylesheets (../studio-sheets.ts), first, so this segment's own sheets follow them as before. */
import '../studio-sheets';
import './collection-plan.css';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
