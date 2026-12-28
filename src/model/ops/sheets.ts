import type { Command } from '../commands';
import { findSheet } from '../commands';
import type { SheetCommand } from '../stack';
import { walk } from '../tree';
import { ROOT_STRUCTURE_DEFAULT, createTopic, newId } from '../types';
import type { Sheet, Workbook } from '../types';

function insertAt(wb: Workbook, sheet: Sheet, index: number): void {
  wb.sheets.splice(Math.max(0, Math.min(index, wb.sheets.length)), 0, sheet);
}

function sheetOp(label: string, sheetId: string, doFn: (wb: Workbook) => () => void): SheetCommand {
  let undoFn: (() => void) | undefined;
  return {
    label,
    sheetIds: [sheetId],
    do(wb) {
      undoFn = doFn(wb);
    },
    undo() {
      if (!undoFn) throw new Error(`Cannot undo "${label}" before it was done`);
      undoFn();
    },
  };
}

export function createSheet(title: string, rootTitle = 'Central Topic'): Sheet {
  return {
    id: newId(),
    title,
    rootTopic: createTopic(rootTitle, { structureClass: ROOT_STRUCTURE_DEFAULT }),
    relationships: [],
    zones: [],
    extra: {},
  };
}

export function addSheet(opts: { title?: string; rootTitle?: string; index?: number } = {}): SheetCommand & { sheetId: string } {
  const template = createSheet(opts.title ?? 'Sheet', opts.rootTitle);
  const cmd = sheetOp('Add sheet', template.id, (wb) => {
    const s = structuredClone(template);
    insertAt(wb, s, opts.index ?? wb.sheets.length);
    return () => void wb.sheets.splice(wb.sheets.indexOf(s), 1);
  });
  return Object.assign(cmd, { sheetId: template.id });
}

export function removeSheet(sheetId: string): Command {
  return sheetOp('Remove sheet', sheetId, (wb) => {
    const sheet = findSheet(wb, sheetId);
    if (wb.sheets.length <= 1) throw new Error('The last sheet cannot be removed');
    const index = wb.sheets.indexOf(sheet);
    const prevActive = wb.activeSheetId;
    wb.sheets.splice(index, 1);
    if (prevActive === sheetId) wb.activeSheetId = wb.sheets[Math.min(index, wb.sheets.length - 1)]?.id;
    return () => {
      insertAt(wb, sheet, index);
      if (prevActive === sheetId) wb.activeSheetId = prevActive;
    };
  });
}

export function renameSheet(sheetId: string, title: string): Command {
  return sheetOp('Rename sheet', sheetId, (wb) => {
    const sheet = findSheet(wb, sheetId);
    const before = sheet.title;
    sheet.title = title;
    return () => {
      sheet.title = before;
    };
  });
}

export function reorderSheet(sheetId: string, newIndex: number): Command {
  return sheetOp('Reorder sheet', sheetId, (wb) => {
    const sheet = findSheet(wb, sheetId);
    const from = wb.sheets.indexOf(sheet);
    wb.sheets.splice(from, 1);
    insertAt(wb, sheet, newIndex);
    return () => {
      wb.sheets.splice(wb.sheets.indexOf(sheet), 1);
      insertAt(wb, sheet, from);
    };
  });
}

/** Copy of a sheet with fresh ids everywhere; internal references (summaries, relationships, topic links) are remapped. */
export function cloneSheetWithNewIds(sheet: Sheet, title: string): Sheet {
  const copy = structuredClone(sheet);
  const map = new Map<string, string>();
  const fresh = (old: string): string => {
    const n = newId();
    map.set(old, n);
    return n;
  };
  walk(copy.rootTopic, (t) => {
    t.id = fresh(t.id);
    for (const b of t.boundaries) b.id = newId();
    for (const s of t.summaries) s.id = newId();
  });
  walk(copy.rootTopic, (t) => {
    for (const s of t.summaries) s.topicId = map.get(s.topicId) ?? s.topicId;
    if (t.href?.startsWith('xmind:#')) {
      const target = map.get(t.href.slice(7));
      if (target) t.href = `xmind:#${target}`;
    }
  });
  for (const r of copy.relationships) {
    r.id = newId();
    r.end1Id = map.get(r.end1Id) ?? r.end1Id;
    r.end2Id = map.get(r.end2Id) ?? r.end2Id;
  }
  for (const z of copy.zones) z.id = newId();
  copy.id = newId();
  copy.title = title;
  return copy;
}

/** Duplicates a sheet right behind the original. The copy is made now, so `sheetId` is known immediately. */
export function duplicateSheet(wb: Workbook, sheetId: string, title?: string): SheetCommand & { sheetId: string } {
  const src = findSheet(wb, sheetId);
  const copy = cloneSheetWithNewIds(src, title ?? `${src.title} (copy)`);
  const cmd = sheetOp('Duplicate sheet', copy.id, (w) => {
    const s = structuredClone(copy);
    insertAt(w, s, w.sheets.findIndex((x) => x.id === sheetId) + 1);
    return () => void w.sheets.splice(w.sheets.indexOf(s), 1);
  });
  return Object.assign(cmd, { sheetId: copy.id });
}
