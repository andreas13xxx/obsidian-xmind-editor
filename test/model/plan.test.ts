// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { addDays, applyPlan, cascadeIds, hasCycle, dayStart, dueOf, findTopic, plannedTaskOf, predecessorsOf, removePlan, setPlans, shiftPlanned, spanDays, successorsOf, wouldCycle } from '../../src/model';
import { expectUndoRedo, makeWorkbook, sheetOf } from './helpers';

const D = (iso: string): number => { const [y, m, d] = iso.split('-').map(Number); return new Date(y!, m! - 1, d!).getTime(); };
const DAY = 86400000;
const NOW = D('2027-03-10') + 5 * 3600000;

/** r -> a(A1 a1, A2 a2) planned, b planned, c plain */
function planned() {
  const wb = makeWorkbook();
  const s = sheetOf(wb);
  const at = (id: string) => findTopic(s, id)!;
  applyPlan(at('a1'), { start: D('2027-02-01'), days: 3 }, NOW);
  applyPlan(at('a2'), { start: D('2027-02-04'), days: 2 }, NOW);
  applyPlan(at('a'), { priority: 1 }, NOW);
  applyPlan(at('b'), { start: D('2027-02-08'), days: 5 }, NOW);
  return { wb, s, at };
}

describe('dates', () => {
  it('counts calendar days, first and last', () => {
    expect(spanDays(D('2027-02-01'), D('2027-02-18') + 3600000)).toBe(18);
    expect(dueOf(D('2027-02-01'), 3)).toBe(D('2027-02-04') - 1);
    expect(dueOf(D('2027-02-01'), 0)).toBe(D('2027-02-01'));
    expect(addDays(D('2027-03-27') + 5 * 3600000, 2)).toBe(D('2027-03-29')); // across the change to summer time
    expect(dayStart(NOW)).toBe(D('2027-03-10'));
  });
});

describe('applyPlan', () => {
  it('makes a plain topic a planned task: today, one day, P2, 0 %', () => {
    const { at } = planned();
    applyPlan(at('c'), {}, NOW);
    const p = plannedTaskOf(at('c'))!;
    expect(p.start).toBe(D('2027-03-10'));
    expect(p.days).toBe(1);
    expect(p.priority).toBe(2);
    expect(p.progress).toBe(0);
    expect(at('c').task!.extra['dependencies']).toEqual([]);
  });

  it('a new duration moves the due date, a new start keeps the duration, a new due date sets the duration', () => {
    const { at } = planned();
    applyPlan(at('b'), { days: 7 });
    expect(plannedTaskOf(at('b'))!.days).toBe(7);
    expect(at('b').task!.extra['due']).toBe(D('2027-02-15') - 1);
    applyPlan(at('b'), { start: D('2027-02-10') });
    expect(plannedTaskOf(at('b'))!.days).toBe(7);
    expect(at('b').task!.extra['due']).toBe(D('2027-02-17') - 1);
    applyPlan(at('b'), { due: D('2027-02-12') + 7200000 });
    expect(plannedTaskOf(at('b'))!.days).toBe(3);
    expect(at('b').task!.extra['duration']).toBe(3 * DAY);
  });

  it('progress 100 % marks a task with a status as done and back', () => {
    const { at } = planned();
    at('b').task!.status = 'todo';
    applyPlan(at('b'), { progress: 1 });
    expect(at('b').task!.status).toBe('done');
    applyPlan(at('b'), { progress: 0.25 });
    expect(at('b').task!.status).toBe('todo');
  });

  it('keeps priority in 1..9, assignees trimmed, and the lock flag', () => {
    const { at } = planned();
    applyPlan(at('b'), { priority: 12, assignees: [' Anna ', ''], lockDuration: true });
    expect(at('b').task!.priority).toBe(9);
    expect(plannedTaskOf(at('b'))!.assignees).toEqual(['Anna']);
    expect(at('b').task!.extra['lockDuration']).toBe(true);
    applyPlan(at('b'), { assignees: [] });
    expect(plannedTaskOf(at('b'))!.assignees).toEqual([]);
  });
});

describe('dependencies', () => {
  it('stores predecessors on the waiting task and finds successors', () => {
    const { s, at } = planned();
    applyPlan(at('b'), { predecessors: [{ type: 'FS', id: 'a' }, { type: 'FS', id: 'a' }, { type: 'SS', id: 'a1' }] });
    expect(predecessorsOf(at('b'))).toEqual([{ type: 'FS', id: 'a' }, { type: 'SS', id: 'a1' }]);
    expect(successorsOf(s, 'a')).toEqual([{ type: 'FS', id: 'b' }]);
  });

  it('an undated planned topic does not get a date from a link edit', () => {
    const { at } = planned();
    at('c').task = { progress: 0.5, extra: {} };
    applyPlan(at('c'), { predecessors: [{ type: 'FS', id: 'a1' }] }, NOW);
    expect(at('c').task!.extra['start']).toBeUndefined();
    expect(at('c').task!.priority).toBeUndefined();
    expect(predecessorsOf(at('c'))).toEqual([{ type: 'FS', id: 'a1' }]);
  });

  it('finds a loop in the whole sheet', () => {
    const { s, at } = planned();
    expect(hasCycle(s)).toBe(false);
    applyPlan(at('a2'), { predecessors: [{ type: 'FS', id: 'a1' }] });
    applyPlan(at('a1'), { predecessors: [{ type: 'FS', id: 'a2' }] });
    expect(hasCycle(s)).toBe(true);
  });

  it('sees a loop', () => {
    const { s, at } = planned();
    applyPlan(at('b'), { predecessors: [{ type: 'FS', id: 'a' }] });
    expect(wouldCycle(s, 'b', 'a')).toBe(true);
    expect(wouldCycle(s, 'a', 'b')).toBe(false);
    expect(wouldCycle(s, 'a', 'a')).toBe(true);
  });
});

describe('commands', () => {
  it('setPlans edits several tasks in one undoable step and rewrites the summary above', () => {
    const { wb } = planned();
    const { after } = expectUndoRedo(wb, setPlans('s1', [{ id: 'a2', patch: { days: 5 } }, { id: 'b', patch: { predecessors: [{ type: 'FS', id: 'a2' }] } }], NOW));
    const s = sheetOf(after);
    const a = plannedTaskOf(findTopic(s, 'a')!)!;
    expect(a.days).toBe(8); // 1 to 8 February: A1 1-3, A2 4-8
    expect(findTopic(s, 'a')!.task!.extra['duration']).toBe(8 * DAY);
    expect(predecessorsOf(findTopic(s, 'b')!)).toEqual([{ type: 'FS', id: 'a2' }]);
  });

  it('shiftPlanned moves a summary with its sub-tasks', () => {
    const { wb } = planned();
    const { after } = expectUndoRedo(wb, shiftPlanned('s1', 'a', 7));
    const s = sheetOf(after);
    expect(plannedTaskOf(findTopic(s, 'a1')!)!.start).toBe(D('2027-02-08'));
    expect(plannedTaskOf(findTopic(s, 'a2')!)!.start).toBe(D('2027-02-11'));
    expect(plannedTaskOf(findTopic(s, 'a')!)!.start).toBe(D('2027-02-08'));
    expect(plannedTaskOf(findTopic(s, 'b')!)!.start).toBe(D('2027-02-08')); // untouched
  });

  it('removePlan takes the task away and the links that pointed to it', () => {
    const { wb, at } = planned();
    applyPlan(at('b'), { predecessors: [{ type: 'FS', id: 'a1' }] });
    const { after } = expectUndoRedo(wb, removePlan('s1', 'a1'));
    const s = sheetOf(after);
    expect(findTopic(s, 'a1')!.task).toBeUndefined();
    expect(predecessorsOf(findTopic(s, 'b')!)).toEqual([]);
    expect(plannedTaskOf(findTopic(s, 'a')!)!.start).toBe(D('2027-02-04'));
  });
});

describe('successors follow', () => {
  /** a1 (1-3 Feb) -> a2 (4-5 Feb) -> b (8-12 Feb), all finish to start; c plain */
  function chain() {
    const f = planned();
    applyPlan(f.at('a2'), { predecessors: [{ type: 'FS', id: 'a1' }] });
    applyPlan(f.at('b'), { predecessors: [{ type: 'FS', id: 'a2' }] });
    return f;
  }

  it('pushes a successor that would start too early, and its successors after it', () => {
    const { wb } = chain();
    const { after } = expectUndoRedo(wb, shiftPlanned('s1', 'a1', 5)); // a1 now 6-8 Feb
    const s = sheetOf(after);
    expect(plannedTaskOf(findTopic(s, 'a2')!)!.start).toBe(D('2027-02-09'));
    expect(plannedTaskOf(findTopic(s, 'b')!)!.start).toBe(D('2027-02-11')); // a2 ends 10 Feb
    expect(plannedTaskOf(findTopic(s, 'a')!)!.start).toBe(D('2027-02-06')); // the summary above is written again
  });

  it('never closes a gap: a successor that still starts late stays put', () => {
    const { wb } = chain();
    const { after } = expectUndoRedo(wb, shiftPlanned('s1', 'a1', 1));
    const s = sheetOf(after);
    expect(plannedTaskOf(findTopic(s, 'a2')!)!.start).toBe(D('2027-02-05'));
    expect(plannedTaskOf(findTopic(s, 'b')!)!.start).toBe(D('2027-02-08'));
  });

  it('a longer task pushes its successor', () => {
    const { wb } = chain();
    const { after } = expectUndoRedo(wb, setPlans('s1', [{ id: 'a1', patch: { days: 6 } }], NOW)); // 1-6 Feb
    expect(plannedTaskOf(findTopic(sheetOf(after), 'a2')!)!.start).toBe(D('2027-02-07'));
  });

  it('knows the other link kinds', () => {
    const { wb, at } = planned();
    applyPlan(at('b'), { predecessors: [{ type: 'SS', id: 'a1' }] });
    const s = sheetOf(wb);
    shiftPlanned('s1', 'a1', 10).do(wb);
    expect(plannedTaskOf(findTopic(s, 'b')!)!.start).toBe(D('2027-02-11')); // SS: same first day as a1
    applyPlan(at('b'), { predecessors: [{ type: 'FF', id: 'a2' }] });
    shiftPlanned('s1', 'a2', 20).do(wb); // a2 now ends 25 Feb; FF: b ends the same day at the earliest
    expect(dayStart(plannedTaskOf(findTopic(s, 'b')!)!.due!)).toBe(D('2027-02-25'));
  });

  it('a new link pushes the task it points to', () => {
    const { wb } = planned();
    const { after } = expectUndoRedo(wb, setPlans('s1', [{ id: 'b', patch: { predecessors: [{ type: 'FS', id: 'a2' }] } }], NOW));
    expect(plannedTaskOf(findTopic(sheetOf(after), 'b')!)!.start).toBe(D('2027-02-08')); // a2 ends 5 Feb: already late enough
    const { after: again } = expectUndoRedo(wb, setPlans('s1', [{ id: 'a2', patch: { days: 10 } }], NOW));
    expect(plannedTaskOf(findTopic(sheetOf(again), 'b')!)!.start).toBe(D('2027-02-14'));
  });

  it('survives a loop in an imported file', () => {
    const { wb, at } = planned();
    at('a1').task!.extra['dependencies'] = [{ type: 'FS', id: 'b' }];
    at('b').task!.extra['dependencies'] = [{ type: 'FS', id: 'a1' }];
    expect(() => shiftPlanned('s1', 'a1', 3).do(wb)).not.toThrow();
    expect(cascadeIds(sheetOf(wb), ['a1']).has('b')).toBe(true);
  });
});
