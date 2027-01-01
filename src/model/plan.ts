import { plannedTaskOf } from './task';
import type { Sheet, Task, Topic } from './types';
import { findTopic, parentOf, walk } from './tree';

/**
 * Editing the plan of a task (XMind 27's task window and Gantt chart): dates, duration, priority, progress, assignees
 * and dependencies. A planned task keeps `start`, `due` and `duration` (ms) and its `dependencies` in `task.extra`, as
 * XMind writes them; `progress` and `priority` are the known fields of `Task`. Dates are local midnights, the due date is
 * the last millisecond of the last day.
 */

export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';
export const DEPENDENCY_TYPES: readonly DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

export interface Dependency {
  type: DependencyType;
  /** The predecessor's topic id. */
  id: string;
}

/** What to change on a task; fields left out stay as they are. */
export interface PlanPatch {
  priority?: number;
  /** 0 to 1. */
  progress?: number;
  /** Local midnight of the first day, in ms. */
  start?: number;
  /** Any moment of the last day, in ms. */
  due?: number;
  /** Calendar days, first and last counted; 0 is a milestone. */
  days?: number;
  assignees?: string[];
  lockDuration?: boolean;
  /** The complete list of predecessors of this task. */
  predecessors?: Dependency[];
}

const DAY = 86400000;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Local midnight of the day a moment falls on. */
export function dayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `n` calendar days after the day of `ms` (daylight saving does not shift it). */
export function addDays(ms: number, n: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** Calendar days from the day of `start` to the day of `due`, both counted. */
export function spanDays(start: number, due: number): number {
  const a = new Date(start);
  const b = new Date(due);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY) + 1;
}

/** The last millisecond of a task that starts at `start` (a local midnight) and lasts `days`. */
export function dueOf(start: number, days: number): number {
  return days <= 0 ? start : addDays(start, days) - 1;
}

/** Predecessors stored on a task. */
export function predecessorsOf(t: Topic): Dependency[] {
  const deps = t.task?.extra['dependencies'];
  if (!Array.isArray(deps)) return [];
  return deps.flatMap((d: { type?: unknown; id?: unknown }) =>
    typeof d?.id === 'string' && (DEPENDENCY_TYPES as readonly string[]).includes(String(d.type)) ? [{ type: d.type as DependencyType, id: d.id }] : [],
  );
}

/** Tasks that wait for `id`, with the kind of link. */
export function successorsOf(sheet: Sheet, id: string): Dependency[] {
  const out: Dependency[] = [];
  walkSheet(sheet, (t) => {
    for (const d of predecessorsOf(t)) if (d.id === id) out.push({ type: d.type, id: t.id });
  });
  return out;
}

function walkSheet(sheet: Sheet, fn: (t: Topic) => void): void {
  walk(sheet.rootTopic, (t) => fn(t));
}

/** Every planned task of the sheet, in outline order (for the pickers of predecessors and successors). */
export function plannedTopics(sheet: Sheet): Topic[] {
  const out: Topic[] = [];
  walkSheet(sheet, (t) => {
    if (plannedTaskOf(t)) out.push(t);
  });
  return out;
}

/** True when linking `pred` before `succ` would make the tasks wait for each other. */
export function wouldCycle(sheet: Sheet, pred: string, succ: string): boolean {
  if (pred === succ) return true;
  // does `pred` already (indirectly) wait for `succ`?
  const seen = new Set<string>();
  const stack = [pred];
  while (stack.length) {
    const id = stack.pop() as string;
    if (id === succ) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const t = findTopic(sheet, id);
    if (t) for (const d of predecessorsOf(t)) stack.push(d.id);
  }
  return false;
}

function dedupe(list: Dependency[]): Dependency[] {
  const seen = new Set<string>();
  return list.filter((d) => {
    const k = `${d.type}:${d.id}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Whether the task has planned sub-tasks: its dates then come from them. */
export function isSummary(t: Topic): boolean {
  return t.children.attached.some((c) => plannedTaskOf(c)?.start !== undefined);
}

/** Applies a patch to one task; a topic without a task becomes a planned task (today, one day, P2, 0 %). */
export function applyPlan(t: Topic, p: PlanPatch, now: number = Date.now()): void {
  const task: Task = (t.task ??= { extra: {} });
  const ex = task.extra;
  // a topic with a progress is a planned task already (it may have no dates yet): only a plain one starts today
  const fresh = num(ex['start']) === undefined && task.start === undefined && task.progress === undefined;
  if (fresh) {
    delete task.start;
    delete task.due;
    task.progress ??= 0;
    task.priority ??= 2;
    if (!Array.isArray(ex['dependencies'])) ex['dependencies'] = [];
  }
  if (p.priority !== undefined) task.priority = Math.max(1, Math.min(9, Math.round(p.priority)));
  if (p.progress !== undefined) {
    task.progress = Math.max(0, Math.min(1, p.progress));
    if (task.status !== undefined) task.status = task.progress >= 1 ? 'done' : 'todo';
  }
  const touchesDates = fresh || p.start !== undefined || p.due !== undefined || p.days !== undefined;
  if (touchesDates) {
    const curStart = num(ex['start']);
    const curDur = num(ex['duration']);
    const curDue = num(ex['due']);
    const curDays = curDur !== undefined ? Math.round(curDur / DAY) : curStart !== undefined && curDue !== undefined ? spanDays(curStart, curDue) : 1;
    const start = dayStart(p.start ?? curStart ?? now);
    let days = curDays;
    if (p.start !== undefined && p.due !== undefined) days = spanDays(start, p.due);
    else if (p.days !== undefined) days = Math.round(p.days);
    else if (p.due !== undefined) days = spanDays(start, p.due);
    days = Math.max(0, days);
    ex['start'] = start;
    ex['due'] = dueOf(start, days);
    ex['duration'] = days * DAY;
    delete task.start;
    delete task.due;
  }
  if (p.assignees !== undefined) {
    const names = p.assignees.map((a) => a.trim()).filter(Boolean);
    if (names.length) ex['assignees'] = names;
    else delete ex['assignees'];
  }
  if (p.lockDuration !== undefined) {
    if (p.lockDuration) ex['lockDuration'] = true;
    else if ('lockDuration' in ex) ex['lockDuration'] = false;
  }
  if (p.predecessors !== undefined) {
    const old = Array.isArray(ex['dependencies']) ? (ex['dependencies'] as Array<Record<string, unknown>>) : [];
    // keep whatever else XMind stored on a link that stays
    ex['dependencies'] = dedupe(p.predecessors).map((d) => old.find((o) => o['id'] === d.id && o['type'] === d.type) ?? { type: d.type, id: d.id });
  }
}

/** Moves a task by whole days; a summary task moves all its planned sub-tasks with it. */
export function shiftPlan(t: Topic, deltaDays: number): void {
  if (!deltaDays) return;
  walk(t, (x) => {
    const start = num(x.task?.extra['start']);
    if (start === undefined) return;
    applyPlan(x, { start: addDays(start, deltaDays) });
  });
}

/** Writes the dates of every summary task above the given topics again from their sub-tasks, as XMind's Gantt chart does. */
export function refreshSummaries(sheet: Sheet, ids: readonly string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    let up = parentOf(sheet, id);
    while (up && !seen.has(up.id)) {
      seen.add(up.id);
      const own = up.task;
      if (own && isSummary(up)) {
        const p = plannedTaskOf(up);
        if (p?.start !== undefined && p.due !== undefined) {
          own.extra['start'] = dayStart(p.start);
          own.extra['due'] = dueOf(dayStart(p.start), spanDays(p.start, p.due));
          own.extra['duration'] = spanDays(p.start, p.due) * DAY;
          delete own.start;
          delete own.due;
        }
      }
      up = parentOf(sheet, up.id);
    }
  }
}

const daysBetween = (a: number, b: number): number => {
  const x = new Date(a);
  const y = new Date(b);
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / DAY);
};

/**
 * The tasks a change to `ids` may move: those tasks with everything below them, every task that (transitively) waits for
 * one of them, and all the summary tasks above. A command must remember all of them to undo.
 */
export function cascadeIds(sheet: Sheet, ids: readonly string[]): Set<string> {
  const out = new Set<string>();
  const queue = [...ids];
  while (queue.length) {
    const id = queue.pop() as string;
    const t = findTopic(sheet, id);
    if (!t) continue;
    walk(t, (x) => {
      if (out.has(x.id)) return false;
      out.add(x.id);
      for (const s of successorsOf(sheet, x.id)) queue.push(s.id);
      return undefined;
    });
  }
  for (const id of [...out]) for (let up = parentOf(sheet, id); up; up = parentOf(sheet, up.id)) out.add(up.id);
  return out;
}

/**
 * Keeps the tasks that wait for a task after it: a successor that would start (or end) too early is moved later by
 * whole days, and its own successors after it (MS Project's way; a gap is never closed). Finish to start needs the day
 * after the predecessor's last day, start to start the same first day, finish to finish the same last day, start to
 * finish a last day no earlier than the predecessor's first day.
 */
export function propagate(sheet: Sheet, seeds: readonly string[]): void {
  const queue = [...seeds];
  // dependencies from imported files may loop: every task is looked at a bounded number of times
  const budget = new Map<string, number>();
  const moved: string[] = [];
  while (queue.length) {
    const id = queue.shift() as string;
    const left = (budget.get(id) ?? 50) - 1;
    budget.set(id, left);
    if (left < 0) continue;
    const pred = findTopic(sheet, id);
    const p = pred ? plannedTaskOf(pred) : undefined;
    if (!pred || p?.start === undefined) continue;
    const pFirst = dayStart(p.start);
    const pLast = dayStart(p.due ?? p.start);
    for (const link of successorsOf(sheet, id)) {
      const succ = findTopic(sheet, link.id);
      const s = succ ? plannedTaskOf(succ) : undefined;
      if (!succ || s?.start === undefined) continue;
      const sFirst = dayStart(s.start);
      const sLast = dayStart(s.due ?? s.start);
      const delta =
        link.type === 'FS' ? daysBetween(sFirst, addDays(pLast, 1)) :
        link.type === 'SS' ? daysBetween(sFirst, pFirst) :
        link.type === 'FF' ? daysBetween(sLast, pLast) :
        daysBetween(sLast, pFirst);
      if (delta <= 0) continue;
      shiftPlan(succ, delta);
      moved.push(succ.id);
      walk(succ, (x) => void queue.push(x.id));
    }
  }
  refreshSummaries(sheet, [...seeds, ...moved]);
}

/** True when some task (transitively) waits for itself. */
export function hasCycle(sheet: Sheet): boolean {
  const state = new Map<string, 1 | 2>(); // 1: on the way, 2: done
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    const t = findTopic(sheet, id);
    if (t) for (const d of predecessorsOf(t)) if (visit(d.id)) return true;
    state.set(id, 2);
    return false;
  };
  return plannedTopics(sheet).some((t) => visit(t.id));
}
