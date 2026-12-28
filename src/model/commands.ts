import type { Sheet, Workbook } from './types';

/**
 * CONTRACT for edits.
 *
 * Every change is a Command. Mouse, keyboard, brainstorm mode, command palette and
 * format panel all go through the same commands, so undo/redo is uniform.
 * Commands mutate the workbook in place and must restore it exactly in `undo`.
 */
export interface Command {
  readonly label: string;
  do(wb: Workbook): void;
  undo(wb: Workbook): void;
  /** Optional: merge consecutive typing into one undo step. */
  mergeWith?(next: Command): Command | null;
}

export interface CommandStackEvents {
  /** Fired after do/undo/redo with the sheet ids that changed. */
  onChange(listener: (changedSheetIds: string[]) => void): () => void;
}

export interface CommandStack extends CommandStackEvents {
  execute(cmd: Command): void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  clear(): void;
}

export function findSheet(wb: Workbook, sheetId: string): Sheet {
  const s = wb.sheets.find((x) => x.id === sheetId);
  if (!s) throw new Error(`Sheet ${sheetId} not found`);
  return s;
}
