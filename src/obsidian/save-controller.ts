/**
 * Pure state machine for saving and external-change handling of one open file. No timers, no
 * Obsidian: the view feeds events in and performs the returned action. This keeps the
 * "never lose edits silently" rules testable.
 *
 *   clean --edit--> dirty --beginSave--> saving --saveSucceeded--> clean (or dirty if edited meanwhile)
 *                                          '--saveFailed--> error (still dirty, retry on next save)
 *   external change while dirty (and warning on) --> conflict, until resolved
 */
export type SaveState = 'clean' | 'dirty' | 'saving' | 'error' | 'conflict';

export type ExternalAction =
  /** Our own write, or nothing to do. */
  | 'ignore'
  /** No local edits: load the file silently (the view shows a Notice). */
  | 'reload'
  /** Local edits and warning enabled: ask the user (keep mine / load theirs / save copy). */
  | 'prompt'
  /** Local edits, warning disabled: keep local edits; the next save overwrites the file. */
  | 'keep-local';

export type ConflictChoice = 'keep-mine' | 'load-theirs' | 'save-copy';
export type ConflictResolution =
  /** Save our version over the file now. */
  | 'save-now'
  /** Replace the editor content by the file on disk. */
  | 'reload'
  /** Write our version to a new file, then reload the file on disk. */
  | 'copy-then-reload';

export interface SaveControllerOptions {
  warnOnExternalChange: boolean;
}

export class SaveController {
  private st: SaveState = 'clean';
  /** Edits made while a save was in flight; they are not part of the bytes being written. */
  private editedDuringSave = false;
  private warn: boolean;

  constructor(opts: SaveControllerOptions) {
    this.warn = opts.warnOnExternalChange;
  }

  get state(): SaveState {
    return this.st;
  }

  /** True when the in-memory workbook differs from what is on disk. */
  get hasUnsavedChanges(): boolean {
    return this.st !== 'clean';
  }

  setWarnOnExternalChange(v: boolean): void {
    this.warn = v;
  }

  /** A local edit happened. Returns true when an autosave should be scheduled. */
  markDirty(): boolean {
    switch (this.st) {
      case 'saving':
        this.editedDuringSave = true;
        return false;
      case 'conflict':
        return false;
      default:
        this.st = 'dirty';
        return true;
    }
  }

  /** Call right before writing. False = do not write (already saving, in conflict, or nothing to save). */
  beginSave(force = false): boolean {
    if (this.st === 'saving' || this.st === 'conflict') return false;
    if (this.st === 'clean' && !force) return false;
    this.st = 'saving';
    this.editedDuringSave = false;
    return true;
  }

  /** Returns true when edits arrived during the write and another save is needed. */
  saveSucceeded(): boolean {
    if (this.st !== 'saving') return false;
    if (this.editedDuringSave) {
      this.st = 'dirty';
      this.editedDuringSave = false;
      return true;
    }
    this.st = 'clean';
    return false;
  }

  saveFailed(): void {
    if (this.st === 'saving') this.st = 'error';
  }

  /** The editor content was replaced by the file on disk (load, reload, load-theirs). */
  loaded(): void {
    this.st = 'clean';
    this.editedDuringSave = false;
  }

  /**
   * The file was modified. `own` = we wrote it ourselves. While a save runs, a foreign change counts
   * as a local-edits situation: our write may already have replaced it, so we ask rather than guess.
   */
  externalChange(own: boolean): ExternalAction {
    if (own) return 'ignore';
    if (this.st === 'clean') return 'reload';
    if (this.st === 'conflict') return 'ignore';
    if (!this.warn) return 'keep-local';
    this.st = 'conflict';
    return 'prompt';
  }

  /** The user decided in the conflict dialog. */
  resolveConflict(choice: ConflictChoice): ConflictResolution {
    if (this.st !== 'conflict') throw new Error('No conflict to resolve');
    // Back to dirty: our edits still exist until the chosen action finishes.
    this.st = 'dirty';
    switch (choice) {
      case 'keep-mine':
        return 'save-now';
      case 'load-theirs':
        return 'reload';
      case 'save-copy':
        return 'copy-then-reload';
    }
  }
}
