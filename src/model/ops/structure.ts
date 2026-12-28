import type { Command } from '../commands';
import { collectIds, getTopic, locate, pruneNested, walk } from '../tree';
import { createTopic } from '../types';
import type { Point, Topic } from '../types';
import { compositeCommand } from '../stack';
import type { SheetCommand } from '../stack';
import { insertChild, listOf, removeChild, sheetEdit, withId } from './util';
import type { Scope, WithId } from './util';

export interface AddTopicOptions {
  title?: string;
  /** Position among the attached children (default: end). */
  index?: number;
  /** Use this prepared topic instead of a new empty one (paste, import). */
  topic?: Topic;
}

/** Adds an attached child; an unfolded parent is needed to see it, so a folded parent is unfolded. */
export function addChild(sheetId: string, parentId: string, opts: AddTopicOptions = {}): WithId<'topicId'> {
  const template = opts.topic ?? createTopic(opts.title ?? '');
  const cmd = sheetEdit('Add topic', sheetId, [{ id: parentId, level: 'list' }], (sheet) => {
    const p = getTopic(sheet, parentId);
    p.folded = false;
    insertChild(p, 'attached', opts.index ?? p.children.attached.length, structuredClone(template));
  });
  return withId(cmd, 'topicId', template.id);
}

export interface AddSiblingOptions {
  position?: 'before' | 'after';
  title?: string;
  topic?: Topic;
}

/** Adds a sibling next to `topicId`. For the root topic the new topic becomes a child instead. */
export function addSibling(sheetId: string, topicId: string, opts: AddSiblingOptions = {}): WithId<'topicId'> {
  const template = opts.topic ?? createTopic(opts.title ?? '');
  const cmd = sheetEdit(
    'Add sibling',
    sheetId,
    (sheet) => {
      const loc = locate(sheet, topicId);
      return [{ id: loc ? loc.parent.id : topicId, level: 'list' }];
    },
    (sheet) => {
      const loc = locate(sheet, topicId);
      const t = structuredClone(template);
      if (!loc) {
        const root = getTopic(sheet, topicId);
        root.folded = false;
        insertChild(root, 'attached', root.children.attached.length, t);
        return;
      }
      if (loc.kind === 'detached') {
        const at = getTopic(sheet, topicId).position ?? { x: 0, y: 0 };
        t.position = { x: at.x + 20, y: at.y + 40 };
      }
      insertChild(loc.parent, loc.kind, loc.index + (opts.position === 'before' ? 0 : 1), t);
    },
  );
  return withId(cmd, 'topicId', template.id);
}

/** Inserts a new topic between `topicId` and its parent; `topicId` becomes the only child of the new topic. */
export function addParent(sheetId: string, topicId: string, title = ''): WithId<'topicId'> {
  const template = createTopic(title);
  const cmd = sheetEdit(
    'Add parent topic',
    sheetId,
    (sheet) => {
      const loc = locate(sheet, topicId);
      if (!loc) throw new Error('The root topic has no parent to insert before');
      return [
        { id: loc.parent.id, level: 'list' },
        { id: topicId, level: 'own' },
      ];
    },
    (sheet) => {
      const loc = locate(sheet, topicId);
      if (!loc) throw new Error('The root topic has no parent to insert before');
      const list = listOf(loc.parent, loc.kind);
      const moved = list[loc.index]!;
      const n = structuredClone(template);
      n.children.attached.push(moved);
      if (loc.kind === 'detached') {
        if (moved.position) n.position = moved.position;
        delete moved.position;
      }
      // Replace in place: the slot (and with it boundary/summary ranges) stays the same.
      list[loc.index] = n;
    },
  );
  return withId(cmd, 'topicId', template.id);
}

/** Deletes topics (and their subtrees). Nested selections are reduced to their top-most topics; the root is never deleted. */
export function deleteTopics(sheetId: string, topicIds: readonly string[]): Command {
  const targets = (sheet: Parameters<typeof pruneNested>[0]): string[] => {
    const ids = pruneNested(sheet, topicIds).filter((id) => id !== sheet.rootTopic.id);
    if (ids.length === 0) throw new Error('The root topic cannot be deleted');
    return ids;
  };
  return sheetEdit(
    topicIds.length > 1 ? 'Delete topics' : 'Delete topic',
    sheetId,
    (sheet) => {
      const scopes: Scope[] = [];
      for (const id of targets(sheet)) {
        const loc = locate(sheet, id);
        if (loc) scopes.push({ id: loc.parent.id, level: 'list' });
      }
      return scopes;
    },
    (sheet) => {
      const gone = new Set<string>();
      const ids = targets(sheet);
      for (const id of ids) collectIds(getTopic(sheet, id)).forEach((x) => gone.add(x));
      for (const id of ids) {
        const loc = locate(sheet, id);
        if (loc) removeChild(loc.parent, loc.kind, loc.index);
      }
      sheet.relationships = sheet.relationships.filter((r) => !gone.has(r.end1Id) && !gone.has(r.end2Id));
    },
    { rels: true },
  );
}

export type DropTarget =
  | { targetId: string; position: 'child' | 'before' | 'after'; /** only for "child": index among the children */ index?: number }
  | { floating: Point };

/** Re-parents or reorders a topic, or turns it into a floating topic (`{floating: point}`). */
export function moveTopic(sheetId: string, topicId: string, drop: DropTarget): Command {
  const plan = (sheet: Parameters<typeof locate>[0]) => {
    const root = sheet.rootTopic;
    if (topicId === root.id) throw new Error('The root topic cannot be moved');
    const from = locate(sheet, topicId);
    if (!from) throw new Error(`Topic ${topicId} not found`);
    if (from.kind !== 'attached' && from.kind !== 'detached') throw new Error('Only attached and floating topics can be moved');
    const moved = getTopic(sheet, topicId);
    if ('floating' in drop) return { from, moved, parent: root, kind: 'detached' as const };
    if (collectIds(moved).has(drop.targetId)) throw new Error('A topic cannot be moved into itself');
    const target = getTopic(sheet, drop.targetId);
    if (drop.position === 'child' || target.id === root.id) return { from, moved, parent: target, kind: 'attached' as const };
    const tl = locate(sheet, target.id);
    if (!tl) throw new Error(`Topic ${drop.targetId} not found`);
    if (tl.kind !== 'attached' && tl.kind !== 'detached') throw new Error('Cannot drop next to a summary or callout topic');
    return { from, moved, parent: tl.parent, kind: tl.kind };
  };
  return sheetEdit(
    'Move topic',
    sheetId,
    (sheet) => {
      const p = plan(sheet);
      return [
        { id: p.from.parent.id, level: 'list' },
        { id: p.parent.id, level: 'list' },
        { id: topicId, level: 'own' },
      ];
    },
    (sheet) => {
      const p = plan(sheet);
      if ('floating' in drop) {
        if (p.from.kind === 'detached') {
          p.moved.position = { ...drop.floating };
          return;
        }
        removeChild(p.from.parent, p.from.kind, p.from.index);
        p.moved.position = { ...drop.floating };
        insertChild(p.parent, 'detached', p.parent.children.detached.length, p.moved);
        return;
      }
      removeChild(p.from.parent, p.from.kind, p.from.index);
      let index: number;
      if (drop.position === 'child' || drop.targetId === sheet.rootTopic.id) {
        const target = getTopic(sheet, drop.targetId);
        target.folded = false;
        index = drop.position === 'child' ? (drop.index ?? target.children.attached.length) : target.children.attached.length;
      } else {
        const tl = locate(sheet, drop.targetId);
        if (!tl) throw new Error(`Topic ${drop.targetId} not found`);
        index = tl.index + (drop.position === 'after' ? 1 : 0);
      }
      if (p.kind === 'attached') delete p.moved.position;
      else if (!p.moved.position) {
        const at = getTopic(sheet, drop.targetId).position ?? { x: 0, y: 0 };
        p.moved.position = { x: at.x + 20, y: at.y + 40 };
      }
      insertChild(p.parent, p.kind, index, p.moved);
    },
  );
}

/** Moves several topics to the same drop target, keeping their relative order (document order). */
export function moveTopics(sheetId: string, topicIds: readonly string[], drop: DropTarget): SheetCommand {
  if (topicIds.length === 1) return moveTopic(sheetId, topicIds[0]!, drop);
  // Resolved lazily so ids are ordered by the document at execution time.
  let comp: Command | undefined;
  const build = (sheet: Parameters<typeof pruneNested>[0]): Command[] => {
    const ordered: string[] = [];
    walk(sheet.rootTopic, (t) => {
      if (topicIds.includes(t.id)) ordered.push(t.id);
    });
    const top = pruneNested(sheet, ordered);
    return top.map((id, i) => {
      if ('floating' in drop) return moveTopic(sheetId, id, { floating: { x: drop.floating.x + i * 20, y: drop.floating.y + i * 40 } });
      if (drop.position === 'child') return moveTopic(sheetId, id, { ...drop, index: drop.index === undefined ? undefined : drop.index + i });
      // keep order: "after" chains behind the previous one
      return i === 0 ? moveTopic(sheetId, id, drop) : moveTopic(sheetId, id, { targetId: top[i - 1]!, position: 'after' });
    });
  };
  return {
    label: 'Move topics',
    sheetIds: [sheetId],
    do(wb) {
      const sheet = wb.sheets.find((s) => s.id === sheetId);
      if (!sheet) throw new Error(`Sheet ${sheetId} not found`);
      comp = compositeCommand('Move topics', build(sheet));
      comp.do(wb);
    },
    undo(wb) {
      if (!comp) throw new Error('Cannot undo before do');
      comp.undo(wb);
    },
  };
}

/** Adds a floating topic at an absolute position (stored on the root topic). */
export function addFloatingTopic(sheetId: string, position: Point, title = ''): WithId<'topicId'> {
  const template = createTopic(title, { position: { ...position } });
  const cmd = sheetEdit('Add floating topic', sheetId, (sheet) => [{ id: sheet.rootTopic.id, level: 'list' }], (sheet) => {
    const root = sheet.rootTopic;
    insertChild(root, 'detached', root.children.detached.length, structuredClone(template));
  });
  return withId(cmd, 'topicId', template.id);
}
