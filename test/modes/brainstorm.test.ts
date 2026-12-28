import { describe, expect, it, vi } from 'vitest';
import { BrainstormSession } from '../../src/modes/brainstorm';
import type { BrainstormClock } from '../../src/modes/brainstorm';
import { createCommandStack, findTopic } from '../../src/model';
import { makeWorkbook, sheetOf, titles } from '../model/helpers';

function fakeClock() {
  let t = 1000;
  let fn: (() => void) | undefined;
  const clock: BrainstormClock = {
    now: () => t,
    setInterval: (f) => {
      fn = f;
      return 1;
    },
    clearInterval: () => {
      fn = undefined;
    },
  };
  return {
    clock,
    advance(ms: number) {
      t += ms;
      fn?.();
    },
    get running() {
      return fn !== undefined;
    },
  };
}

function setup(opts: { durationMs?: number; targetId?: string; groupUndo?: boolean } = {}) {
  const wb = makeWorkbook();
  const stack = createCommandStack(wb);
  const c = fakeClock();
  const s = new BrainstormSession({ stack, sheetId: 's1', clock: c.clock, ...opts });
  return { wb, stack, c, s, sheet: sheetOf(wb) };
}

describe('BrainstormSession', () => {
  it('defaults: root target, 5 minutes', () => {
    const { s } = setup();
    expect(s.targetId).toBe('r');
    expect(s.remainingMs).toBe(5 * 60 * 1000);
    expect(s.state).toBe('idle');
  });

  it('Enter adds ideas as children of the target; empty input is ignored', () => {
    const { s, sheet } = setup({ targetId: 'c' });
    s.start();
    expect(s.handleKey({ key: 'Enter' }, 'one')).toMatchObject({ handled: true, added: expect.any(String) });
    expect(s.handleKey({ key: 'Enter' }, '  ')).toEqual({ handled: true });
    s.addIdea(' two ');
    expect(titles(findTopic(sheet, 'c')!)).toEqual(['one', 'two']);
    expect(s.ideaCount).toBe(2);
  });

  it('Tab makes the next idea a child of the previous one, Shift+Tab outdents', () => {
    const { s, sheet } = setup({ targetId: 'c' });
    s.start();
    s.addIdea('a');
    expect(s.handleKey({ key: 'Tab' }, '').handled).toBe(true);
    expect(s.pendingLevel).toBe(1);
    s.addIdea('a1');
    s.addIdea('a2'); // stays at level 1
    s.handleKey({ key: 'Tab' }, ''); // cannot go deeper than previous idea + 1
    s.handleKey({ key: 'Tab' }, '');
    expect(s.pendingLevel).toBe(2);
    s.addIdea('a2x');
    s.handleKey({ key: 'Tab', shiftKey: true }, '');
    s.handleKey({ key: 'Tab', shiftKey: true }, '');
    expect(s.pendingLevel).toBe(0);
    s.addIdea('b');
    const c = findTopic(sheet, 'c')!;
    expect(titles(c)).toEqual(['a', 'b']);
    expect(titles(c.children.attached[0]!)).toEqual(['a1', 'a2']);
    expect(titles(c.children.attached[0]!.children.attached[1]!)).toEqual(['a2x']);
    s.handleKey({ key: 'Tab', shiftKey: true }, '');
    expect(s.pendingLevel).toBe(0);
  });

  it('Tab before any idea does nothing', () => {
    const { s } = setup();
    s.start();
    s.indent();
    expect(s.pendingLevel).toBe(0);
  });

  it('Escape ends the session; summary has the count', () => {
    const { s } = setup();
    const onEnd = vi.fn();
    s.onEnd(onEnd);
    s.start();
    s.addIdea('x');
    s.addIdea('y');
    expect(s.handleKey({ key: 'Escape' }, '')).toEqual({ handled: true });
    expect(s.state).toBe('ended');
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ count: 2, reason: 'user' }));
    expect(s.addIdea('late')).toBeUndefined();
  });

  it('ticks, ends when time is up, and stops the timer', () => {
    const { s, c } = setup({ durationMs: 3000 });
    const ticks: number[] = [];
    const onEnd = vi.fn();
    s.onTick((t) => ticks.push(t.remainingMs));
    s.onEnd(onEnd);
    s.start();
    c.advance(1000);
    c.advance(1000);
    expect(ticks).toEqual([3000, 2000, 1000]);
    c.advance(1000);
    expect(s.state).toBe('ended');
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ reason: 'time', elapsedMs: 3000 }));
    expect(c.running).toBe(false);
  });

  it('pause stops the clock and blocks ideas; resume continues', () => {
    const { s, c } = setup({ durationMs: 10_000 });
    s.start();
    c.advance(2000);
    s.pause();
    expect(c.running).toBe(false);
    expect(s.addIdea('x')).toBeUndefined();
    c.advance(5000);
    expect(s.remainingMs).toBe(8000);
    s.resume();
    c.advance(1000);
    expect(s.remainingMs).toBe(7000);
    s.extend(1000);
    expect(s.remainingMs).toBe(8000);
  });

  it('the whole session is one undo step (and optionally not)', () => {
    const a = setup();
    a.s.start();
    a.s.addIdea('1');
    a.s.addIdea('2');
    a.s.end();
    expect(a.sheet.rootTopic.children.attached).toHaveLength(5);
    a.stack.undo();
    expect(a.sheet.rootTopic.children.attached).toHaveLength(3);
    expect(a.stack.canUndo()).toBe(false);

    const b = setup({ groupUndo: false });
    b.s.start();
    b.s.addIdea('1');
    b.s.addIdea('2');
    b.s.end();
    b.stack.undo();
    expect(b.sheet.rootTopic.children.attached).toHaveLength(4);
  });

  it('validates input and state', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expect(() => new BrainstormSession({ stack, sheetId: 's1', targetId: 'nope' })).toThrow(/not found/);
    expect(() => new BrainstormSession({ stack, sheetId: 's1', durationMs: 0 })).toThrow();
    const s = new BrainstormSession({ stack, sheetId: 's1' });
    s.start();
    expect(() => s.start()).toThrow();
    s.end();
  });
});
