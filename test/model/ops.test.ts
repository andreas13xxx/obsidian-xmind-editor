import { describe, expect, it } from 'vitest';
import {
  addBoundary,
  addChild,
  addFloatingTopic,
  addLabel,
  addParent,
  addRelationship,
  addSheet,
  addSibling,
  addSummary,
  createCommandStack,
  deleteTopics,
  duplicateSheet,
  findTopic,
  foldAll,
  hrefKind,
  locate,
  markerGroup,
  moveTopic,
  moveTopics,
  removeBoundary,
  removeLabel,
  removeRelationship,
  removeSheet,
  removeSummary,
  rename,
  renameSheet,
  reorderSheet,
  setFolded,
  setHref,
  setImage,
  setNote,
  setStructure,
  setStyleProps,
  setTask,
  toggleMarker,
  topicLink,
  unfoldAll,
  updateRelationship,
  vaultLink,
  walk,
} from '../../src/model';
import { expectUndoRedo, makeWorkbook, sheetOf, titles } from './helpers';

const S = 's1';

describe('add', () => {
  it('addChild appends, unfolds the parent and returns the id', () => {
    const wb = makeWorkbook();
    sheetOf(wb).rootTopic.children.attached[0]!.folded = true;
    const cmd = addChild(S, 'a', { title: 'N' });
    expectUndoRedo(wb, cmd);
    const a = findTopic(sheetOf(wb), 'a')!;
    expect(titles(a)).toEqual(['A1', 'A2', 'N']);
    expect(a.folded).toBe(false);
    expect(findTopic(sheetOf(wb), cmd.topicId)?.title).toBe('N');
  });
  it('addChild at an index', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, addChild(S, 'a', { title: 'N', index: 0 }));
    expect(titles(findTopic(sheetOf(wb), 'a')!)).toEqual(['N', 'A1', 'A2']);
  });
  it('addSibling before and after; root gets a child', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, addSibling(S, 'b', { position: 'before', title: 'X' }));
    expectUndoRedo(wb, addSibling(S, 'b', { title: 'Y' }));
    expect(titles(sheetOf(wb).rootTopic)).toEqual(['A', 'X', 'B', 'Y', 'C']);
    expectUndoRedo(wb, addSibling(S, 'r', { title: 'Z' }));
    expect(titles(sheetOf(wb).rootTopic).at(-1)).toBe('Z');
  });
  it('addParent inserts between topic and parent', () => {
    const wb = makeWorkbook();
    const cmd = addParent(S, 'a1', 'Mid');
    expectUndoRedo(wb, cmd);
    const a = findTopic(sheetOf(wb), 'a')!;
    expect(titles(a)).toEqual(['Mid', 'A2']);
    expect(titles(findTopic(sheetOf(wb), cmd.topicId)!)).toEqual(['A1']);
    expect(() => createCommandStack(wb).execute(addParent(S, 'r'))).toThrow(/root/);
  });
  it('addFloatingTopic stores a positioned topic on the root', () => {
    const wb = makeWorkbook();
    const cmd = addFloatingTopic(S, { x: 10, y: 20 }, 'F');
    expectUndoRedo(wb, cmd);
    expect(sheetOf(wb).rootTopic.children.detached[0]).toMatchObject({ title: 'F', position: { x: 10, y: 20 } });
  });
});

describe('deleteTopics', () => {
  it('deletes several topics, ignores nested ones, and drops their relationships', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(addRelationship(S, { end1Id: 'a1', end2Id: 'c' }));
    stack.execute(addRelationship(S, { end1Id: 'b', end2Id: 'c' }));
    expectUndoRedo(wb, deleteTopics(S, ['a', 'a1', 'c']), stack);
    expect(titles(sheetOf(wb).rootTopic)).toEqual(['B']);
    expect(sheetOf(wb).relationships).toHaveLength(0);
  });
  it('refuses to delete only the root', () => {
    const wb = makeWorkbook();
    expect(() => createCommandStack(wb).execute(deleteTopics(S, ['r']))).toThrow(/root/);
  });
  it('removes a summary together with its summary topic', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const sum = addSummary(S, 'r', { start: 0, end: 1 }, 'Sum');
    stack.execute(sum);
    expectUndoRedo(wb, deleteTopics(S, [sum.summaryTopicId]), stack);
    expect(sheetOf(wb).rootTopic.summaries).toHaveLength(0);
  });
  it('shrinks ranges when a covered child is deleted and drops emptied summaries', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(addSummary(S, 'r', { start: 0, end: 1 }));
    stack.execute(addBoundary(S, 'r', { range: { start: 1, end: 2 } }));
    expectUndoRedo(wb, deleteTopics(S, ['b']), stack);
    const r = sheetOf(wb).rootTopic;
    expect(r.summaries[0]!.range).toEqual({ start: 0, end: 0 });
    expect(r.boundaries[0]!.range).toEqual({ start: 1, end: 1 });
    expectUndoRedo(wb, deleteTopics(S, ['a']), stack);
    expect(r.summaries).toHaveLength(0);
    expect(r.children.summary).toHaveLength(0);
  });
});

describe('moveTopic', () => {
  it('reparents as child', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, moveTopic(S, 'c', { targetId: 'a', position: 'child' }));
    expect(titles(findTopic(sheetOf(wb), 'a')!)).toEqual(['A1', 'A2', 'C']);
  });
  it('reorders before / after a sibling in the same parent', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, moveTopic(S, 'c', { targetId: 'a', position: 'before' }));
    expect(titles(sheetOf(wb).rootTopic)).toEqual(['C', 'A', 'B']);
    expectUndoRedo(wb, moveTopic(S, 'c', { targetId: 'a', position: 'after' }));
    expect(titles(sheetOf(wb).rootTopic)).toEqual(['A', 'C', 'B']);
  });
  it('moves across parents next to a topic', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, moveTopic(S, 'a1', { targetId: 'b1', position: 'before' }));
    expect(titles(findTopic(sheetOf(wb), 'b')!)).toEqual(['A1', 'B1']);
  });
  it('rejects moves into the own subtree and of the root', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expect(() => stack.execute(moveTopic(S, 'a', { targetId: 'a1', position: 'child' }))).toThrow(/itself/);
    expect(() => stack.execute(moveTopic(S, 'r', { targetId: 'a', position: 'child' }))).toThrow(/root/);
    expect(stack.canUndo()).toBe(false);
  });
  it('turns into a floating topic and back', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, moveTopic(S, 'c', { floating: { x: 5, y: 6 } }), stack);
    const r = sheetOf(wb).rootTopic;
    expect(r.children.detached[0]).toMatchObject({ id: 'c', position: { x: 5, y: 6 } });
    expectUndoRedo(wb, moveTopic(S, 'c', { floating: { x: 7, y: 8 } }), stack);
    expect(r.children.detached).toHaveLength(1);
    expectUndoRedo(wb, moveTopic(S, 'c', { targetId: 'b', position: 'child' }), stack);
    expect(findTopic(sheetOf(wb), 'c')!.position).toBeUndefined();
    expect(r.children.detached).toHaveLength(0);
  });
  it('moves several topics keeping their document order', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, moveTopics(S, ['c', 'a1'], { targetId: 'b', position: 'child' }));
    expect(titles(findTopic(sheetOf(wb), 'b')!)).toEqual(['B1', 'A1', 'C']);
  });
});

describe('content ops', () => {
  it('rename plain and with spans', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, rename(S, 'a', [{ text: 'Hi ' }, { text: 'there', style: { 'fo:font-weight': 'bold' } }]));
    const a = findTopic(sheetOf(wb), 'a')!;
    expect(a.title).toBe('Hi there');
    expect(a.titleSpans).toHaveLength(2);
    expectUndoRedo(wb, rename(S, 'a', 'Plain'));
    expect(a.titleSpans).toBeUndefined();
  });
  it('folds, unfolds and folds all', () => {
    const wb = makeWorkbook();
    expectUndoRedo(wb, setFolded(S, ['a', 'b'], true));
    expectUndoRedo(wb, unfoldAll(S));
    expect(findTopic(sheetOf(wb), 'a')!.folded).toBe(false);
    expectUndoRedo(wb, foldAll(S));
    const s = sheetOf(wb);
    expect(findTopic(s, 'a')!.folded).toBe(true);
    expect(findTopic(s, 'c')!.folded).toBe(false);
    expect(s.rootTopic.folded).toBe(false);
  });
  it('markers are exclusive within priority and task, free elsewhere', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const ids = () => findTopic(sheetOf(wb), 'a')!.markers.map((m) => m.markerId);
    expectUndoRedo(wb, toggleMarker(S, ['a'], 'priority-1'), stack);
    expectUndoRedo(wb, toggleMarker(S, ['a'], 'priority-2'), stack);
    expect(ids()).toEqual(['priority-2']);
    expectUndoRedo(wb, toggleMarker(S, ['a'], 'task-half'), stack);
    expectUndoRedo(wb, toggleMarker(S, ['a'], 'task-done'), stack);
    expect(ids()).toEqual(['priority-2', 'task-done']);
    stack.execute(toggleMarker(S, ['a'], 'smiley-smile'));
    stack.execute(toggleMarker(S, ['a'], 'smiley-cry'));
    expect(ids()).toEqual(['priority-2', 'task-done', 'smiley-smile', 'smiley-cry']);
    expectUndoRedo(wb, toggleMarker(S, ['a'], 'smiley-smile'), stack);
    expect(markerGroup('priority-1')).toBe('priority');
  });
  it('toggling on several topics adds to all unless all have it', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(toggleMarker(S, ['a'], 'flag-red'));
    expectUndoRedo(wb, toggleMarker(S, ['a', 'b'], 'flag-red'), stack);
    expect(findTopic(sheetOf(wb), 'b')!.markers).toHaveLength(1);
    stack.execute(toggleMarker(S, ['a', 'b'], 'flag-red'));
    expect(findTopic(sheetOf(wb), 'a')!.markers).toHaveLength(0);
  });
  it('labels', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, addLabel(S, ['a', 'b'], ' todo '), stack);
    expect(findTopic(sheetOf(wb), 'b')!.labels).toEqual(['todo']);
    stack.execute(addLabel(S, ['a'], 'todo'));
    expect(findTopic(sheetOf(wb), 'a')!.labels).toEqual(['todo']);
    expectUndoRedo(wb, removeLabel(S, ['a'], 'todo'), stack);
  });
  it('note keeps unknown fields and clears when empty', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    findTopic(sheetOf(wb), 'a')!.notes = { plain: 'old', extra: { x: 1 } };
    expectUndoRedo(wb, setNote(S, 'a', { plain: 'new', html: '<p>new</p>' }), stack);
    expect(findTopic(sheetOf(wb), 'a')!.notes).toEqual({ plain: 'new', html: '<p>new</p>', extra: { x: 1 } });
    expectUndoRedo(wb, setNote(S, 'a', undefined), stack);
    expect(findTopic(sheetOf(wb), 'a')!.notes).toBeUndefined();
  });
  it('links: url, topic link, vault link', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, setHref(S, 'a', 'https://example.com'), stack);
    expectUndoRedo(wb, setHref(S, 'a', topicLink('c')), stack);
    expect(hrefKind(findTopic(sheetOf(wb), 'a')!.href)).toBe('topic');
    expect(hrefKind(vaultLink('My Vault', 'Notes/A b.md'))).toBe('vault');
    expect(vaultLink('V', 'a b.md')).toBe('obsidian://open?vault=V&file=a%20b.md');
    expectUndoRedo(wb, setHref(S, 'a', undefined), stack);
    expect(hrefKind(undefined)).toBe('none');
  });
  it('image, structure, style, task', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, setImage(S, 'a', { src: 'xap:resources/x.png', width: 10, extra: {} }), stack);
    expectUndoRedo(wb, setStructure(S, ['a', 'b'], 'org.xmind.ui.logic.right'), stack);
    expectUndoRedo(wb, setStructure(S, ['a'], undefined), stack);
    expect(findTopic(sheetOf(wb), 'a')!.structureClass).toBeUndefined();
    expectUndoRedo(wb, setStyleProps(S, ['a', 'b'], { 'svg:fill': '#f00', 'fo:font-size': '20pt' }), stack);
    expectUndoRedo(wb, setStyleProps(S, ['a'], { 'svg:fill': null }), stack);
    expect(findTopic(sheetOf(wb), 'a')!.style!.properties).toEqual({ 'fo:font-size': '20pt' });
    expectUndoRedo(wb, setTask(S, 'a', { progress: 0.5, due: '2026-12-31', extra: {} }), stack);
    expectUndoRedo(wb, setTask(S, 'a', undefined), stack);
  });
});

describe('relationships, boundaries, summaries', () => {
  it('relationship add / update / remove', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const add = addRelationship(S, { end1Id: 'a', end2Id: 'b', title: 'x' });
    expectUndoRedo(wb, add, stack);
    expectUndoRedo(wb, updateRelationship(S, add.relationshipId, { title: 'y', controlPoints: { '0': { x: 1, y: 2 } } }), stack);
    expect(sheetOf(wb).relationships[0]).toMatchObject({ title: 'y', end1Id: 'a' });
    expectUndoRedo(wb, updateRelationship(S, add.relationshipId, { title: undefined }), stack);
    expect(sheetOf(wb).relationships[0]!.title).toBeUndefined();
    expectUndoRedo(wb, removeRelationship(S, add.relationshipId), stack);
    expect(sheetOf(wb).relationships).toHaveLength(0);
  });
  it('relationship validation', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expect(() => stack.execute(addRelationship(S, { end1Id: 'a', end2Id: 'a' }))).toThrow();
    expect(() => stack.execute(addRelationship(S, { end1Id: 'a', end2Id: 'zz' }))).toThrow(/not found/);
    expect(sheetOf(wb).relationships).toHaveLength(0);
  });
  it('boundary add / remove', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const add = addBoundary(S, 'r', { range: { start: 0, end: 1 }, title: 'B' });
    expectUndoRedo(wb, add, stack);
    expectUndoRedo(wb, addBoundary(S, 'a'), stack);
    expect(() => stack.execute(addBoundary(S, 'a', { range: { start: 0, end: 5 } }))).toThrow(/range/i);
    expectUndoRedo(wb, removeBoundary(S, 'r', add.boundaryId), stack);
  });
  it('summary add / remove creates and removes the summary topic', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const add = addSummary(S, 'r', { start: 0, end: 2 }, 'All');
    expectUndoRedo(wb, add, stack);
    const r = sheetOf(wb).rootTopic;
    expect(r.children.summary[0]).toMatchObject({ id: add.summaryTopicId, title: 'All' });
    expect(r.summaries[0]).toMatchObject({ topicId: add.summaryTopicId, range: { start: 0, end: 2 } });
    // inserting inside the range widens it
    expectUndoRedo(wb, addChild(S, 'r', { title: 'M', index: 1 }), stack);
    expect(r.summaries[0]!.range).toEqual({ start: 0, end: 3 });
    expectUndoRedo(wb, removeSummary(S, 'r', add.summaryId), stack);
    expect(r.children.summary).toHaveLength(0);
  });
});

describe('sheets', () => {
  it('add, rename, reorder, remove', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const add = addSheet({ title: 'Two' });
    expectUndoRedo(wb, add, stack);
    expect(wb.sheets.map((s) => s.title)).toEqual(['Sheet 1', 'Two']);
    expectUndoRedo(wb, renameSheet(add.sheetId, 'Zwei'), stack);
    expectUndoRedo(wb, reorderSheet(add.sheetId, 0), stack);
    expect(wb.sheets.map((s) => s.title)).toEqual(['Zwei', 'Sheet 1']);
    wb.activeSheetId = add.sheetId;
    expectUndoRedo(wb, removeSheet(add.sheetId), stack);
    expect(wb.activeSheetId).toBe(S);
    expect(() => stack.execute(removeSheet(S))).toThrow(/last sheet/);
  });
  it('duplicate gives fresh ids and remapped references', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(addRelationship(S, { end1Id: 'a', end2Id: 'b' }));
    stack.execute(addSummary(S, 'r', { start: 0, end: 1 }));
    stack.execute(setHref(S, 'c', topicLink('a')));
    const dup = duplicateSheet(wb, S);
    expectUndoRedo(wb, dup, stack);
    const [orig, copy] = wb.sheets;
    expect(copy!.id).toBe(dup.sheetId);
    expect(copy!.title).toBe('Sheet 1 (copy)');
    const ids = (s: typeof orig) => {
      const out: string[] = [];
      walk(s!.rootTopic, (t) => void out.push(t.id));
      return out;
    };
    expect(ids(copy).filter((i) => ids(orig).includes(i))).toEqual([]);
    const rel = copy!.relationships[0]!;
    expect(rel.end1Id).toBe(copy!.rootTopic.children.attached[0]!.id);
    expect(copy!.rootTopic.summaries[0]!.topicId).toBe(copy!.rootTopic.children.summary[0]!.id);
    expect(copy!.rootTopic.children.attached[2]!.href).toBe(`xmind:#${copy!.rootTopic.children.attached[0]!.id}`);
    expect(locate(copy!, rel.end2Id)).toBeDefined();
  });
});
