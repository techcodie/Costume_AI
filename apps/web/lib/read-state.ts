/**
 * Where a screen's read of its records stands: `loading` until the first
 * answer, then `ready`, or `unavailable` when the read failed. `unavailable`
 * is never drawn as an empty list; `RecordNote` says the records could not be
 * read.
 *
 * It was `PreviewState`, exported by the browser store's hook, until that hook
 * was retired (Update 5, Prompt 19.1).
 */
export type ReadState = 'loading' | 'ready' | 'unavailable';
