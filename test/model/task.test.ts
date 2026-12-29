// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createTopic } from '../../src/model/types';
import { ganttRows, isPlannedTask, plannedTaskOf } from '../../src/model/task';

const DAY = 86400000;
// local midnight: XMind writes task times in the local time of the author
const D = (iso: string): number => { const [y, m, d] = iso.split("-").map(Number); return new Date(y!, m! - 1, d!).getTime(); };
const task = (title: string, from: string, days: number, progress = 0, kids: ReturnType<typeof createTopic>[] = []) => {
  const t = createTopic(title, { id: title, task: { progress, priority: 2, extra: { start: D(from), due: days ? D(from) + days * DAY - 1 : D(from), duration: days * DAY } } });
  t.children.attached = kids;
  return t;
};

describe('planned tasks (XMind 27, tasks.xmind)', () => {
  it('tells a planned task from a check-box task', () => {
    expect(isPlannedTask(task('a', '2027-02-01', 3))).toBe(true);
    expect(isPlannedTask(createTopic('b', { task: { status: 'todo', extra: {} } }))).toBe(false);
  });

  it('a summary task spans its sub-tasks and shows the mean of their progress', () => {
    const p = task('Projekt', '2027-01-01', 99, 0, [
      task('Planung', '2027-02-01', 5, 0, [task('a', '2027-02-01', 3), task('b', '2027-02-04', 2)]),
      task('Bau', '2027-02-08', 10, 0, [task('c', '2027-02-08', 5, 0.5), task('d', '2027-02-15', 3)]),
      task('Abschluss', '2027-02-18', 1, 0, [task('m', '2027-02-18', 0)]),
    ]);
    const s = plannedTaskOf(p)!;
    expect(Math.round(s.progress * 100)).toBe(8);
    expect(s.start).toBe(D('2027-02-01'));
    expect(s.days).toBe(18); // 1 to 18 February, both days counted (XMind 27)
    expect(plannedTaskOf(p.children.attached[1]!)!.progress).toBe(0.25);
  });

  it('a milestone of 0 days counts as one day', () => {
    expect(plannedTaskOf(task('m', '2027-02-18', 0))!.days).toBe(1);
  });
});

describe('Gantt rows', () => {
  it('lists the planned tasks in outline order with summaries, days and dependencies', async () => {
    const { ganttRows } = await import('../../src/model/task');
    const a = task('a', '2027-02-01', 3);
    const b = task('b', '2027-02-04', 2);
    (b.task!.extra as Record<string, unknown>)['dependencies'] = [{ type: 'FS', id: 'a' }, { type: 'XX', id: 'a' }];
    const root = createTopic('root', { id: 'root' });
    root.children.attached = [task('Planung', '2027-02-01', 9, 0, [a, b]), createTopic('kein Task', { id: 'k' })];
    const rows = ganttRows(root);
    expect(rows.map((r) => [r.title, r.depth, r.summary, r.days])).toEqual([['Planung', 0, true, 5], ['a', 1, false, 3], ['b', 1, false, 2]]);
    expect(rows[2]!.dependencies).toEqual([{ type: 'FS', id: 'a' }]);
  });
});

describe('Gantt chart', () => {
  it('draws a bar per row and hides the sub-tasks of a folded summary', async () => {
    const { drawGantt } = await import('../../src/features/gantt');
    const { ganttRows } = await import('../../src/model/task');
    const doc = document;
    const root = createTopic('root', { id: 'root' });
    root.children.attached = [task('P', '2027-02-01', 5, 0, [task('a', '2027-02-01', 3), task('b', '2027-02-04', 2)])];
    const rows = ganttRows(root);
    expect(drawGantt(doc, rows).querySelectorAll('.mw-gantt-bar')).toHaveLength(3);
    expect(drawGantt(doc, rows, { collapsed: new Set(['P']) }).querySelectorAll('.mw-gantt-bar')).toHaveLength(1);
  });

  it('a parent is a summary row only when a sub-task has a start date', () => {
    const noStart = createTopic('kid', { id: 'kid', task: { progress: 0.2, extra: {} } });
    const parent = task('A', '2027-02-01', 3, 0, [noStart]);
    expect(ganttRows(parent).map((r) => [r.id, r.summary])).toEqual([['A', false]]);
    const withStart = task('B', '2027-02-01', 3, 0, [task('c', '2027-02-01', 2)]);
    expect(ganttRows(withStart)[0]!.summary).toBe(true);
  });
});
