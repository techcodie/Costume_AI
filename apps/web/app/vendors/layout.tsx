/* The studio's stylesheets (../studio-sheets.ts): this segment's pages are drawn in or beside the teacher's frame. */
import '../studio-sheets';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
