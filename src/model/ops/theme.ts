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

/**
 * One property of the map (theme role `map`: `svg:fill` background, `multi-line-colors`, `line-tapered`); undefined
 * removes it. A sheet without a theme gets a theme that holds only this role.
 */
export function setMapProp(sheetId: string, key: string, value: string | undefined): SheetCommand {
  let before: Theme | undefined | null = null;
  const apply = (wb: Parameters<SheetCommand['do']>[0], theme: Theme | undefined): void => {
    const sheet = findSheet(wb, sheetId);
    if (theme) sheet.theme = theme;
    else delete sheet.theme;
  };
  return {
    label: 'Set map format',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      before = sheet.theme;
      const next: Theme = structuredClone(sheet.theme ?? { roles: {}, extra: {} });
      const role = (next.roles['map'] ??= { properties: {}, extra: {} });
      if (value !== undefined) role.properties[key] = value;
      else delete role.properties[key];
      apply(wb, value !== undefined || sheet.theme ? next : undefined);
    },
    undo(wb) {
      if (before === null) throw new Error('Cannot undo "Set map format" before it was done');
      apply(wb, before);
    },
  };
}

/** Background colour of the map; undefined removes it. */
export function setMapBackground(sheetId: string, color: string | undefined): SheetCommand {
  return setMapProp(sheetId, 'svg:fill', color);
}

/** Shows or hides the marker legend of the sheet (`legend.visibility`); other legend data stays. */
export function setLegendVisible(sheetId: string, visible: boolean): SheetCommand {
  let before: unknown = null;
  return {
    label: visible ? 'Show legend' : 'Hide legend',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      before = structuredClone(sheet.extra['legend']);
      const legend = { ...((sheet.extra['legend'] as Record<string, unknown> | undefined) ?? {}), visibility: visible ? 'visible' : 'hidden' };
      sheet.extra['legend'] = legend;
    },
    undo(wb) {
      if (before === null) throw new Error('Cannot undo the legend change before it was done');
      const sheet = findSheet(wb, sheetId);
      if (before === undefined) delete sheet.extra['legend'];
      else sheet.extra['legend'] = before;
    },
  };
}

/** Moves the marker legend: `position` is the legend's top-left corner relative to the center of the central topic (as XMind stores it). */
export function setLegendPosition(sheetId: string, position: { x: number; y: number }): SheetCommand {
  let before: unknown = null;
  return {
    label: 'Move legend',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      before = structuredClone(sheet.extra['legend']);
      sheet.extra['legend'] = { ...((sheet.extra['legend']) ?? {}), position: { x: Math.round(position.x), y: Math.round(position.y) } };
    },
    undo(wb) {
      if (before === null) throw new Error('Cannot undo the legend move before it was done');
      const sheet = findSheet(wb, sheetId);
      if (before === undefined) delete sheet.extra['legend'];
      else sheet.extra['legend'] = before;
    },
  };
}
