/**
 * Writing what a preview screen keeps in the browser, directly, as
 * `lib/preview-store.ts` would: the `costume-preview` IndexedDB database, its
 * `docs` store, under `project:<id>:<collection>`. Used to give a screen a
 * kept collection without driving the setup page that normally writes it.
 */
import type { Page } from '@playwright/test';

export async function keep(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(async ([k, v]) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('costume-preview', 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs');
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('docs', 'readwrite');
        tx.objectStore('docs').put(v, k);
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, [key, value] as const);
}

/** A file kept as `lib/preview-store.ts`'s `putFile` keeps one: a Blob in the `files` store, under its id. */
export async function keepFile(page: Page, id: string, base64: string, type: string): Promise<void> {
  await page.evaluate(async ([k, b64, t]) => {
    const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: t });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('costume-preview', 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs');
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('files', 'readwrite');
        tx.objectStore('files').put(blob, k);
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, [id, base64, type] as const);
}

/** A kept team member, with only what a test names filled in. */
export function keptMember(id: string, name: string, reportsToId = '', role = ''): Record<string, string> {
  return { id, name, role, department: 'Costume', mobile: '', city: '', from: '', to: '', reportsToId };
}
