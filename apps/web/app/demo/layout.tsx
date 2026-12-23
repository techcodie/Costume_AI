/* The studio's stylesheets (../studio-sheets.ts), first, as every top-level route's; the page's own come with it. */
import '../studio-sheets';

export default function DemoLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
