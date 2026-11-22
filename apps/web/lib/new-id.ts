/**
 * A fresh identity for a row, minted once, when the row is made — so every
 * reference between rows is by that id, never by a name or a position.
 *
 * It lived in `preview-store.ts` until the browser store was retired (Update
 * 5, Prompt 19.1). Every screen still importing it from there read the server
 * already and wanted only this.
 */
export function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
