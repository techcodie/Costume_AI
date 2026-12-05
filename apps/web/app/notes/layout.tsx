/** The Notepad's own glue (notes.css), loaded with its pages. */
import './notes.css';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
