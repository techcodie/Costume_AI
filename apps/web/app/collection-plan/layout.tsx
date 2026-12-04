/** Plan a collection's own glue (collection-plan.css), loaded with its page. */
import './collection-plan.css';

export default function Layout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
