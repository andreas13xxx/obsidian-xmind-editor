import { describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_MIME, CMD, EditorController, Keymap, Selection } from '../../src/interaction';
import type { ControllerCallbacks } from '../../src/interaction';
import { createCommandStack, findTopic, walk } from '../../src/model';
import type { Workbook } from '../../src/model';
import { makeWorkbook, sheetOf, titles } from '../model/helpers';

const key = (k: string, mods: Record<string, boolean | string> = {}) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });

function setup(wb: Workbook = makeWorkbook(), extra: Partial<ControllerCallbacks> = {}) {
  const stack = createCommandStack(wb);
  const cb = {
    getLayout: vi.fn(() => ({ topics: new Map(), connectors: [], boundaries: [], summaries: [], bounds: { x: 0, y: 0, width: 0, height: 0 } })),
    requestRender: vi.fn(),
    startInlineEdit: vi.fn(),
    openNoteEditor: vi.fn(),
    openLinkPicker: vi.fn(),
    notify: vi.fn(),
    ...extra,
  };
  const neighbor = vi.fn((_l: unknown, id: string, dir: string) => (id === 'a' && dir === 'down' ? 'b' : undefined));
  const ctl = new EditorController({
    stack,
    getSheetId: () => 's1',
    callbacks: cb as unknown as ControllerCallbacks,
    neighbor: neighbor as never,
    keymap: new Keymap({ isMac: false }),
    selection: new Selection(),
  });
  const sheet = sheetOf(wb);
  return { wb, stack, cb, ctl, neighbor, sheet };
}

describe('EditorController keyboard', () => {
  it('Tab adds a child, selects it and starts editing', () => {
    const { ctl, cb, sheet } = setup();
    ctl.selection.select('a');
    expect(ctl.handleKeyDown(key('Tab'))).toBe(true);
    const a = findTopic(sheet, 'a')!;
    expect(a.children.attached).toHaveLength(3);
    const id = a.children.attached[2]!.id;
    expect(ctl.selection.ids).toEqual([id]);
    expect(cb.startInlineEdit).toHaveBeenCalledWith(id, { selectAll: true, isNew: true });
    expect(cb.requestRender).toHaveBeenCalled();
  });

  it('Enter / Shift+Enter add siblings; on root they add a child', () => {
    const { ctl, sheet } = setup();
    ctl.selection.select('b');
    ctl.handleKeyDown(key('Enter'));
    ctl.selection.select('b');
    ctl.handleKeyDown(key('Enter', { shiftKey: true }));
    expect(titles(sheet.rootTopic).map((t) => t || '·')).toEqual(['A', '·', 'B', '·', 'C']);
    ctl.selection.select('r');
    ctl.handleKeyDown(key('Enter'));
    expect(sheet.rootTopic.children.attached).toHaveLength(6);
  });

  it('cancelling the edit of a new topic removes it; committing renames it', () => {
    const { ctl, stack, sheet } = setup();
    ctl.selection.select('a');
    ctl.handleKeyDown(key('Tab'));
    const id = ctl.selection.primary!;
    ctl.finishEdit(id, null, { isNew: true });
    expect(findTopic(sheet, id)).toBeUndefined();
    expect(stack.canUndo()).toBe(false);
    ctl.selection.select('a');
    ctl.handleKeyDown(key('Tab'));
    const id2 = ctl.selection.primary!;
    ctl.finishEdit(id2, 'Hello', { isNew: true });
    expect(findTopic(sheet, id2)!.title).toBe('Hello');
  });

  it('Delete removes all selected topics and selects the parent', () => {
    const { ctl, sheet } = setup();
    ctl.selection.set(['a1', 'c']);
    ctl.handleKeyDown(key('Delete'));
    expect(findTopic(sheet, 'a1')).toBeUndefined();
    expect(findTopic(sheet, 'c')).toBeUndefined();
    expect(ctl.selection.ids).toEqual(['a']);
  });

  it('deleting the root only notifies', () => {
    const { ctl, cb, sheet } = setup();
    ctl.selection.select('r');
    ctl.handleKeyDown(key('Backspace'));
    expect(cb.notify).toHaveBeenCalled();
    expect(sheet.rootTopic.children.attached).toHaveLength(3);
  });

  it('Space and F2 edit, Mod+Enter opens the note, Mod+K the link picker', () => {
    const { ctl, cb } = setup();
    ctl.selection.select('a');
    ctl.handleKeyDown(key(' '));
    expect(cb.startInlineEdit).toHaveBeenCalledWith('a', { selectAll: true });
    ctl.handleKeyDown(key('Enter', { ctrlKey: true }));
    expect(cb.openNoteEditor).toHaveBeenCalledWith('a');
    ctl.handleKeyDown(key('k', { ctrlKey: true }));
    expect(cb.openLinkPicker).toHaveBeenCalledWith('a');
  });

  it('typing a printable character starts editing with that character', () => {
    const { ctl, cb } = setup();
    ctl.selection.select('a');
    expect(ctl.handleKeyDown(key('x'))).toBe(true);
    expect(cb.startInlineEdit).toHaveBeenCalledWith('a', { initialText: 'x' });
    expect(ctl.handleKeyDown(key('q', { ctrlKey: true }))).toBe(false);
  });

  it('does not type-to-edit without selection, while editing or composing', () => {
    const { ctl, cb } = setup(undefined, { isEditing: () => true });
    ctl.selection.select('a');
    expect(ctl.handleKeyDown(key('x'))).toBe(false);
    expect(ctl.handleKeyDown(key('Tab'))).toBe(false);
    expect(cb.startInlineEdit).not.toHaveBeenCalled();
    const s2 = setup();
    expect(s2.ctl.handleKeyDown(key('x'))).toBe(false);
    s2.ctl.selection.select('a');
    expect(s2.ctl.handleKeyDown({ ...key('x'), isComposing: true })).toBe(false);
  });

  it('Mod+/ folds and unfolds the selection', () => {
    const { ctl, sheet } = setup();
    ctl.selection.set(['a', 'b']);
    ctl.handleKeyDown(key('/', { ctrlKey: true, code: 'Slash' }));
    expect(findTopic(sheet, 'a')!.folded && findTopic(sheet, 'b')!.folded).toBe(true);
    ctl.handleKeyDown(key('/', { ctrlKey: true, code: 'Slash' }));
    expect(findTopic(sheet, 'a')!.folded || findTopic(sheet, 'b')!.folded).toBe(false);
  });

  it('arrows navigate through the provided neighbor function', () => {
    const { ctl, neighbor } = setup();
    ctl.handleKeyDown(key('ArrowDown'));
    expect(ctl.selection.ids).toEqual(['r']);
    ctl.selection.select('a');
    ctl.handleKeyDown(key('ArrowDown'));
    expect(neighbor).toHaveBeenCalledWith(expect.anything(), 'a', 'down');
    expect(ctl.selection.ids).toEqual(['b']);
    ctl.handleKeyDown(key('ArrowUp'));
    expect(ctl.selection.ids).toEqual(['b']);
  });

  it('undo / redo keys', () => {
    const { ctl, sheet } = setup();
    ctl.selection.select('c');
    ctl.handleKeyDown(key('Delete'));
    ctl.handleKeyDown(key('z', { ctrlKey: true }));
    expect(findTopic(sheet, 'c')).toBeDefined();
    ctl.handleKeyDown(key('z', { ctrlKey: true, shiftKey: true }));
    expect(findTopic(sheet, 'c')).toBeUndefined();
  });

  it('add parent, move up/down, select all, select siblings', () => {
    const { ctl, sheet, cb } = setup();
    ctl.selection.select('a1');
    ctl.handleKeyDown(key('Enter', { ctrlKey: true, shiftKey: true }));
    expect(titles(findTopic(sheet, 'a')!)).toHaveLength(2);
    expect(findTopic(sheet, 'a')!.children.attached[0]!.children.attached[0]!.id).toBe('a1');
    ctl.selection.select('b');
    ctl.handleKeyDown(key('ArrowUp', { altKey: true }));
    expect(titles(sheet.rootTopic)).toEqual(['B', 'A', 'C']);
    ctl.handleKeyDown(key('ArrowDown', { altKey: true }));
    expect(titles(sheet.rootTopic)).toEqual(['A', 'B', 'C']);
    ctl.selection.select('b');
    ctl.handleKeyDown(key('a', { ctrlKey: true, shiftKey: true }));
    expect(ctl.selection.ids).toEqual(['a', 'b', 'c']);
    ctl.selection.select('r');
    ctl.handleKeyDown(key('Enter', { ctrlKey: true, shiftKey: true }));
    expect(cb.notify).toHaveBeenCalled();
    (cb.getLayout as ReturnType<typeof vi.fn>).mockReturnValue({ topics: new Map([['a', {}], ['c', {}]]), connectors: [], boundaries: [], summaries: [], bounds: { x: 0, y: 0, width: 0, height: 0 } } as never);
    ctl.handleKeyDown(key('a', { ctrlKey: true }));
    expect(ctl.selection.ids).toEqual(['a', 'c']);
  });

  it('summary and boundary cover the selected siblings; others notify', () => {
    const { ctl, sheet, cb } = setup();
    ctl.selection.set(['a', 'b']);
    ctl.handleKeyDown(key('b', { ctrlKey: true, shiftKey: true }));
    expect(sheet.rootTopic.boundaries[0]!.range).toEqual({ start: 0, end: 1 });
    ctl.selection.set(['a', 'b']);
    ctl.handleKeyDown(key(']', { ctrlKey: true, code: 'BracketRight' }));
    expect(sheet.rootTopic.summaries[0]!.range).toEqual({ start: 0, end: 1 });
    expect(cb.startInlineEdit).toHaveBeenCalledWith(sheet.rootTopic.summaries[0]!.topicId, { selectAll: true, isNew: true });
    ctl.selection.set(['a', 'a1']);
    ctl.handleKeyDown(key('b', { ctrlKey: true, shiftKey: true }));
    expect(cb.notify).toHaveBeenCalledTimes(1);
  });

  it('task done toggles the marker', () => {
    const { ctl, sheet } = setup();
    ctl.selection.select('a');
    ctl.run(CMD.toggleTaskDone);
    expect(findTopic(sheet, 'a')!.markers[0]!.markerId).toBe('task-done');
  });

  it('reports failing commands visibly', () => {
    const { ctl, cb } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ctl.selection.select('gone');
    ctl.run(CMD.addChild);
    expect(cb.notify).toHaveBeenCalledWith(expect.stringContaining('not found'));
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('EditorController clipboard', () => {
  it('copy-key is left to the browser unless writeClipboard is given', () => {
    const { ctl } = setup();
    ctl.selection.select('a');
    expect(ctl.handleKeyDown(key('c', { ctrlKey: true }))).toBe(false);
    expect(ctl.handleKeyDown(key('v', { ctrlKey: true }))).toBe(false);
  });

  it('copies as JSON + outline and pastes as new topics with fresh ids', () => {
    const write = vi.fn();
    const { ctl, sheet } = setup(undefined, { writeClipboard: write });
    ctl.selection.select('a');
    expect(ctl.handleKeyDown(key('c', { ctrlKey: true }))).toBe(true);
    const payload = write.mock.calls[0]![0] as { json: string; text: string };
    expect(payload.text).toBe('A\n\tA1\n\tA2');
    expect(CLIPBOARD_MIME).toContain('map-weaver');
    ctl.selection.select('c');
    ctl.handlePaste({ json: payload.json, text: payload.text });
    const c = findTopic(sheet, 'c')!;
    expect(titles(c)).toEqual(['A']);
    const copy = c.children.attached[0]!;
    expect(titles(copy)).toEqual(['A1', 'A2']);
    const ids = new Set<string>();
    walk(sheet.rootTopic, (t) => {
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
    });
    expect(ctl.selection.ids).toEqual([copy.id]);
  });

  it('cut removes the topics', () => {
    const write = vi.fn();
    const { ctl, sheet } = setup(undefined, { writeClipboard: write });
    ctl.selection.select('b');
    ctl.handleKeyDown(key('x', { ctrlKey: true }));
    expect(write).toHaveBeenCalled();
    expect(findTopic(sheet, 'b')).toBeUndefined();
  });

  it('pastes a markdown list as a subtree, one undo step', () => {
    const { ctl, sheet, stack } = setup();
    ctl.selection.select('c');
    ctl.handlePaste({ text: '- X\n  - X1\n  - X2\n- Y' });
    const c = findTopic(sheet, 'c')!;
    expect(titles(c)).toEqual(['X', 'Y']);
    expect(titles(c.children.attached[0]!)).toEqual(['X1', 'X2']);
    stack.undo();
    expect(titles(c)).toEqual([]);
  });

  it('paste via key uses readClipboard (async) and ignores empty text', async () => {
    const read = vi.fn(async () => ({ text: 'one\ntwo' }));
    const { ctl, sheet } = setup(undefined, { readClipboard: read });
    ctl.selection.select('c');
    expect(ctl.handleKeyDown(key('v', { ctrlKey: true }))).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(titles(findTopic(sheet, 'c')!)).toEqual(['one', 'two']);
    expect(ctl.handlePaste({ text: '  ' })).toBe(false);
  });

  it('a damaged internal payload is reported, not pasted', () => {
    const { ctl, cb } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ctl.handlePaste({ json: '{oops' });
    expect(cb.notify).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('EditorController pointer intents', () => {
  it('click, ctrl+click, shift+click, empty canvas', () => {
    const { ctl } = setup();
    ctl.pointerSelect('a');
    ctl.pointerSelect('c', { additive: true });
    expect(ctl.selection.ids).toEqual(['a', 'c']);
    ctl.pointerSelect('a', { additive: true });
    expect(ctl.selection.ids).toEqual(['c']);
    ctl.pointerSelect('a');
    ctl.pointerSelect('c', { range: true });
    expect(ctl.selection.ids).toEqual(['a', 'b', 'c']);
    ctl.pointerSelectNone();
    expect(ctl.selection.size).toBe(0);
  });

  it('double click edits, fold marker toggles', () => {
    const { ctl, cb, sheet } = setup();
    ctl.pointerEdit('a');
    expect(cb.startInlineEdit).toHaveBeenCalledWith('a', { selectAll: true });
    ctl.pointerToggleFold('a');
    expect(findTopic(sheet, 'a')!.folded).toBe(true);
  });

  it('drops move topics as child / before / after, with undo', () => {
    const { ctl, sheet, stack } = setup();
    ctl.dropTopics(['c'], { targetId: 'a', position: 'child' });
    expect(titles(findTopic(sheet, 'a')!)).toEqual(['A1', 'A2', 'C']);
    ctl.dropTopics(['b'], { targetId: 'a', position: 'before' });
    expect(titles(sheet.rootTopic)).toEqual(['B', 'A']);
    ctl.dropTopics(['a1'], { targetId: 'b', position: 'after' });
    expect(titles(sheet.rootTopic)).toEqual(['B', 'A1', 'A']);
    stack.undo();
    expect(titles(sheet.rootTopic)).toEqual(['B', 'A']);
  });

  it('refuses to drop the root and reports invalid drops', () => {
    const { ctl, cb } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ctl.dropTopics(['r'], { targetId: 'a', position: 'child' });
    ctl.dropTopics(['a'], { targetId: 'a1', position: 'child' });
    expect(cb.notify).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });

  it('creates and moves floating topics', () => {
    const { ctl, sheet, cb } = setup();
    ctl.createFloating({ x: 1, y: 2 });
    const f = sheet.rootTopic.children.detached[0]!;
    expect(cb.startInlineEdit).toHaveBeenCalledWith(f.id, { selectAll: true, isNew: true });
    ctl.moveFloating(f.id, { x: 9, y: 9 });
    expect(f.position).toEqual({ x: 9, y: 9 });
    ctl.moveFloating('c', { x: 3, y: 3 });
    expect(sheet.rootTopic.children.detached.map((t) => t.id)).toEqual([f.id, 'c']);
  });

  it('task progress', () => {
    const { ctl, sheet } = setup();
    ctl.setTaskProgress('a', 1);
    expect(findTopic(sheet, 'a')!.task).toEqual({ progress: 1, extra: {} });
  });
});
