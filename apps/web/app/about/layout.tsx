/** The teacher's About us pages carry their own glue (app/about/about.css) beside his copied stylesheet. */
import './about.css';

export default function AboutLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}
