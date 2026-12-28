import { expect } from 'vitest';
import { createCommandStack, createTopic } from '../../src/model';
import type { Command, EditCommandStack, Sheet, Topic, Workbook } from '../../src/model';

export function topic(id: string, title: string, children: Topic[] = []): Topic {
  const t = createTopic(title, { id });
  t.children.attached = children;
  return t;
}

/** root(r) -> A(a) -> [A1, A2], B(b) -> [B1], C(c) */
export function makeWorkbook(): Workbook {
  const root = topic('r', 'Root', [
    topic('a', 'A', [topic('a1', 'A1'), topic('a2', 'A2')]),
    topic('b', 'B', [topic('b1', 'B1')]),
    topic('c', 'C'),
  ]);
  root.extra = { keep: 1 };
  const sheet: Sheet = { id: 's1', title: 'Sheet 1', rootTopic: root, relationships: [], zones: [], extra: {} };
  return { sheets: [sheet], activeSheetId: 's1', metadata: {}, attachments: new Map(), sourceFormat: 'xmind-json' };
}

export function sheetOf(wb: Workbook): Sheet {
  return wb.sheets[0]!;
}

/** Runs `cmd` through a stack and asserts that undo restores the exact state and redo reproduces the result. */
export function expectUndoRedo(wb: Workbook, cmd: Command, stack: EditCommandStack = createCommandStack(wb)): { before: Workbook; after: Workbook; stack: EditCommandStack } {
  const before = structuredClone(wb);
  stack.execute(cmd);
  const after = structuredClone(wb);
  expect(after).not.toStrictEqual(before);
  expect(stack.undo()).toBe(true);
  expect(wb).toStrictEqual(before);
  expect(stack.redo()).toBe(true);
  expect(wb).toStrictEqual(after);
  expect(stack.undo()).toBe(true);
  expect(wb).toStrictEqual(before);
  stack.redo();
  return { before, after, stack };
}

export function titles(t: Topic): string[] {
  return t.children.attached.map((c) => c.title);
}
