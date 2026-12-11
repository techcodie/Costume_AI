/**
 * Print, after telling the studio the house saved or printed it (0200, sir's "downloaded"). The API counts
 * only the production's house on a sent proposal and answers anybody else `counted: false`, so the studio's
 * own print is never counted. The print never waits on the count: a failed count still prints.
 */
export function printCounted(projectId: string): void {
  void fetch(`/api/portal/house/proposals/${encodeURIComponent(projectId)}/downloaded`, { method: 'POST' }).catch(() => null);
  window.print();
}
