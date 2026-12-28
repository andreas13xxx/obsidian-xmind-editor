import { Notice, normalizePath } from 'obsidian';
import type { TFile } from 'obsidian';
import { t } from '../i18n';
import { createEmptyWorkbook, writeWorkbook } from './deps';
import { uniquePath } from './export';
import { EXTENSION, errorMessage, toArrayBuffer } from './host';
import type { MapWeaverContext } from './host';

/** Bytes of a new map with the configured default structure. */
export function newMapBytes(title: string, structure: string): Uint8Array {
  const wb = createEmptyWorkbook(title);
  const root = wb.sheets[0]?.rootTopic;
  if (root) root.structureClass = structure;
  return writeWorkbook(wb);
}

/** Creates "Untitled map.xmind" in the folder of the active file (or the vault's default folder for new notes) and opens it. */
export async function createNewMap(ctx: MapWeaverContext): Promise<TFile | undefined> {
  const { app } = ctx;
  try {
    const active = app.workspace.getActiveFile();
    const folder = app.fileManager.getNewFileParent(active?.path ?? '').path;
    const base = t('cmd.newMap');
    const path = normalizePath(uniquePath((p) => app.vault.getAbstractFileByPath(p) !== null, folder, base, EXTENSION));
    const title = path.split('/').pop()!.replace(/\.xmind$/i, '');
    const file = await app.vault.createBinary(path, toArrayBuffer(newMapBytes(title, ctx.settings.defaultStructure)));
    await app.workspace.getLeaf('tab').openFile(file);
    new Notice(t('notice.created', { path }));
    return file;
  } catch (e) {
    console.error('[map-weaver] creating a map failed', e);
    new Notice(t('notice.createFailed', { reason: errorMessage(e) }));
    return undefined;
  }
}
