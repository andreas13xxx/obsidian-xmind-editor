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
  /** Calendar days from the first to the last day, both counted; at least 1 (a milestone of 0 days is "1 day"). */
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
  // 18 days, whatever its own fields say; XMind shows a stale 17 when it opens the file, until its Gantt view corrects it)
  const kidTasks = kids.map(plannedTaskOf).filter((k): k is PlannedTask => k?.start !== undefined);
  const summary = kidTasks.length > 0;
  const start = summary ? Math.min(...kidTasks.map((k) => k.start as number)) : num(f['start']);
  const due = summary ? Math.max(...kidTasks.map((k) => (k.due ?? k.start) as number)) : num(f['due']);
  const duration = summary ? undefined : num(f['duration']);
  // XMind 27: a task shows its stored duration in days; a summary task (and a task without a duration) the days from its
  // first to its last calendar day, both counted (1 to 18 February is 18 days)
  const span = start !== undefined && due !== undefined && due >= start ? Math.round((localDay(due) - localDay(start)) / DAY) + 1 : undefined;
  const days = start === undefined ? undefined : Math.max(1, duration !== undefined && duration > 0 ? Math.round(duration / DAY) : span ?? 1);
  const assignees = Array.isArray(f['assignees']) ? (f['assignees'] as unknown[]).filter((a): a is string => typeof a === 'string') : [];
  return { priority: num(f['priority']), progress: Math.max(0, Math.min(1, progress)), start, due: start !== undefined ? due ?? start : undefined, days, assignees };
}

/** One row of the Gantt chart. */
export interface GanttRow {
  id: string;
  title: string;
  depth: number;
  /** Has planned sub-tasks (drawn as a summary bar). */
  summary: boolean;
  /** First and last day of the bar, as UTC midnight in ms (both days are covered). */
  first: number;
  last: number;
  /** Days shown in the table (the task's duration; a summary's span). */
  days: number;
  progress: number;
  dependencies: Array<{ type: 'FS' | 'SS' | 'FF' | 'SF'; id: string }>;
}

/**
 * The local calendar day of a moment, as UTC midnight of that date: XMind 27 shows task dates in local time (a due of
 * 23:59:59 UTC is the next day in Berlin) and counts both the first and the last day.
 */
export function localDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}
const dayOf = localDay;

/**
 * The planned tasks of a sheet in outline order, as XMind 27's Gantt chart lists them (screenshot of tasks.xmind): a
 * summary row for every task with planned sub-tasks, its bar from the first sub-task's start to the last one's end.
 * Tasks without a start are left out.
 */
export function ganttRows(root: Topic): GanttRow[] {
  const rows: GanttRow[] = [];
  const walk = (t: Topic, depth: number): void => {
    const p = plannedTaskOf(t);
    const kids = t.children.attached;
    if (p && p.start !== undefined) {
      const first = dayOf(p.start);
      const last = Math.max(first, dayOf(p.due ?? p.start));
      const deps = fields(t)?.['dependencies'];
      rows.push({
        id: t.id,
        title: t.title,
        depth,
        summary: kids.some((k) => plannedTaskOf(k)?.start !== undefined),
        first,
        last,
        days: p.days ?? Math.round((last - first) / DAY) + 1,
        progress: p.progress,
        dependencies: Array.isArray(deps)
          ? (deps as Array<{ type?: unknown; id?: unknown }>).flatMap((d) => (typeof d?.id === 'string' && ['FS', 'SS', 'FF', 'SF'].includes(String(d.type)) ? [{ type: d.type as GanttRow['dependencies'][number]['type'], id: d.id }] : []))
          : [],
      });
      for (const k of kids) walk(k, depth + 1);
    } else for (const k of kids) walk(k, depth);
  };
  walk(root, 0);
  return rows;
}
