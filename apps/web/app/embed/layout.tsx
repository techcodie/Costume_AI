/* The studio's stylesheets (../studio-sheets.ts): the chat corner drawn here is the one drawn in the teacher's frame. */
import '../studio-sheets';
import './embed.css';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
