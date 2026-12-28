import { findSheet } from '../commands';
import type { SheetCommand } from '../stack';
import { childKinds, childList, getTopic } from '../tree';
import type { Sheet, Topic, TopicChildren } from '../types';

/**
 * How much of a topic a command may change (and therefore must restore on undo):
 * - "own":  the topic's own fields (title, markers, folded, ...), not its children
 * - "list": own fields plus the child lists (which topic sits where). Child topics themselves
 *           are kept by reference, so moving/removing/adding children costs no deep copy.
 */
export type ScopeLevel = 'own' | 'list';
export interface Scope {
  id: string;
  level: ScopeLevel;
}

interface TopicSnap {
  id: string;
  own: Record<string, unknown>;
  children?: TopicChildren;
}

interface Snapshot {
  topics: TopicSnap[];
  relationships?: Sheet['relationships'];
}

function copyChildren(c: TopicChildren): TopicChildren {
  const other: Record<string, Topic[]> = {};
  for (const [k, v] of Object.entries(c.other)) other[k] = [...v];
  return { attached: [...c.attached], detached: [...c.detached], callout: [...c.callout], summary: [...c.summary], other };
}

function capture(sheet: Sheet, scopes: Scope[], rels: boolean): Snapshot {
  const levels = new Map<string, ScopeLevel>();
  for (const s of scopes) if (levels.get(s.id) !== 'list') levels.set(s.id, s.level);
  const topics: TopicSnap[] = [];
  for (const [id, level] of levels) {
    const t = getTopic(sheet, id);
    const { children, ...rest } = t;
    topics.push({ id, own: structuredClone(rest), ...(level === 'list' ? { children: copyChildren(children) } : {}) });
  }
  return { topics, ...(rels ? { relationships: structuredClone(sheet.relationships) } : {}) };
}

function restore(sheet: Sheet, snap: Snapshot): void {
  // Child lists first so every id can be found again, then the own fields.
  for (const s of snap.topics) if (s.children) getTopic(sheet, s.id).children = copyChildren(s.children);
  for (const s of snap.topics) {
    const t = getTopic(sheet, s.id) as unknown as Record<string, unknown>;
    for (const k of Object.keys(t)) if (k !== 'children' && !(k in s.own)) delete t[k];
    Object.assign(t, structuredClone(s.own));
  }
  if (snap.relationships) sheet.relationships.splice(0, sheet.relationships.length, ...structuredClone(snap.relationships));
}

/**
 * Builds a command that applies `apply` to one sheet and restores the exact previous state on undo.
 * `apply` must be deterministic (redo calls it again). If it throws, the sheet is rolled back.
 */
export function sheetEdit(
  label: string,
  sheetId: string,
  scopes: Scope[] | ((sheet: Sheet) => Scope[]),
  apply: (sheet: Sheet) => void,
  opts: { rels?: boolean } = {},
): SheetCommand {
  let snap: Snapshot | undefined;
  return {
    label,
    sheetIds: [sheetId],
    do(wb) {
      const sheet = findSheet(wb, sheetId);
      const s = capture(sheet, typeof scopes === 'function' ? scopes(sheet) : scopes, !!opts.rels);
      try {
        apply(sheet);
      } catch (e) {
        restore(sheet, s);
        throw e;
      }
      snap = s;
    },
    undo(wb) {
      if (!snap) throw new Error(`Cannot undo "${label}" before it was done`);
      restore(findSheet(wb, sheetId), snap);
    },
  };
}

/** Edit own fields of several topics. */
export function topicsEdit(label: string, sheetId: string, ids: readonly string[], fn: (t: Topic) => void): SheetCommand {
  return sheetEdit(
    label,
    sheetId,
    ids.map((id) => ({ id, level: 'own' as const })),
    (sheet) => {
      for (const id of ids) fn(getTopic(sheet, id));
    },
  );
}

export type WithId<K extends string> = SheetCommand & Record<K, string>;
export function withId<K extends string>(cmd: SheetCommand, key: K, id: string): WithId<K> {
  return Object.assign(cmd, { [key]: id } as Record<K, string>);
}

// ---- insert / remove with range bookkeeping ----

/** Child list that `kind` names; throws when the kind does not exist. */
export function listOf(parent: Topic, kind: string): Topic[] {
  const l = childList(parent, kind);
  if (!l) throw new Error(`Topic ${parent.id} has no child list "${kind}" (has ${childKinds(parent).join(', ')})`);
  return l;
}

/** Inserting an attached child at `index` moves boundary/summary ranges that cover or follow it. */
function shiftRangesOnInsert(parent: Topic, index: number): void {
  for (const r of [...parent.boundaries.map((b) => b.range), ...parent.summaries.map((s) => s.range)]) {
    if (r === 'master') continue;
    if (r.start >= index) r.start += 1;
    if (r.end >= index) r.end += 1;
  }
}

/** Removing an attached child shrinks ranges; ranges that become empty are removed with their summary topic. */
function shiftRangesOnRemove(parent: Topic, index: number): void {
  const shrink = (r: { start: number; end: number }): boolean => {
    if (index < r.start) r.start -= 1;
    if (index <= r.end) r.end -= 1;
    return r.end < r.start;
  };
  parent.boundaries = parent.boundaries.filter((b) => b.range === 'master' || !shrink(b.range));
  const gone = parent.summaries.filter((s) => shrink(s.range));
  if (gone.length) {
    parent.summaries = parent.summaries.filter((s) => !gone.includes(s));
    const ids = new Set(gone.map((s) => s.topicId));
    parent.children.summary = parent.children.summary.filter((t) => !ids.has(t.id));
  }
}

export function insertChild(parent: Topic, kind: string, index: number, topic: Topic): void {
  const list = listOf(parent, kind);
  const i = Math.max(0, Math.min(index, list.length));
  list.splice(i, 0, topic);
  if (kind === 'attached') shiftRangesOnInsert(parent, i);
}

export function removeChild(parent: Topic, kind: string, index: number): Topic {
  const list = listOf(parent, kind);
  const [t] = list.splice(index, 1);
  if (!t) throw new Error(`No child at index ${index} in ${parent.id}.${kind}`);
  if (kind === 'attached') shiftRangesOnRemove(parent, index);
  if (kind === 'summary') parent.summaries = parent.summaries.filter((s) => s.topicId !== t.id);
  return t;
}
