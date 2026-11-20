import { reportCountText } from '../lib/report-count';

/** A Reports card's count; `lib/report-count.ts` decides what it says. */
export function ReportCount({ testid, n }: { testid: string; n: number | undefined }): React.ReactElement {
  const { text, unread } = reportCountText(n);
  return <span data-testid={testid} data-unread={unread ? 'true' : undefined}>{text}</span>;
}
