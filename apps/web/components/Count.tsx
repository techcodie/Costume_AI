/**
 * A COUNT, OR THAT IT COULD NOT BE READ (Update 5, Prompt 15h). `null` is a
 * read that failed — never shown as 0, which would claim there are none.
 */
export function Count({ value, testid = 'count' }: { value: number | null; testid?: string }): React.ReactElement {
  if (value === null) return <span className="fact fact--unread" role="status" data-testid={testid} data-state="unreadable">Could not be read</span>;
  return <span className="fact fact--count" data-testid={testid} data-count={value}>{value.toLocaleString('en-IN')}</span>;
}
