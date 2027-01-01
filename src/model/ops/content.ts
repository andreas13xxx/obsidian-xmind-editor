import { findSheet } from '../commands';
import type { SheetCommand } from '../stack';
import { applyPlan, cascadeIds, predecessorsOf, propagate, refreshSummaries, shiftPlan } from '../plan';
import type { PlanPatch } from '../plan';
import { findTopic, getTopic, parentOf, walk } from '../tree';
import type { Command } from '../commands';
import type { Notes, Sheet, StyleProps, Task, Topic, TopicImage, TitleSpan } from '../types';
import { sheetEdit, topicsEdit } from './util';

// ---- rename ----

interface TitleState {
  title: string;
  spans: TitleSpan[] | undefined;
  /** XMind's `titleUnedited` flag (placeholder title like "Main Topic"); cleared once the user renames. */
  unedited?: unknown;
}

function applyTitle(t: Topic, s: TitleState): void {
  t.title = s.title;
  if (s.spans) t.titleSpans = structuredClone(s.spans);
  else delete t.titleSpans;
  if (s.unedited !== undefined) t.extra.titleUnedited = s.unedited;
  else delete t.extra.titleUnedited;
}

class RenameCommand implements SheetCommand {
  readonly label = 'Rename topic';
  readonly sheetIds: readonly string[];
  constructor(
    private readonly sheetId: string,
    private readonly topicId: string,
    private readonly after: TitleState,
    private readonly merge: boolean,
    private before?: TitleState,
  ) {
    this.sheetIds = [sheetId];
  }
  do(wb: Parameters<Command['do']>[0]): void {
    const t = getTopic(findSheet(wb, this.sheetId), this.topicId);
    this.before ??= { title: t.title, spans: t.titleSpans ? structuredClone(t.titleSpans) : undefined, unedited: t.extra.titleUnedited };
    applyTitle(t, this.after);
  }
  undo(wb: Parameters<Command['do']>[0]): void {
    if (!this.before) throw new Error('Cannot undo before do');
    applyTitle(getTopic(findSheet(wb, this.sheetId), this.topicId), this.before);
  }
  mergeWith(next: Command): Command | null {
    if (!(next instanceof RenameCommand) || !this.merge || !next.merge) return null;
    if (next.sheetId !== this.sheetId || next.topicId !== this.topicId) return null;
    return new RenameCommand(this.sheetId, this.topicId, next.after, true, this.before);
  }
}

/**
 * Sets the title, either plain or as rich-text spans (then `title` becomes their joined text).
 * With `merge: true`, consecutive renames of the same topic become one undo step (live typing).
 */
export function rename(sheetId: string, topicId: string, title: string | TitleSpan[], opts: { merge?: boolean } = {}): Command {
  const state: TitleState = Array.isArray(title) ? { title: title.map((s) => s.text).join(''), spans: structuredClone(title) } : { title, spans: undefined };
  return new RenameCommand(sheetId, topicId, state, !!opts.merge);
}

// ---- folding ----

export function setFolded(sheetId: string, topicIds: readonly string[], folded: boolean): Command {
  return topicsEdit(folded ? 'Fold' : 'Unfold', sheetId, topicIds, (t) => {
    t.folded = folded;
  });
}

function foldWhere(label: string, sheetId: string, folded: boolean, fromId: string | undefined): Command {
  const pick = (sheet: Sheet): Topic[] => {
    const out: Topic[] = [];
    const start = fromId ? getTopic(sheet, fromId) : sheet.rootTopic;
    walk(start, (t) => {
      const has = t.children.attached.length > 0 || t.children.callout.length > 0;
      const eligible = folded ? has && t.id !== sheet.rootTopic.id : true;
      if (eligible && t.folded !== folded) out.push(t);
    });
    return out;
  };
  return sheetEdit(
    label,
    sheetId,
    (sheet) => pick(sheet).map((t) => ({ id: t.id, level: 'own' as const })),
    (sheet) => {
      for (const t of pick(sheet)) t.folded = folded;
    },
  );
}

/** Folds every topic that has children (the root stays open). `fromId` limits it to one branch. */
export function foldAll(sheetId: string, fromId?: string): Command {
  return foldWhere('Fold all', sheetId, true, fromId);
}
export function unfoldAll(sheetId: string, fromId?: string): Command {
  return foldWhere('Unfold all', sheetId, false, fromId);
}

// ---- markers ----

/** Marker groups of which a topic can hold only one marker (XMind behaviour). */
export const EXCLUSIVE_MARKER_GROUPS: readonly string[] = ['priority', 'task'];

/** "priority-1" -> "priority"; "smiley-smile" -> "smiley". */
export function markerGroup(markerId: string): string {
  const i = markerId.indexOf('-');
  return i < 0 ? markerId : markerId.slice(0, i);
}

/** Toggles a marker. On several topics: if all have it, it is removed from all, else added to all. */
export function toggleMarker(sheetId: string, topicIds: readonly string[], markerId: string): Command {
  const group = markerGroup(markerId);
  const exclusive = EXCLUSIVE_MARKER_GROUPS.includes(group);
  return sheetEdit(
    'Toggle marker',
    sheetId,
    topicIds.map((id) => ({ id, level: 'own' as const })),
    (sheet) => {
      const topics = topicIds.map((id) => getTopic(sheet, id));
      const allHave = topics.every((t) => t.markers.some((m) => m.markerId === markerId));
      for (const t of topics) {
        if (allHave) {
          t.markers = t.markers.filter((m) => m.markerId !== markerId);
        } else if (!t.markers.some((m) => m.markerId === markerId)) {
          if (exclusive) t.markers = t.markers.filter((m) => markerGroup(m.markerId) !== group);
          t.markers.push({ markerId, extra: {} });
        }
      }
    },
  );
}

export function removeMarkerGroup(sheetId: string, topicIds: readonly string[], group: string): Command {
  return topicsEdit('Remove markers', sheetId, topicIds, (t) => {
    t.markers = t.markers.filter((m) => markerGroup(m.markerId) !== group);
  });
}

// ---- labels, note, link, image, structure, style, task ----

export function addLabel(sheetId: string, topicIds: readonly string[], label: string): Command {
  const l = label.trim();
  return topicsEdit('Add label', sheetId, topicIds, (t) => {
    if (l && !t.labels.includes(l)) t.labels.push(l);
  });
}

export function removeLabel(sheetId: string, topicIds: readonly string[], label: string): Command {
  return topicsEdit('Remove label', sheetId, topicIds, (t) => {
    t.labels = t.labels.filter((x) => x !== label);
  });
}

/** Sets or clears (undefined, or both fields empty) the note. Unknown note fields are kept. */
export function setNote(sheetId: string, topicId: string, note: { plain?: string; html?: string } | undefined): Command {
  return topicsEdit('Edit note', sheetId, [topicId], (t) => {
    if (!note || (!note.plain && !note.html)) {
      delete t.notes;
      return;
    }
    const n: Notes = { ...(t.notes ?? { extra: {} }) };
    if (note.plain) n.plain = note.plain;
    else delete n.plain;
    if (note.html) n.html = note.html;
    else delete n.html;
    t.notes = n;
  });
}

/** Web URL, topic link ("xmind:#id", see `topicLink`), vault link (see `vaultLink`), or undefined to remove. */
export function setHref(sheetId: string, topicId: string, href: string | undefined): Command {
  return topicsEdit('Edit link', sheetId, [topicId], (t) => {
    if (href) t.href = href;
    else delete t.href;
  });
}

export function topicLink(topicId: string): string {
  return `xmind:#${topicId}`;
}

/** Link to a note in the vault, in Obsidian's URI scheme. */
export function vaultLink(vaultName: string, filePath: string): string {
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(filePath)}`;
}

export type HrefKind = 'topic' | 'vault' | 'url' | 'none';
export function hrefKind(href: string | undefined): HrefKind {
  if (!href) return 'none';
  if (href.startsWith('xmind:#')) return 'topic';
  if (href.startsWith('obsidian://')) return 'vault';
  return 'url';
}

export function setImage(sheetId: string, topicId: string, image: TopicImage | undefined): Command {
  return topicsEdit('Set image', sheetId, [topicId], (t) => {
    if (image) t.image = structuredClone(image);
    else delete t.image;
  });
}

/** The LaTeX of an equation topic (XMind: extension `org.xmind.ui.mathJax`), or undefined when the topic is no equation. */
export function formulaOf(topic: Topic): string | undefined {
  const exts = topic.extra['extensions'];
  const ext = (Array.isArray(exts) ? exts : []).find((x: { provider?: string }) => x?.provider === 'org.xmind.ui.mathJax') as { content?: { content?: string } } | undefined;
  return ext ? (ext.content?.content ?? '') : undefined;
}

/** Stores new LaTeX and the picture drawn from it. */
export function setFormula(sheetId: string, topicId: string, latex: string, image: TopicImage): Command {
  return topicsEdit('Edit formula', sheetId, [topicId], (t) => {
    const exts = t.extra['extensions'];
    const ext = (Array.isArray(exts) ? exts : []).find((x: { provider?: string }) => x?.provider === 'org.xmind.ui.mathJax') as { content?: { content?: unknown } } | undefined;
    if (!ext) return;
    ext.content = { ...(ext.content ?? {}), content: latex };
    t.image = structuredClone(image);
  });
}

/** Sets the structure of one or more topics; undefined = inherit. */
export function setStructure(sheetId: string, topicIds: readonly string[], structureClass: string | undefined): Command {
  return topicsEdit('Set structure', sheetId, topicIds, (t) => {
    if (structureClass) t.structureClass = structureClass;
    else delete t.structureClass;
  });
}

/** Sets one value of a topic's `org.xmind.ui.extended-style` extension (grid columns and cell styles). */
export function setExtendedStyle(sheetId: string, topicIds: readonly string[], key: string, value: string | undefined): Command {
  return topicsEdit('Set extended style', sheetId, topicIds, (t) => {
    const raw = t.extra['extensions'];
    const exts = (Array.isArray(raw) ? raw : []) as Array<{ provider?: string; content?: unknown }>;
    let ext = exts.find((x) => x?.provider === 'org.xmind.ui.extended-style');
    if (!ext) {
      if (value === undefined) return;
      ext = { provider: 'org.xmind.ui.extended-style', content: {} };
      exts.push(ext);
    }
    const content = (ext.content && typeof ext.content === 'object' ? ext.content : {}) as Record<string, string>;
    if (value === undefined) delete content[key];
    else content[key] = value;
    ext.content = content;
    t.extra['extensions'] = exts;
  });
}

/** Fixed width of the topics in px (XMind: the text wraps at it); undefined gives the width back to the text. */
export function setCustomWidth(sheetId: string, topicIds: readonly string[], width: number | undefined): Command {
  return topicsEdit('Set width', sheetId, topicIds, (t) => {
    if (width !== undefined && width > 0) t.customWidth = Math.round(width);
    else delete t.customWidth;
  });
}

/** Merges style properties into several topics. A `null` value removes the property. */
export function setStyleProps(sheetId: string, topicIds: readonly string[], props: Record<string, string | null>): Command {
  return topicsEdit('Set style', sheetId, topicIds, (t) => {
    const style = (t.style ??= { properties: {}, extra: {} });
    const p: StyleProps = style.properties;
    for (const [k, v] of Object.entries(props)) {
      if (v === null) delete p[k];
      else p[k] = v;
    }
  });
}

export function setTask(sheetId: string, topicId: string, task: Task | undefined): Command {
  return topicsEdit('Set task', sheetId, [topicId], (t) => {
    if (task) t.task = structuredClone(task);
    else delete t.task;
  });
}

/** Everything a plan edit of `ids` may change: the tasks, their sub-tasks, the tasks that wait for them, the summaries above. */
function planScopes(sheet: Sheet, ids: readonly string[]): Array<{ id: string; level: 'own' }> {
  return [...cascadeIds(sheet, ids)].map((id) => ({ id, level: 'own' as const }));
}

/** The tasks an edit starts from: the edited ones and the predecessors it names (a new link may push its successor). */
function seedsOf(entries: ReadonlyArray<{ id: string; patch: PlanPatch }>): string[] {
  return [...new Set(entries.flatMap((e) => [e.id, ...(e.patch.predecessors ?? []).map((d) => d.id)]))];
}

/**
 * Edits the plan of several tasks at once (XMind 27's task window: the task's own fields and the links to other tasks;
 * one undo step). The summary tasks above them are written again from their sub-tasks.
 */
export function setPlans(sheetId: string, entries: ReadonlyArray<{ id: string; patch: PlanPatch }>, now?: number): Command {
  return sheetEdit(
    'Edit task',
    sheetId,
    (sheet) => planScopes(sheet, seedsOf(entries)),
    (sheet) => {
      for (const e of entries) applyPlan(getTopic(sheet, e.id), e.patch, now);
      refreshSummaries(sheet, entries.map((e) => e.id));
      propagate(sheet, seedsOf(entries));
    },
  );
}

/** Moves a task by whole days in the Gantt chart; a summary task takes its sub-tasks along, and tasks that wait for it are pushed later when they would start too early. */
export function shiftPlanned(sheetId: string, topicId: string, deltaDays: number): Command {
  return sheetEdit(
    'Move task',
    sheetId,
    (sheet) => planScopes(sheet, [topicId]),
    (sheet) => {
      shiftPlan(getTopic(sheet, topicId), deltaDays);
      refreshSummaries(sheet, [topicId]);
      propagate(sheet, [topicId]);
    },
  );
}

/** Turns a planned task back into a plain topic; tasks that waited for it lose that link. */
export function removePlan(sheetId: string, topicId: string): Command {
  const dependents = (sheet: Sheet): string[] => {
    const ids: string[] = [];
    walk(sheet.rootTopic, (t) => {
      if (predecessorsOf(t).some((d) => d.id === topicId)) ids.push(t.id);
    });
    return ids;
  };
  return sheetEdit(
    'Remove task',
    sheetId,
    (sheet) => planScopes(sheet, [topicId, ...dependents(sheet)]),
    (sheet) => {
      for (const id of dependents(sheet)) {
        const t = getTopic(sheet, id);
        applyPlan(t, { predecessors: predecessorsOf(t).filter((d) => d.id !== topicId) });
      }
      delete findTopic(sheet, topicId)!.task;
      refreshSummaries(sheet, [topicId]);
    },
  );
}

/**
 * Numbers the given topics (XMind 27: each topic carries the pattern itself, `tiered` adds the parent's number,
 * "1.2"). With `siblings` the other attached children of each topic's parent get the same numbering, so a whole list
 * is numbered at once; without it only the given topics are. `undefined` removes the numbering. The central topic
 * has no siblings: numbering it numbers its main topics.
 */
/** The topics `setNumbering` changes: attached topics only (floating and detached topics have no list to number). */
export function numberingTargets(sheet: Sheet, topicIds: readonly string[], siblings: boolean): Topic[] {
  const out = new Set<Topic>();
  for (const id of topicIds) {
    if (id === sheet.rootTopic.id) {
      sheet.rootTopic.children.attached.forEach((c) => out.add(c));
      continue;
    }
    const parent = parentOf(sheet, id);
    if (!parent || !parent.children.attached.some((c) => c.id === id)) continue;
    if (siblings) parent.children.attached.forEach((c) => out.add(c));
    else out.add(getTopic(sheet, id));
  }
  return [...out];
}

export function setNumbering(sheetId: string, topicIds: readonly string[], numbering: { format: string; tiered: boolean } | undefined, siblings = false): Command {
  const targets = (sheet: Sheet): Topic[] => numberingTargets(sheet, topicIds, siblings);
  return sheetEdit(
    'Set numbering',
    sheetId,
    (sheet) => targets(sheet).map((t) => ({ id: t.id, level: 'own' as const })),
    (sheet) => {
      for (const c of targets(sheet)) {
        if (!numbering) delete c.numbering;
        else c.numbering = { ...(c.numbering ?? { extra: {} }), format: numbering.format, tiered: numbering.tiered };
      }
    },
  );
}
