/** While this specification is read: a skeleton, never a blank page (Update 5, Prompt 15j). */
import { PageSkeleton } from '../../../../components/PageSkeleton';

export default function Loading(): React.ReactElement {
  return <PageSkeleton what="this specification" rail={false} />;
}
