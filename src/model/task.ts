import type { Topic } from './types';

/**
 * A planned task of XMind 27 (extension `org.xmind.ui.task` with a numeric `progress`, as XMind's Gantt chart writes
 * it): `start` and `due` in ms since 1970, `duration` in ms, `priority`, `assignees`. Checked against XMind 27
 * screenshots of test/suite/tasks.xmind. A task with only a `status` (todo / done) is a check box, not a planned task.
 */
export interface PlannedTask {
  priority: number | undefined;
  /** 0 to 1; a task with planned sub-tasks shows the mean of their progress (XMind 27: 0 %, 25 %, 0 % gives 8 %). */
  progress: number;
  start: number | undefined;
  due: number | undefined;
  /** Whole days, at least 1 (XMind shows a milestone of 0 days as "1 day"). */
  days: number | undefined;
  assignees: string[];
}

const DAY = 86400000;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The task fields of a topic, wherever the reader put them (known fields or `extra`). */
function fields(t: Topic): Record<string, unknown> | undefined {
  if (!t.task) return undefined;
  return { ...t.task.extra, ...Object.fromEntries(Object.entries(t.task).filter(([k, v]) => k !== 'extra' && v !== undefined)) };
}

export function isPlannedTask(t: Topic): boolean {
  return num(fields(t)?.['progress']) !== undefined;
}

export function plannedTaskOf(t: Topic): PlannedTask | undefined {
  const f = fields(t);
  const own = num(f?.['progress']);
  if (!f || own === undefined) return undefined;
  const kids = t.children.attached.filter(isPlannedTask);
  const progress = kids.length ? kids.reduce((s, k) => s + (plannedTaskOf(k)?.progress ?? 0), 0) / kids.length : own;
  // a summary task runs from its first sub-task's start to its last one's end (XMind 27: "Projekt" 1 to 18 February,
  // 17 days, whatever its own fields say)
  const kidTasks = kids.map(plannedTaskOf).filter((k): k is PlannedTask => k?.start !== undefined);
  const summary = kidTasks.length > 0;
  const start = summary ? Math.min(...kidTasks.map((k) => k.start as number)) : num(f['start']);
  const due = summary ? Math.max(...kidTasks.map((k) => (k.due ?? k.start) as number)) : num(f['due']);
  const duration = summary ? undefined : num(f['duration']);
  const span = start !== undefined && due !== undefined ? Math.ceil((due - start) / DAY) : undefined;
  const days = start === undefined ? undefined : Math.max(1, Math.round((duration ?? (span ?? 1) * DAY) / DAY));
  const assignees = Array.isArray(f['assignees']) ? (f['assignees'] as unknown[]).filter((a): a is string => typeof a === 'string') : [];
  return { priority: num(f['priority']), progress: Math.max(0, Math.min(1, progress)), start, due: start !== undefined ? due ?? start : undefined, days, assignees };
}
