'use client';

/**
 * Sir's Export buttons (`expBtns`): PDF and Word download the document, HTML viewer opens it in his viewer. The
 * document is built when a button is pressed, from what is on the page then, so an export never carries words that
 * were typed over since.
 */
import type { LawDoc } from '../../lib/fashion-law/docs';
import type { LawExportFormat } from '../../lib/fashion-law/exporting';
import { W } from '../site/Words';
import { useLawExport } from './useLawExport';

export interface ExportButtonsProps {
  readonly doc: () => LawDoc;
  /** The label before the buttons: his "Export", or "Export all" over every saved answer. */
  readonly all?: boolean;
  readonly testId?: string;
}

export function ExportButtons({ doc, all = false, testId }: ExportButtonsProps): React.ReactElement {
  const exportDoc = useLawExport();
  const run = (format: LawExportFormat): void => { void exportDoc(doc(), format); };
  return (
    <span className="fl-exp" data-testid={testId}>
      <b>{all ? <W s="fashion-law.export">Export all</W> : <W s="fashion-law.export">Export</W>}</b>
      <button type="button" data-format="pdf" onClick={() => run('pdf')}><W s="fashion-law.export">PDF</W></button>
      <button type="button" data-format="docx" onClick={() => run('docx')}><W s="fashion-law.export">Word</W></button>
      <button type="button" data-format="html" onClick={() => run('html')}><W s="fashion-law.export">HTML viewer</W></button>
    </span>
  );
}
