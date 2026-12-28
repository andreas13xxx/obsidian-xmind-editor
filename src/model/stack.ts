import type { Command, CommandStack } from './commands';
import type { Workbook } from './types';

/** A command that knows which sheets it touches (otherwise all sheets are reported as changed). */
export interface SheetCommand extends Command {
  readonly sheetIds?: readonly string[];
}

export interface CommandStackOptions {
  maxDepth?: number;
}

export interface EditCommandStack extends CommandStack {
  readonly workbook: Workbook;
  setWorkbook(wb: Workbook): void;
  setMaxDepth(n: number): void;
  readonly maxDepth: number;
  /** Top of the undo stack (for the controller: "is my last command still on top?"). */
  peekUndo(): Command | undefined;
  /** All commands executed until `endGroup` become one undo step. Not nestable. */
  beginGroup(label?: string): void;
  endGroup(): void;
  readonly inGroup: boolean;
}

export const DEFAULT_MAX_DEPTH = 200;

export function compositeCommand(label: string, cmds: readonly Command[]): SheetCommand {
  const ids = new Set<string>();
  let all = true;
  for (const c of cmds) {
    const s = (c as SheetCommand).sheetIds;
    if (s) s.forEach((x) => ids.add(x));
    else all = false;
  }
  return {
    label,
    ...(all ? { sheetIds: [...ids] } : {}),
    do(wb) {
      let done = 0;
      try {
        for (const c of cmds) {
          c.do(wb);
          done++;
        }
      } catch (e) {
        for (let i = done - 1; i >= 0; i--) cmds[i]!.undo(wb);
        throw e;
      }
    },
    undo(wb) {
      for (let i = cmds.length - 1; i >= 0; i--) cmds[i]!.undo(wb);
    },
  };
}

export function createCommandStack(wb: Workbook, opts: CommandStackOptions = {}): EditCommandStack {
  let workbook = wb;
  let maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH;
  let undoS: Command[] = [];
  let redoS: Command[] = [];
  let group: { label: string; cmds: Command[] } | null = null;
  const listeners = new Set<(ids: string[]) => void>();

  const changed = (cmd: Command): string[] => (cmd as SheetCommand).sheetIds?.slice() ?? workbook.sheets.map((s) => s.id);
  const emit = (ids: string[]): void => {
    for (const l of [...listeners]) l(ids);
  };
  const push = (cmd: Command, allowMerge: boolean): void => {
    const top = undoS[undoS.length - 1];
    const merged = allowMerge && top?.mergeWith ? top.mergeWith(cmd) : null;
    if (merged) undoS[undoS.length - 1] = merged;
    else undoS.push(cmd);
    if (undoS.length > maxDepth) undoS = undoS.slice(undoS.length - maxDepth);
  };

  return {
    get workbook() {
      return workbook;
    },
    get maxDepth() {
      return maxDepth;
    },
    get inGroup() {
      return group !== null;
    },
    setWorkbook(w) {
      workbook = w;
      undoS = [];
      redoS = [];
    },
    setMaxDepth(n) {
      if (!Number.isFinite(n) || n < 1) throw new Error('maxDepth must be >= 1');
      maxDepth = Math.floor(n);
      if (undoS.length > maxDepth) undoS = undoS.slice(undoS.length - maxDepth);
      if (redoS.length > maxDepth) redoS = redoS.slice(redoS.length - maxDepth);
    },
    peekUndo: () => undoS[undoS.length - 1],
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    execute(cmd) {
      cmd.do(workbook);
      redoS = [];
      if (group) group.cmds.push(cmd);
      else push(cmd, true);
      emit(changed(cmd));
    },
    undo() {
      if (group) return false;
      const cmd = undoS.pop();
      if (!cmd) return false;
      try {
        cmd.undo(workbook);
      } catch (e) {
        undoS.push(cmd);
        throw e;
      }
      redoS.push(cmd);
      emit(changed(cmd));
      return true;
    },
    redo() {
      if (group) return false;
      const cmd = redoS.pop();
      if (!cmd) return false;
      try {
        cmd.do(workbook);
      } catch (e) {
        redoS.push(cmd);
        throw e;
      }
      undoS.push(cmd);
      emit(changed(cmd));
      return true;
    },
    canUndo: () => undoS.length > 0 && !group,
    canRedo: () => redoS.length > 0 && !group,
    clear() {
      undoS = [];
      redoS = [];
    },
    beginGroup(label = 'Group') {
      if (group) throw new Error('A command group is already open');
      group = { label, cmds: [] };
    },
    endGroup() {
      if (!group) throw new Error('No command group is open');
      const g = group;
      group = null;
      if (g.cmds.length === 0) return;
      push(g.cmds.length === 1 ? g.cmds[0]! : compositeCommand(g.label, g.cmds), false);
    },
  };
}
