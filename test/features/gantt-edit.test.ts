// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GanttModal } from '../../src/features/gantt';
import type { GanttHost } from '../../src/features/gantt';
import { TaskModal, fromInputDate, toInputDate } from '../../src/features/task-modal';
import type { TaskModalResult } from '../../src/features/task-modal';
import { applyPlan, findTopic, predecessorsOf } from '../../src/model';
import { installDomHelpers } from '../mocks/obsidian';
import { makeWorkbook, sheetOf } from '../model/helpers';

installDomHelpers();
const D = (iso: string): number => { const [y, m, d] = iso.split('-').map(Number); return new Date(y!, m! - 1, d!).getTime(); };
const NOW = D('2027-03-10') + 3600000;

function sheet() {
  const wb = makeWorkbook();
  const s = sheetOf(wb);
  applyPlan(findTopic(s, 'a1')!, { start: D('2027-02-01'), days: 3 }, NOW);
  applyPlan(findTopic(s, 'a2')!, { start: D('2027-02-04'), days: 2 }, NOW);
  applyPlan(findTopic(s, 'a')!, {}, NOW);
  applyPlan(findTopic(s, 'b')!, { start: D('2027-02-08'), days: 5 }, NOW);
  return s;
}
const fire = (target: EventTarget, type: string, x = 0, y = 0): void => {
  target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
};

describe('Gantt chart editing', () => {
  let host: { [K in 'shift' | 'resize' | 'link' | 'openTask']: ReturnType<typeof vi.fn> };
  let modal: GanttModal;
  beforeEach(() => {
    host = { shift: vi.fn(), resize: vi.fn(), link: vi.fn(), openTask: vi.fn() };
    modal = new GanttModal({} as never, sheet().rootTopic, host as unknown as GanttHost);
    document.body.append(modal.modalEl);
    modal.open();
  });
  const bar = (id: string): Element => modal.contentEl.querySelector(`g.mw-gantt-bar[data-task-id="${id}"]`)!;

  it('draws handles for tasks, but not resize handles for summaries', () => {
    expect(bar('a1').querySelectorAll('[data-resize]').length).toBe(2);
    expect(bar('a').querySelectorAll('[data-resize]').length).toBe(0);
    expect(bar('a').querySelector('[data-link]')).not.toBeNull();
  });

  it('moving a bar by two day columns shifts the task by two days', () => {
    const w = Number(bar('a1').querySelector('.mw-gantt-bar-bg')!.getAttribute('width')); // 3 days * 52 - 2
    const colW = (w + 2) / 3;
    fire(bar('a1').querySelector('.mw-gantt-bar-bg')!, 'pointerdown', 100, 50);
    fire(window, 'pointermove', 100 + 2 * colW, 50);
    fire(window, 'pointerup', 100 + 2 * colW, 50);
    expect(host.shift).toHaveBeenCalledWith('a1', 2);
  });

  it('dragging the right end resizes, the left end changes the start', () => {
    const colW = (Number(bar('a1').querySelector('.mw-gantt-bar-bg')!.getAttribute('width')) + 2) / 3;
    fire(bar('a1').querySelector('[data-resize="end"]')!, 'pointerdown', 300, 50);
    fire(window, 'pointermove', 300 + colW, 50);
    fire(window, 'pointerup', 300 + colW, 50);
    expect(host.resize).toHaveBeenLastCalledWith('a1', { days: 4 });
    fire(bar('a1').querySelector('[data-resize="start"]')!, 'pointerdown', 100, 50);
    fire(window, 'pointermove', 100 + colW, 50);
    fire(window, 'pointerup', 100 + colW, 50);
    expect(host.resize).toHaveBeenLastCalledWith('a1', { start: D('2027-02-02'), days: 2 });
  });

  it('a click without moving changes nothing', () => {
    fire(bar('a1').querySelector('.mw-gantt-bar-bg')!, 'pointerdown', 100, 50);
    fire(window, 'pointerup', 101, 50);
    expect(host.shift).not.toHaveBeenCalled();
  });

  it('dropping the link dot on another bar links the two', () => {
    const target = bar('b').querySelector('.mw-gantt-bar-bg')!;
    (document as unknown as { elementFromPoint: () => Element }).elementFromPoint = () => target;
    fire(bar('a1').querySelector('[data-link]')!, 'pointerdown', 100, 50);
    fire(window, 'pointermove', 200, 120);
    fire(window, 'pointerup', 200, 120);
    expect(host.link).toHaveBeenCalledWith('a1', 'b');
  });

  it('a double click on a bar or a table cell opens the task window', () => {
    fire(bar('a2'), 'dblclick');
    expect(host.openTask).toHaveBeenLastCalledWith('a2', expect.any(Function));
    fire(modal.contentEl.querySelector('.mw-gantt-td[data-row-id="b"]')!, 'dblclick');
    expect(host.openTask).toHaveBeenLastCalledWith('b', expect.any(Function));
  });

  it('the saved image has no handles', () => {
    const saved = vi.fn();
    const m = new GanttModal({} as never, sheet().rootTopic, { ...(host as unknown as GanttHost), saveImage: saved });
    document.body.append(m.modalEl);
    m.open();
    m.contentEl.querySelector<HTMLButtonElement>('button[aria-label="Save as image"]')?.click();
    expect(saved).toHaveBeenCalledOnce();
    expect(saved.mock.calls[0]![0]).not.toContain('mw-gantt-handle');
    expect(saved.mock.calls[0]![0]).not.toContain('data-link');
  });
});

describe('task window', () => {
  const open = (id: string, submit: (r: TaskModalResult) => void = () => {}) => {
    const s = sheet();
    const m = new TaskModal({} as never, s, id, submit, { now: () => NOW });
    document.body.append(m.modalEl);
    m.open();
    return { m, s };
  };
  const change = (el: HTMLInputElement | HTMLSelectElement, v: string): void => {
    el.value = v;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('formats and parses input dates', () => {
    expect(toInputDate(D('2027-02-01'))).toBe('2027-02-01');
    expect(fromInputDate('2027-02-01')).toBe(D('2027-02-01'));
    expect(fromInputDate('')).toBeUndefined();
  });

  it('shows the task of a topic and keeps start, due date and duration in step', () => {
    const { m } = open('b');
    const inputs = [...m.contentEl.querySelectorAll('input')] as HTMLInputElement[];
    const [duration, start, due] = inputs;
    expect([duration!.value, start!.value, due!.value]).toEqual(['5', '2027-02-08', '2027-02-12']);
    change(duration!, '7');
    expect(due!.value).toBe('2027-02-14');
    change(start!, '2027-02-10');
    expect(due!.value).toBe('2027-02-16');
    change(due!, '2027-02-11');
    expect(duration!.value).toBe('2');
  });

  it('a plain topic starts today for one day with P2', () => {
    const { m } = open('c');
    const inputs = [...m.contentEl.querySelectorAll('input')] as HTMLInputElement[];
    expect([inputs[0]!.value, inputs[1]!.value]).toEqual(['1', '2027-03-10']);
    expect((m.contentEl.querySelectorAll('select')[1] as HTMLSelectElement).value).toBe('2');
    expect([...m.contentEl.querySelectorAll('button')].some((b) => b.textContent === 'Remove task')).toBe(false);
  });

  it('a summary task shows its dates but cannot change them', () => {
    const { m } = open('a');
    const inputs = [...m.contentEl.querySelectorAll('input')] as HTMLInputElement[];
    expect(inputs[0]!.disabled && inputs[1]!.disabled && inputs[2]!.disabled).toBe(true);
    expect(inputs[1]!.value).toBe('2027-02-01');
    expect(m.contentEl.querySelector('.mw-task-note')).not.toBeNull();
  });

  it('saves the edits of the task and of the tasks that link to it', () => {
    let got: TaskModalResult | undefined;
    const { m, s } = open('a1', (r) => (got = r));
    const selects = [...m.contentEl.querySelectorAll('select')] as HTMLSelectElement[];
    change(selects[0]!, '0.5'); // progress
    change(selects[1]!, '4'); // priority
    // predecessors: none offered for a1 that is itself a predecessor-free task: add a2 as a successor
    const links = [...m.contentEl.querySelectorAll('.mw-task-links')];
    const succ = links[1]!;
    const pick = succ.querySelector('select') as HTMLSelectElement;
    expect([...pick.options].map((o) => o.value)).toContain('b');
    change(pick, 'b');
    (succ.querySelector('.mw-task-link-add button') as HTMLButtonElement).click();
    (m.contentEl.querySelector('.mod-cta') as HTMLButtonElement).click();
    expect(got?.kind).toBe('edit');
    const entries = (got as Extract<TaskModalResult, { kind: 'edit' }>).entries;
    expect(entries[0]!.id).toBe('a1');
    expect(entries[0]!.patch).toMatchObject({ priority: 4, progress: 0.5 }); // dates untouched, so not sent
    expect(entries[1]).toEqual({ id: 'b', patch: { predecessors: [{ type: 'FS', id: 'a1' }] } });
    expect(predecessorsOf(findTopic(s, 'b')!)).toEqual([]); // the window only reports, the command applies
  });

  it('does not offer a link that would make two tasks wait for each other', () => {
    const s = sheet();
    applyPlan(findTopic(s, 'b')!, { predecessors: [{ type: 'FS', id: 'a1' }] });
    const m = new TaskModal({} as never, s, 'a1', () => {}, { now: () => NOW });
    document.body.append(m.modalEl);
    m.open();
    const pred = m.contentEl.querySelectorAll('.mw-task-links')[0]!.querySelector('select') as HTMLSelectElement;
    expect([...pred.options].map((o) => o.value)).not.toContain('b');
  });

  it('removes the task', () => {
    let got: TaskModalResult | undefined;
    const { m } = open('b', (r) => (got = r));
    (m.contentEl.querySelector('.mod-warning') as HTMLButtonElement).click();
    expect(got).toEqual({ kind: 'remove' });
  });

  it('a task that is already a pending predecessor is not offered as a successor', () => {
    const { m } = open('a1');
    const [pred, succ] = [...m.contentEl.querySelectorAll('.mw-task-links')];
    const pick = pred!.querySelector('select') as HTMLSelectElement;
    change(pick, 'b');
    (pred!.querySelector('.mw-task-link-add button') as HTMLButtonElement).click();
    const offered = [...(succ!.querySelector('select') as HTMLSelectElement).options].map((o) => o.value);
    expect(offered).not.toContain('b');
  });

  it('a saved milestone stays a milestone when only the priority changes', () => {
    let got: TaskModalResult | undefined;
    const s = sheet();
    applyPlan(findTopic(s, 'b')!, { days: 0 });
    const m = new TaskModal({} as never, s, 'b', (r) => (got = r), { now: () => NOW });
    document.body.append(m.modalEl);
    m.open();
    change(m.contentEl.querySelectorAll('select')[1] as HTMLSelectElement, '3');
    (m.contentEl.querySelector('.mod-cta') as HTMLButtonElement).click();
    const patch = (got as Extract<TaskModalResult, { kind: 'edit' }>).entries[0]!.patch;
    expect(patch.priority).toBe(3);
    expect('days' in patch || 'start' in patch).toBe(false);
  });
});

