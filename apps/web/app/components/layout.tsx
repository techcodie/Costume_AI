/** The teacher's Components encyclopedia: its glue stylesheet, for these pages only (his own rules are in app/studio.css). */
import './components.css';

export default function ComponentsLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
