import type { Command } from '../commands';
import { getTopic, findTopic } from '../tree';
import { createTopic, newId } from '../types';
import type { IndexRange, Point, Relationship, Style } from '../types';
import { insertChild, sheetEdit, withId } from './util';
import type { WithId } from './util';

// ---- relationships ----

export interface NewRelationship {
  end1Id: string;
  end2Id: string;
  title?: string;
  controlPoints?: { '0'?: Point; '1'?: Point };
}

export function addRelationship(sheetId: string, rel: NewRelationship): WithId<'relationshipId'> {
  const id = newId();
  const cmd = sheetEdit(
    'Add relationship',
    sheetId,
    [],
    (sheet) => {
      if (rel.end1Id === rel.end2Id) throw new Error('A relationship needs two different topics');
      for (const e of [rel.end1Id, rel.end2Id]) if (!findTopic(sheet, e)) throw new Error(`Topic ${e} not found`);
      const r: Relationship = { id, end1Id: rel.end1Id, end2Id: rel.end2Id, extra: {} };
      if (rel.title !== undefined) r.title = rel.title;
      if (rel.controlPoints) r.controlPoints = structuredClone(rel.controlPoints);
      sheet.relationships.push(r);
    },
    { rels: true },
  );
  return withId(cmd, 'relationshipId', id);
}

export function removeRelationship(sheetId: string, relationshipId: string): Command {
  return sheetEdit(
    'Remove relationship',
    sheetId,
    [],
    (sheet) => {
      const i = sheet.relationships.findIndex((r) => r.id === relationshipId);
      if (i < 0) throw new Error(`Relationship ${relationshipId} not found`);
      sheet.relationships.splice(i, 1);
    },
    { rels: true },
  );
}

export type RelationshipPatch = Partial<Pick<Relationship, 'end1Id' | 'end2Id' | 'title' | 'controlPoints' | 'style'>>;

/** Patches a relationship. A key set to `undefined` removes that field. */
export function updateRelationship(sheetId: string, relationshipId: string, patch: RelationshipPatch): Command {
  return sheetEdit(
    'Edit relationship',
    sheetId,
    [],
    (sheet) => {
      const r = sheet.relationships.find((x) => x.id === relationshipId);
      if (!r) throw new Error(`Relationship ${relationshipId} not found`);
      for (const e of [patch.end1Id, patch.end2Id]) if (e && !findTopic(sheet, e)) throw new Error(`Topic ${e} not found`);
      const target = r as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete target[k];
        else target[k] = structuredClone(v);
      }
    },
    { rels: true },
  );
}

// ---- boundaries ----

export function addBoundary(
  sheetId: string,
  topicId: string,
  opts: { range?: IndexRange | 'master'; title?: string; style?: Style } = {},
): WithId<'boundaryId'> {
  const id = newId();
  const cmd = sheetEdit('Add boundary', sheetId, [{ id: topicId, level: 'own' }], (sheet) => {
    const t = getTopic(sheet, topicId);
    const range = opts.range ?? 'master';
    if (range !== 'master') checkRange(range, t.children.attached.length);
    t.boundaries.push({
      id,
      range: range === 'master' ? 'master' : { ...range },
      ...(opts.title !== undefined ? { title: opts.title } : {}),
      ...(opts.style ? { style: structuredClone(opts.style) } : {}),
      extra: {},
    });
  });
  return withId(cmd, 'boundaryId', id);
}

export function removeBoundary(sheetId: string, topicId: string, boundaryId: string): Command {
  return sheetEdit('Remove boundary', sheetId, [{ id: topicId, level: 'own' }], (sheet) => {
    const t = getTopic(sheet, topicId);
    if (!t.boundaries.some((b) => b.id === boundaryId)) throw new Error(`Boundary ${boundaryId} not found`);
    t.boundaries = t.boundaries.filter((b) => b.id !== boundaryId);
  });
}

// ---- summaries ----

function checkRange(range: IndexRange, count: number): void {
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.end < range.start || range.end >= count) {
    throw new Error(`Invalid range (${range.start},${range.end}) for ${count} children`);
  }
}

/** Adds a summary over the attached children `range` of `topicId`; creates the summary topic. */
export function addSummary(sheetId: string, topicId: string, range: IndexRange, title = ''): WithId<'summaryId'> & { summaryTopicId: string } {
  const id = newId();
  const topicTemplate = createTopic(title);
  const cmd = sheetEdit('Add summary', sheetId, [{ id: topicId, level: 'list' }], (sheet) => {
    const t = getTopic(sheet, topicId);
    checkRange(range, t.children.attached.length);
    insertChild(t, 'summary', t.children.summary.length, structuredClone(topicTemplate));
    t.summaries.push({ id, range: { ...range }, topicId: topicTemplate.id, extra: {} });
  });
  return Object.assign(withId(cmd, 'summaryId', id), { summaryTopicId: topicTemplate.id });
}

/** Removes a summary together with its summary topic. */
export function removeSummary(sheetId: string, topicId: string, summaryId: string): Command {
  return sheetEdit('Remove summary', sheetId, [{ id: topicId, level: 'list' }], (sheet) => {
    const t = getTopic(sheet, topicId);
    const s = t.summaries.find((x) => x.id === summaryId);
    if (!s) throw new Error(`Summary ${summaryId} not found`);
    t.summaries = t.summaries.filter((x) => x !== s);
    t.children.summary = t.children.summary.filter((c) => c.id !== s.topicId);
  });
}

/** Merges style properties into a boundary, a summary (both owned by a topic) or a relationship. `null` removes a property. */
export function setObjectStyle(
  sheetId: string,
  target: { kind: 'boundary' | 'summary'; ownerId: string; id: string } | { kind: 'relationship'; id: string },
  props: Record<string, string | null>,
): Command {
  const merge = (o: { style?: { properties: Record<string, unknown>; extra: Record<string, unknown> } }): void => {
    const style = (o.style ??= { properties: {}, extra: {} });
    for (const [k, v] of Object.entries(props)) {
      if (v === null) delete style.properties[k];
      else style.properties[k] = v;
    }
  };
  if (target.kind === 'relationship') {
    return sheetEdit('Set style', sheetId, [], (sheet) => {
      const r = sheet.relationships.find((x) => x.id === target.id);
      if (!r) throw new Error(`Relationship ${target.id} not found`);
      merge(r as never);
    }, { rels: true });
  }
  return sheetEdit('Set style', sheetId, [{ id: target.ownerId, level: 'own' }], (sheet) => {
    const t = getTopic(sheet, target.ownerId);
    const o = target.kind === 'boundary' ? t.boundaries.find((x) => x.id === target.id) : t.summaries.find((x) => x.id === target.id);
    if (!o) throw new Error(`${target.kind} ${target.id} not found`);
    merge(o as never);
  });
}
