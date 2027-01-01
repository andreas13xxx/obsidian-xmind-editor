export type Lang = 'en' | 'de';

/** Ids of all editor commands (also used as Obsidian command ids, prefixed with the plugin id there). */
export const CMD = {
  addChild: 'mw:add-child',
  addSibling: 'mw:add-sibling',
  addSiblingBefore: 'mw:add-sibling-before',
  addParent: 'mw:add-parent',
  delete: 'mw:delete',
  edit: 'mw:edit',
  editNote: 'mw:edit-note',
  editTask: 'mw:edit-task',
  editLink: 'mw:edit-link',
  toggleFold: 'mw:toggle-fold',
  foldAll: 'mw:fold-all',
  unfoldAll: 'mw:unfold-all',
  navUp: 'mw:nav-up',
  navDown: 'mw:nav-down',
  navLeft: 'mw:nav-left',
  navRight: 'mw:nav-right',
  selectAll: 'mw:select-all',
  selectSiblings: 'mw:select-siblings',
  moveUp: 'mw:move-up',
  moveDown: 'mw:move-down',
  addSummary: 'mw:add-summary',
  addBoundary: 'mw:add-boundary',
  toggleTaskDone: 'mw:toggle-task-done',
  undo: 'mw:undo',
  redo: 'mw:redo',
  copy: 'mw:copy',
  cut: 'mw:cut',
  paste: 'mw:paste',
} as const;

export type CommandId = (typeof CMD)[keyof typeof CMD];

export interface CommandDef {
  id: CommandId;
  label: Record<Lang, string>;
}

export const COMMAND_DEFS: readonly CommandDef[] = [
  { id: CMD.addChild, label: { en: 'Add child topic', de: 'Unterthema hinzufügen' } },
  { id: CMD.addSibling, label: { en: 'Add sibling topic', de: 'Geschwisterthema hinzufügen' } },
  { id: CMD.addSiblingBefore, label: { en: 'Add sibling topic before', de: 'Geschwisterthema davor hinzufügen' } },
  { id: CMD.addParent, label: { en: 'Insert parent topic', de: 'Übergeordnetes Thema einfügen' } },
  { id: CMD.delete, label: { en: 'Delete topic', de: 'Thema löschen' } },
  { id: CMD.edit, label: { en: 'Edit topic title', de: 'Thementitel bearbeiten' } },
  { id: CMD.editNote, label: { en: 'Edit note', de: 'Notiz bearbeiten' } },
  { id: CMD.editTask, label: { en: 'Edit task', de: 'Aufgabe bearbeiten' } },
  { id: CMD.editLink, label: { en: 'Edit link', de: 'Link bearbeiten' } },
  { id: CMD.toggleFold, label: { en: 'Fold / unfold branch', de: 'Zweig ein-/ausklappen' } },
  { id: CMD.foldAll, label: { en: 'Fold all', de: 'Alles einklappen' } },
  { id: CMD.unfoldAll, label: { en: 'Unfold all', de: 'Alles ausklappen' } },
  { id: CMD.navUp, label: { en: 'Select topic above', de: 'Thema darüber auswählen' } },
  { id: CMD.navDown, label: { en: 'Select topic below', de: 'Thema darunter auswählen' } },
  { id: CMD.navLeft, label: { en: 'Select topic to the left', de: 'Thema links auswählen' } },
  { id: CMD.navRight, label: { en: 'Select topic to the right', de: 'Thema rechts auswählen' } },
  { id: CMD.selectAll, label: { en: 'Select all topics', de: 'Alle Themen auswählen' } },
  { id: CMD.selectSiblings, label: { en: 'Select siblings', de: 'Geschwisterthemen auswählen' } },
  { id: CMD.moveUp, label: { en: 'Move topic up', de: 'Thema nach oben verschieben' } },
  { id: CMD.moveDown, label: { en: 'Move topic down', de: 'Thema nach unten verschieben' } },
  { id: CMD.addSummary, label: { en: 'Add summary', de: 'Zusammenfassung hinzufügen' } },
  { id: CMD.addBoundary, label: { en: 'Add boundary', de: 'Umrandung hinzufügen' } },
  { id: CMD.toggleTaskDone, label: { en: 'Toggle task done', de: 'Aufgabe erledigt umschalten' } },
  { id: CMD.undo, label: { en: 'Undo', de: 'Rückgängig' } },
  { id: CMD.redo, label: { en: 'Redo', de: 'Wiederherstellen' } },
  { id: CMD.copy, label: { en: 'Copy topics', de: 'Themen kopieren' } },
  { id: CMD.cut, label: { en: 'Cut topics', de: 'Themen ausschneiden' } },
  { id: CMD.paste, label: { en: 'Paste', de: 'Einfügen' } },
];

export function commandLabel(id: string, lang: Lang = 'en'): string {
  const def = COMMAND_DEFS.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown command id ${id}`);
  return def.label[lang];
}

export function isCommandId(id: string): id is CommandId {
  return COMMAND_DEFS.some((d) => d.id === id);
}
