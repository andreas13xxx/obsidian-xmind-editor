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

/** Background colour of the map (theme role `map`, `svg:fill`); undefined removes it. */
export function setMapBackground(sheetId: string, color: string | undefined): SheetCommand {
  let before: Theme | undefined | null = null;
  const apply = (wb: Parameters<SheetCommand['do']>[0], theme: Theme | undefined): void => {
    const sheet = findSheet(wb, sheetId);
    if (theme) sheet.theme = theme;
    else delete sheet.theme;
  };
  return {
    label: 'Set background',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      before = sheet.theme;
      const next: Theme = structuredClone(sheet.theme ?? { roles: {}, extra: {} });
      const role = (next.roles['map'] ??= { properties: {}, extra: {} });
      if (color) role.properties['svg:fill'] = color;
      else delete role.properties['svg:fill'];
      apply(wb, color || sheet.theme ? next : undefined);
    },
    undo(wb) {
      if (before === null) throw new Error('Cannot undo "Set background" before it was done');
      apply(wb, before);
    },
  };
}
