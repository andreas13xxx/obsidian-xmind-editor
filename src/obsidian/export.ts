import { Notice, normalizePath } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { t } from '../i18n';
import { exportPng, exportSvg, svgToPng, toMarkdown } from './deps';
import type { LayoutResult, Sheet, Workbook } from './deps';
import { errorMessage, isDarkTheme, toArrayBuffer } from './host';

export type ExportKind = 'png' | 'svg' | 'markdown';

/** First free path `<folder>/<base>.<ext>`, then `<base> 1.<ext>` ... */
export function uniquePath(exists: (p: string) => boolean, folder: string, base: string, ext: string): string {
  const dir = folder && folder !== '/' ? `${folder}/` : '';
  let p = `${dir}${base}.${ext}`;
  for (let i = 1; exists(p); i++) p = `${dir}${base} ${i}.${ext}`;
  return p;
}

export function exportFileName(file: TFile, sheet: Sheet, workbook: Workbook): string {
  const clean = (s: string): string => s.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return workbook.sheets.length > 1 ? `${clean(file.basename)} - ${clean(sheet.title) || 'sheet'}` : clean(file.basename);
}

/** Writes PNG / SVG / Markdown of the sheet next to the map file. Failures are shown as Notice and logged. */
export async function exportSheet(app: App, file: TFile, wb: Workbook, sheet: Sheet, layout: LayoutResult, kind: ExportKind): Promise<string | undefined> {
  try {
    const base = exportFileName(file, sheet, wb);
    const ext = kind === 'markdown' ? 'md' : kind;
    const path = normalizePath(uniquePath((p) => app.vault.getAbstractFileByPath(p) !== null, file.parent?.path ?? '', base, ext));
    if (kind === 'png') {
      const blob = await exportPng(wb, sheet, layout, { dark: isDarkTheme(), doc: activeDocument });
      await app.vault.createBinary(path, await blob.arrayBuffer());
    } else if (kind === 'svg') {
      const svg = exportSvg(wb, sheet, layout, { dark: isDarkTheme(), doc: activeDocument });
      await app.vault.createBinary(path, toArrayBuffer(new TextEncoder().encode(svg)));
    } else {
      await app.vault.create(path, toMarkdown(sheet));
    }
    new Notice(t('notice.exported', { path }));
    return path;
  } catch (e) {
    console.error('[map-weaver] export failed', e);
    new Notice(t('notice.exportFailed', { reason: errorMessage(e) }));
    return undefined;
  }
}

/** Writes the Gantt chart (a standalone SVG of the given size) as `<map> - Gantt.png` next to the map file. */
export async function exportGanttImage(app: App, file: TFile, markup: string, width: number, height: number): Promise<string | undefined> {
  try {
    const path = normalizePath(uniquePath((p) => app.vault.getAbstractFileByPath(p) !== null, file.parent?.path ?? '', `${file.basename} - Gantt`, 'png'));
    const blob = await svgToPng(markup, width, height);
    await app.vault.createBinary(path, await blob.arrayBuffer());
    new Notice(t('notice.exported', { path }));
    return path;
  } catch (e) {
    console.error('[map-weaver] Gantt export failed', e);
    new Notice(t('notice.exportFailed', { reason: errorMessage(e) }));
    return undefined;
  }
}
