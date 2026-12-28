import type { Sheet, Topic } from './types';

/** Child list names: "attached", "detached", "callout", "summary" or "other:<key>". */
export type ChildKind = string;

export interface TopicLocation {
  parent: Topic;
  kind: ChildKind;
  index: number;
}

export function childKinds(t: Topic): ChildKind[] {
  return ['attached', 'detached', 'callout', 'summary', ...Object.keys(t.children.other).map((k) => `other:${k}`)];
}

export function childList(t: Topic, kind: ChildKind): Topic[] | undefined {
  if (kind.startsWith('other:')) return t.children.other[kind.slice(6)];
  if (kind === 'attached' || kind === 'detached' || kind === 'callout' || kind === 'summary') return t.children[kind];
  return undefined;
}

/** All children of every kind (attached first). */
export function allChildren(t: Topic): Topic[] {
  const out: Topic[] = [];
  for (const k of childKinds(t)) out.push(...(childList(t, k) ?? []));
  return out;
}

/** Depth-first walk, parents before children. Return `false` from `fn` to skip a subtree. */
export function walk(root: Topic, fn: (topic: Topic, parent: Topic | undefined, depth: number) => void | false): void {
  const visit = (t: Topic, parent: Topic | undefined, depth: number): void => {
    if (fn(t, parent, depth) === false) return;
    for (const c of allChildren(t)) visit(c, t, depth + 1);
  };
  visit(root, undefined, 0);
}

export function findTopic(sheet: Sheet, id: string): Topic | undefined {
  let found: Topic | undefined;
  walk(sheet.rootTopic, (t) => {
    if (found) return false;
    if (t.id === id) {
      found = t;
      return false;
    }
    return undefined;
  });
  return found;
}

export function getTopic(sheet: Sheet, id: string): Topic {
  const t = findTopic(sheet, id);
  if (!t) throw new Error(`Topic ${id} not found`);
  return t;
}

export function locate(sheet: Sheet, id: string): TopicLocation | undefined {
  let found: TopicLocation | undefined;
  walk(sheet.rootTopic, (t) => {
    if (found) return false;
    for (const kind of childKinds(t)) {
      const i = (childList(t, kind) ?? []).findIndex((c) => c.id === id);
      if (i >= 0) {
        found = { parent: t, kind, index: i };
        return false;
      }
    }
    return undefined;
  });
  return found;
}

export function parentOf(sheet: Sheet, id: string): Topic | undefined {
  return locate(sheet, id)?.parent;
}

export function indexInParent(sheet: Sheet, id: string): number {
  return locate(sheet, id)?.index ?? -1;
}

/** Topics from the root down to `id` (inclusive). Empty when not found. */
export function pathOf(sheet: Sheet, id: string): Topic[] {
  const path: Topic[] = [];
  const visit = (t: Topic): boolean => {
    path.push(t);
    if (t.id === id) return true;
    for (const c of allChildren(t)) if (visit(c)) return true;
    path.pop();
    return false;
  };
  visit(sheet.rootTopic);
  return path;
}

/** Ids of `topic` and all its descendants. */
export function collectIds(topic: Topic): Set<string> {
  const ids = new Set<string>();
  walk(topic, (t) => {
    ids.add(t.id);
  });
  return ids;
}

/** Drop ids whose ancestor is also in the list (keeps document order irrelevant). */
export function pruneNested(sheet: Sheet, ids: readonly string[]): string[] {
  const set = new Set(ids);
  const out: string[] = [];
  walk(sheet.rootTopic, (t) => {
    if (set.has(t.id)) {
      out.push(t.id);
      return false;
    }
    return undefined;
  });
  return out;
}
