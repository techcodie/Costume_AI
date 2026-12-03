/** One of the teacher's ten Components subjects, at its own address (/components/garments … /components/period). */
import { ComponentsPage } from '../../../components/cm/ComponentsPage';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ subject: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const { subject } = await params;
  return <ComponentsPage slug={subject} active={`components-${subject}`} search={await searchParams} />;
}
