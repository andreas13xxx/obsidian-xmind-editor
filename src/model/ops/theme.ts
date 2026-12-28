import { findSheet } from '../commands';
import type { SheetCommand } from '../stack';
import type { Theme } from '../types';

/** Replaces the theme of a sheet (undefined = no theme, the plugin's own look). Undo brings the old theme back. */
export function setTheme(sheetId: string, theme: Theme | undefined): SheetCommand {
  let before: { had: boolean; theme: Theme | undefined } | undefined;
  return {
    label: 'Set theme',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      before = { had: 'theme' in sheet, theme: sheet.theme };
      if (theme) sheet.theme = structuredClone(theme);
      else delete sheet.theme;
    },
    undo(wb) {
      if (!before) throw new Error('Cannot undo "Set theme" before it was done');
      const sheet = findSheet(wb, sheetId);
      if (before.theme) sheet.theme = before.theme;
      else delete sheet.theme;
    },
  };
}
