import { describe, expect, it, vi } from 'vitest';
import {
  addChild,
  compositeCommand,
  createCommandStack,
  findTopic,
  indexInParent,
  parentOf,
  pathOf,
  rename,
  walk,
} from '../../src/model';
import { makeWorkbook, sheetOf } from './helpers';

describe('tree helpers', () => {
  const sheet = sheetOf(makeWorkbook());
  it('finds topics, parents, paths and indexes', () => {
    expect(findTopic(sheet, 'a2')?.title).toBe('A2');
    expect(findTopic(sheet, 'nope')).toBeUndefined();
    expect(parentOf(sheet, 'a2')?.id).toBe('a');
    expect(parentOf(sheet, 'r')).toBeUndefined();
    expect(indexInParent(sheet, 'b')).toBe(1);
    expect(pathOf(sheet, 'b1').map((t) => t.id)).toEqual(['r', 'b', 'b1']);
    expect(pathOf(sheet, 'zz')).toEqual([]);
  });
  it('walks parents before children and can skip subtrees', () => {
    const seen: string[] = [];
    walk(sheet.rootTopic, (t) => {
      seen.push(t.id);
      if (t.id === 'a') return false;
    });
    expect(seen).toEqual(['r', 'a', 'b', 'b1', 'c']);
  });
});

describe('command stack', () => {
  it('undoes, redoes and reports changed sheets', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const onChange = vi.fn();
    stack.onChange(onChange);
    stack.execute(rename('s1', 'a', 'X'));
    expect(onChange).toHaveBeenLastCalledWith(['s1']);
    expect(stack.canUndo()).toBe(true);
    expect(stack.canRedo()).toBe(false);
    stack.undo();
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('A');
    expect(stack.canRedo()).toBe(true);
    stack.redo();
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('X');
    expect(stack.undo() && stack.undo()).toBe(false);
  });

  it('clears redo on a new command and unsubscribes', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const l = vi.fn();
    const off = stack.onChange(l);
    stack.execute(rename('s1', 'a', 'X'));
    stack.undo();
    stack.execute(rename('s1', 'a', 'Y'));
    expect(stack.canRedo()).toBe(false);
    off();
    stack.execute(rename('s1', 'a', 'Z'));
    expect(l).toHaveBeenCalledTimes(3);
  });

  it('merges consecutive typing of the same topic into one undo step', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    for (const s of ['X', 'Xy', 'Xyz']) stack.execute(rename('s1', 'a', s, { merge: true }));
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('Xyz');
    stack.undo();
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('A');
    expect(stack.canUndo()).toBe(false);
    stack.redo();
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('Xyz');
  });

  it('does not merge other topics or unmerged renames', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(rename('s1', 'a', 'X', { merge: true }));
    stack.execute(rename('s1', 'b', 'Y', { merge: true }));
    stack.execute(rename('s1', 'b', 'Z'));
    stack.undo();
    stack.undo();
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('X');
    expect(findTopic(sheetOf(wb), 'b')?.title).toBe('B');
  });

  it('limits the undo depth', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb, { maxDepth: 3 });
    for (let i = 0; i < 6; i++) stack.execute(rename('s1', 'a', `T${i}`));
    let n = 0;
    while (stack.undo()) n++;
    expect(n).toBe(3);
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('T2');
    stack.setMaxDepth(1);
    expect(stack.canRedo()).toBe(true);
    expect(() => stack.setMaxDepth(0)).toThrow();
  });

  it('groups commands into one undo step', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.beginGroup('Brainstorm');
    stack.execute(addChild('s1', 'r', { title: 'i1' }));
    stack.execute(addChild('s1', 'r', { title: 'i2' }));
    expect(stack.undo()).toBe(false);
    stack.endGroup();
    expect(sheetOf(wb).rootTopic.children.attached).toHaveLength(5);
    stack.undo();
    expect(sheetOf(wb).rootTopic.children.attached).toHaveLength(3);
    expect(stack.canUndo()).toBe(false);
    stack.redo();
    expect(sheetOf(wb).rootTopic.children.attached).toHaveLength(5);
    expect(() => stack.endGroup()).toThrow();
  });

  it('rolls a composite back when one part fails', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const c = compositeCommand('x', [rename('s1', 'a', 'X'), rename('s1', 'missing', 'Y')]);
    expect(() => stack.execute(c)).toThrow(/not found/);
    expect(findTopic(sheetOf(wb), 'a')?.title).toBe('A');
    expect(stack.canUndo()).toBe(false);
  });
});
