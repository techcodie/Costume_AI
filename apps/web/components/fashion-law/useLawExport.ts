'use client';
/**
 * The tabs' Export buttons (sir's `expBtns` → `exportDoc`): PDF and Word download, HTML opens his viewer. Saved files
 * and failures are said in his toast.
 */
import { useCallback } from 'react';

import type { LawDoc } from '../../lib/fashion-law/docs';
import { exportLawDoc, type LawExportFormat } from '../../lib/fashion-law/exporting';
import { lawImageSrc } from '../../lib/fashion-law/paths';
import { useLawShell } from './FashionLawApp';

export function useLawExport(): (doc: LawDoc, format: LawExportFormat) => Promise<void> {
  const shell = useLawShell();
  return useCallback(async (doc: LawDoc, format: LawExportFormat) => {
    const r = await exportLawDoc(doc, format, lawImageSrc);
    if (r.kind === 'html') shell.openViewer({ title: r.title, html: r.html, name: r.name });
    else if (r.kind === 'downloaded') shell.toast(`Saved ${r.name}`);
    else shell.toast(r.message);
  }, [shell]);
}
