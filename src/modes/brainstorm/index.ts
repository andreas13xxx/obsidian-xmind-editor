import { addChild, findSheet, getTopic } from '../../model/index';
import type { EditCommandStack } from '../../model/index';

export const DEFAULT_BRAINSTORM_MS = 5 * 60 * 1000;

export type BrainstormState = 'idle' | 'running' | 'paused' | 'ended';
export type BrainstormEndReason = 'time' | 'user';

export interface BrainstormTick {
  remainingMs: number;
  elapsedMs: number;
}

export interface BrainstormSummary {
  count: number;
  ideaIds: string[];
  elapsedMs: number;
  reason: BrainstormEndReason;
}

/** Time source; replaceable in tests. */
export interface BrainstormClock {
  now(): number;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const realClock: BrainstormClock = {
  now: () => Date.now(),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
};

export interface BrainstormOptions {
  stack: EditCommandStack;
  sheetId: string;
  /** Topic that receives the ideas (default: the root topic). */
  targetId?: string;
  durationMs?: number;
  /** Make the whole session one undo step (default true). */
  groupUndo?: boolean;
  tickMs?: number;
  clock?: BrainstormClock;
}

export interface BrainstormKey {
  key: string;
  shiftKey?: boolean;
}

/**
 * Quick idea collection with a time limit. Ideas become children of the target topic. A new idea at
 * `level` n becomes a child of the latest idea of level n-1 (level 0 = child of the target). The level is
 * kept between ideas, so a list of sub-ideas can be typed in a row. No DOM: the view feeds it text and keys.
 */
export class BrainstormSession {
  readonly targetId: string;
  private readonly stack: EditCommandStack;
  private readonly sheetId: string;
  private readonly groupUndo: boolean;
  private readonly clock: BrainstormClock;
  private readonly tickMs: number;
  private durationMs: number;
  private st: BrainstormState = 'idle';
  private elapsedBefore = 0;
  private runningSince = 0;
  private handle: unknown;
  private ids: string[] = [];
  /** Latest idea per level, index = level. */
  private latest: string[] = [];
  private level = 0;
  private grouped = false;
  private tickListeners = new Set<(t: BrainstormTick) => void>();
  private endListeners = new Set<(s: BrainstormSummary) => void>();
  private ideaListeners = new Set<(id: string, level: number) => void>();

  constructor(opts: BrainstormOptions) {
    this.stack = opts.stack;
    this.sheetId = opts.sheetId;
    const sheet = findSheet(opts.stack.workbook, opts.sheetId);
    this.targetId = opts.targetId ?? sheet.rootTopic.id;
    getTopic(sheet, this.targetId); // throws when missing
    this.durationMs = opts.durationMs ?? DEFAULT_BRAINSTORM_MS;
    if (!(this.durationMs > 0)) throw new Error('The brainstorm time limit must be positive');
    this.groupUndo = opts.groupUndo ?? true;
    this.clock = opts.clock ?? realClock;
    this.tickMs = opts.tickMs ?? 1000;
  }

  get state(): BrainstormState {
    return this.st;
  }
  /** Level the next idea will be added at (what Tab / Shift+Tab change). */
  get pendingLevel(): number {
    return this.level;
  }
  get ideaCount(): number {
    return this.ids.length;
  }
  get elapsedMs(): number {
    return this.elapsedBefore + (this.st === 'running' ? this.clock.now() - this.runningSince : 0);
  }
  get remainingMs(): number {
    return Math.max(0, this.durationMs - this.elapsedMs);
  }

  onTick(l: (t: BrainstormTick) => void): () => void {
    this.tickListeners.add(l);
    return () => this.tickListeners.delete(l);
  }
  onEnd(l: (s: BrainstormSummary) => void): () => void {
    this.endListeners.add(l);
    return () => this.endListeners.delete(l);
  }
  onIdea(l: (id: string, level: number) => void): () => void {
    this.ideaListeners.add(l);
    return () => this.ideaListeners.delete(l);
  }

  start(): void {
    if (this.st !== 'idle') throw new Error(`Cannot start a brainstorm that is ${this.st}`);
    if (this.groupUndo) {
      this.stack.beginGroup('Brainstorm');
      this.grouped = true;
    }
    this.run();
  }

  pause(): void {
    if (this.st !== 'running') return;
    this.elapsedBefore += this.clock.now() - this.runningSince;
    this.st = 'paused';
    this.stopTimer();
    this.emitTick();
  }

  resume(): void {
    if (this.st !== 'paused') return;
    this.run();
  }

  /** Adds more time, e.g. when the limit is reached soon. */
  extend(ms: number): void {
    if (this.st === 'ended') return;
    this.durationMs += ms;
    this.emitTick();
  }

  end(reason: BrainstormEndReason = 'user'): BrainstormSummary {
    if (this.st === 'ended') return this.summary(reason);
    if (this.st === 'running') this.elapsedBefore += this.clock.now() - this.runningSince;
    this.st = 'ended';
    this.stopTimer();
    if (this.grouped) {
      this.grouped = false;
      this.stack.endGroup();
    }
    const s = this.summary(reason);
    for (const l of [...this.endListeners]) l(s);
    return s;
  }

  /** Adds an idea at the pending level. Empty text and ideas outside the running state are ignored (undefined). */
  addIdea(text: string): string | undefined {
    const title = text.trim();
    if (this.st !== 'running' || !title) return undefined;
    const level = Math.min(this.level, this.latest.length);
    const parentId = level === 0 ? this.targetId : this.latest[level - 1]!;
    const cmd = addChild(this.sheetId, parentId, { title });
    this.stack.execute(cmd);
    this.latest.length = level;
    this.latest[level] = cmd.topicId;
    this.level = level;
    this.ids.push(cmd.topicId);
    for (const l of [...this.ideaListeners]) l(cmd.topicId, level);
    return cmd.topicId;
  }

  /** Tab: the next idea becomes a child of the previous one (only possible after an idea). */
  indent(): void {
    if (this.level < this.latest.length) this.level += 1;
  }

  /** Shift+Tab. */
  outdent(): void {
    if (this.level > 0) this.level -= 1;
  }

  /**
   * Key handling of the quick input: Enter adds `text` as idea (returns its id), Tab indents, Shift+Tab outdents,
   * Escape ends the session. Returns whether the key was handled; `added` is set when an idea was created
   * (the view then clears the input).
   */
  handleKey(ev: BrainstormKey, text: string): { handled: boolean; added?: string } {
    switch (ev.key) {
      case 'Enter': {
        if (ev.shiftKey) return { handled: false };
        const added = this.addIdea(text);
        return added ? { handled: true, added } : { handled: true };
      }
      case 'Tab':
        if (ev.shiftKey) this.outdent();
        else this.indent();
        return { handled: true };
      case 'Escape':
        this.end('user');
        return { handled: true };
      default:
        return { handled: false };
    }
  }

  private run(): void {
    this.st = 'running';
    this.runningSince = this.clock.now();
    this.handle = this.clock.setInterval(() => this.tick(), this.tickMs);
    this.emitTick();
  }

  private tick(): void {
    if (this.st !== 'running') return;
    if (this.remainingMs <= 0) {
      this.end('time');
      return;
    }
    this.emitTick();
  }

  private emitTick(): void {
    const t = { remainingMs: this.remainingMs, elapsedMs: this.elapsedMs };
    for (const l of [...this.tickListeners]) l(t);
  }

  private stopTimer(): void {
    if (this.handle !== undefined) this.clock.clearInterval(this.handle);
    this.handle = undefined;
  }

  private summary(reason: BrainstormEndReason): BrainstormSummary {
    return { count: this.ids.length, ideaIds: [...this.ids], elapsedMs: Math.min(this.elapsedMs, this.durationMs), reason };
  }
}
