/**
 * Codec between XMind `content.json` (array of sheets) and the domain model.
 *
 * Lossless strategy: every object is decoded by `take()`-ing the fields we map out of a shallow
 * copy; whatever is left (or has an unexpected type) becomes `extra` and is written back as is.
 * Encoding writes `extra` first, then the mapped fields on top (the model wins).
 */
import {
  createTopic,
  emptyChildren,
  newId,
  type Boundary,
  type Extra,
  type IndexRange,
  type Marker,
  type Notes,
  type Numbering,
  type Point,
  type Relationship,
  type Sheet,
  type Style,
  type StyleProps,
  type Summary,
  type Task,
  type Theme,
  type TitleSpan,
  type Topic,
  type TopicChildren,
  type TopicImage,
  type Zone,
} from '../model/types';
import { XmindFormatError } from './types';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isArr = (v: unknown): v is unknown[] => Array.isArray(v);

/** Remove `key` from `rem` and return it when it has the expected type; otherwise leave it in `rem`. */
function take<T>(rem: Obj, key: string, guard: (v: unknown) => v is T): T | undefined {
  if (key in rem && guard(rem[key])) {
    const v = rem[key];
    delete rem[key];
    return v;
  }
  return undefined;
}

/** Drop undefined values so the JSON stays free of `undefined` keys. */
function clean(o: Obj): Obj {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

const isStrMap = (v: unknown): v is StyleProps =>
  isObj(v) && Object.values(v).every(isStr);

const isPoint = (v: unknown): v is Point =>
  isObj(v) && isNum(v.x) && isNum(v.y) && Object.keys(v).length === 2;

// ---------- style ----------

function readStyle(v: Obj): Style {
  const rem = { ...v };
  const id = take(rem, 'id', isStr);
  const properties = take(rem, 'properties', isStrMap) ?? {};
  return { ...(id !== undefined && { id }), properties, extra: rem };
}

function writeStyle(s: Style): Obj {
  const out: Obj = {};
  if (s.id !== undefined) out.id = s.id;
  Object.assign(out, s.extra);
  if (Object.keys(s.properties).length > 0 || !('properties' in out)) out.properties = { ...s.properties };
  return out;
}

// ---------- ranges ----------

function parseRange(v: string, what: string): IndexRange | 'master' {
  if (v === 'master') return 'master';
  const m = /^\((\d+),(\d+)\)$/.exec(v);
  if (!m) throw new XmindFormatError(`Invalid ${what} range "${v}"`);
  return { start: Number(m[1]), end: Number(m[2]) };
}

const formatRange = (r: IndexRange | 'master'): string => (r === 'master' ? 'master' : `(${r.start},${r.end})`);

// ---------- topic parts ----------

const isMarkerArr = (v: unknown): v is Obj[] => isArr(v) && v.every((m) => isObj(m) && isStr(m.markerId));
const isSpanArr = (v: unknown): v is Obj[] => isArr(v) && v.every((m) => isObj(m) && isStr(m.text) && isStrMap(m));
const isContentObj = (v: unknown): v is { content: string } =>
  isObj(v) && isStr(v.content) && Object.keys(v).length === 1;

function readNotes(v: Obj): Notes {
  const rem = { ...v };
  const plain = take(rem, 'plain', isContentObj);
  const html = take(rem, 'realHTML', isContentObj);
  return {
    ...(plain && { plain: plain.content }),
    ...(html && { html: html.content }),
    extra: rem,
  };
}

function writeNotes(n: Notes): Obj {
  const out: Obj = {};
  if (n.plain !== undefined) out.plain = { content: n.plain };
  if (n.html !== undefined) out.realHTML = { content: n.html };
  return Object.assign(out, n.extra);
}

function readImage(v: Obj): TopicImage {
  const rem = { ...v };
  const src = take(rem, 'src', isStr) as string;
  return {
    src,
    width: take(rem, 'width', isNum),
    height: take(rem, 'height', isNum),
    align: take(rem, 'align', isStr),
    extra: rem,
  };
}

function writeImage(i: TopicImage): Obj {
  return clean({ src: i.src, width: i.width, height: i.height, align: i.align, ...i.extra });
}

// XMind 27 stores numbering and tasks as topic extensions (verified in Technologiekonferenz.xmind):
//   { provider: "org.xmind.ui.numbering", content: { pattern: "numeral-arabic", tiered: true } }
//   { provider: "org.xmind.ui.task", content: { status: "todo" } }
// Older JSON used top-level `numbering` / `task` objects; those are still read and written back in place.
export const EXT_NUMBERING = 'org.xmind.ui.numbering';
export const EXT_TASK = 'org.xmind.ui.task';
/** Models read from the legacy top-level field are written back there. */
const topLevelSource = new WeakSet<object>();

function readNumberingExt(c: Obj): Numbering {
  const rem = { ...c };
  return clean({
    format: take(rem, 'pattern', isStr),
    tiered: take(rem, 'tiered', (x): x is boolean => typeof x === 'boolean'),
    prefix: take(rem, 'prefix', isStr),
    suffix: take(rem, 'suffix', isStr),
    depth: take(rem, 'depth', isStr),
    extra: rem,
  }) as unknown as Numbering;
}

function writeNumberingExt(n: Numbering): Obj {
  return clean({ pattern: n.format, tiered: n.tiered, prefix: n.prefix, suffix: n.suffix, depth: n.depth, ...n.extra });
}

function readTaskExt(c: Obj): Task {
  const rem = { ...c };
  return clean({
    status: take(rem, 'status', isStr),
    progress: take(rem, 'progress', isNum),
    priority: take(rem, 'priority', isNum),
    start: take(rem, 'start', isStr),
    due: take(rem, 'due', isStr),
    extra: rem,
  }) as unknown as Task;
}

function writeTaskExt(t: Task): Obj {
  return clean({ status: t.status, progress: t.progress, priority: t.priority, start: t.start, due: t.due, ...t.extra });
}

/** Placeholder kept in extra.extensions so the extension order survives a round trip. */
function isPlaceholder(e: unknown, provider: string): boolean {
  return isObj(e) && e.provider === provider && Object.keys(e).length === 1;
}

function readExtensions(rem: Obj, topic: Topic): void {
  const ext = rem.extensions;
  if (!isArr(ext)) return;
  rem.extensions = ext.map((e) => {
    if (!isObj(e) || !isObj(e.content) || Object.keys(e).length !== 2) return e;
    if (e.provider === EXT_NUMBERING && !topic.numbering) {
      topic.numbering = readNumberingExt(e.content);
      return { provider: EXT_NUMBERING };
    }
    if (e.provider === EXT_TASK && !topic.task) {
      topic.task = readTaskExt(e.content);
      return { provider: EXT_TASK };
    }
    return e;
  });
}

function writeExtensions(t: Topic, out: Obj): void {
  const ext = isArr(out.extensions) ? [...out.extensions] : [];
  const fill = (provider: string, content: Obj | undefined): void => {
    const i = ext.findIndex((e) => isPlaceholder(e, provider));
    if (content === undefined) {
      if (i >= 0) ext.splice(i, 1);
      return;
    }
    const entry = { provider, content };
    if (i >= 0) ext[i] = entry;
    else ext.push(entry);
  };
  fill(EXT_NUMBERING, t.numbering && !topLevelSource.has(t.numbering) ? writeNumberingExt(t.numbering) : undefined);
  fill(EXT_TASK, t.task && !topLevelSource.has(t.task) ? writeTaskExt(t.task) : undefined);
  if (ext.length > 0) out.extensions = ext;
  else delete out.extensions;
}

function readNumbering(v: Obj): Numbering {
  const rem = { ...v };
  return {
    format: take(rem, 'numberFormat', isStr),
    prefix: take(rem, 'prefix', isStr),
    suffix: take(rem, 'suffix', isStr),
    depth: take(rem, 'depth', isStr),
    extra: rem,
  };
}

function writeNumbering(n: Numbering): Obj {
  return clean({ numberFormat: n.format, prefix: n.prefix, suffix: n.suffix, depth: n.depth, ...n.extra });
}

function readTask(v: Obj): Task {
  const rem = { ...v };
  return {
    progress: take(rem, 'progress', isNum),
    priority: take(rem, 'priority', isNum),
    start: take(rem, 'start', isStr),
    due: take(rem, 'due', isStr),
    extra: rem,
  };
}

function writeTask(t: Task): Obj {
  return clean({ progress: t.progress, priority: t.priority, start: t.start, due: t.due, ...t.extra });
}

function readBoundary(v: unknown): Boundary {
  if (!isObj(v)) throw new XmindFormatError('Invalid boundary entry');
  const rem = { ...v };
  const id = take(rem, 'id', isStr) ?? newId();
  const range = take(rem, 'range', isStr);
  if (range === undefined) throw new XmindFormatError(`Boundary ${id} has no range`);
  const title = take(rem, 'title', isStr);
  const style = take(rem, 'style', isObj);
  return {
    id,
    ...(title !== undefined && { title }),
    range: parseRange(range, 'boundary'),
    ...(style && { style: readStyle(style) }),
    extra: rem,
  };
}

function writeBoundary(b: Boundary): Obj {
  return clean({
    id: b.id,
    range: formatRange(b.range),
    title: b.title,
    style: b.style && writeStyle(b.style),
    ...b.extra,
  });
}

function readSummary(v: unknown): Summary {
  if (!isObj(v)) throw new XmindFormatError('Invalid summary entry');
  const rem = { ...v };
  const id = take(rem, 'id', isStr) ?? newId();
  const range = take(rem, 'range', isStr);
  const topicId = take(rem, 'topicId', isStr);
  if (range === undefined || topicId === undefined) throw new XmindFormatError(`Summary ${id} lacks range or topicId`);
  const r = parseRange(range, 'summary');
  if (r === 'master') throw new XmindFormatError(`Summary ${id} has range "master"`);
  const style = take(rem, 'style', isObj);
  return { id, range: r, topicId, ...(style && { style: readStyle(style) }), extra: rem };
}

function writeSummary(s: Summary): Obj {
  return clean({
    id: s.id,
    range: formatRange(s.range),
    topicId: s.topicId,
    style: s.style && writeStyle(s.style),
    ...s.extra,
  });
}

// ---------- topic ----------

function readChildren(v: Obj, path: string): { children: TopicChildren; leftover: Obj } {
  const children = emptyChildren();
  const leftover: Obj = {};
  for (const [kind, list] of Object.entries(v)) {
    if (!isArr(list) || !list.every(isObj)) {
      leftover[kind] = list;
      continue;
    }
    const topics = list.map((t, i) => readTopic(t, `${path}.children.${kind}[${i}]`));
    if (kind === 'attached' || kind === 'detached' || kind === 'callout' || kind === 'summary') {
      children[kind] = topics;
    } else {
      children.other[kind] = topics;
    }
  }
  return { children, leftover };
}

export function readTopic(v: unknown, path: string): Topic {
  if (!isObj(v)) throw new XmindFormatError(`Invalid topic at ${path}`);
  const rem = { ...v };
  const id = take(rem, 'id', isStr) ?? newId();
  const title = take(rem, 'title', isStr) ?? '';
  const topic = createTopic(title, { id });

  const spans = take(rem, 'attributedTitle', isSpanArr);
  if (spans) {
    topic.titleSpans = spans.map((s): TitleSpan => {
      const { text, ...style } = s as { text: string } & StyleProps;
      return Object.keys(style).length > 0 ? { text, style } : { text };
    });
  }
  const structureClass = take(rem, 'structureClass', isStr);
  if (structureClass !== undefined) topic.structureClass = structureClass;

  if (rem.branch === 'folded') {
    topic.folded = true;
    delete rem.branch;
  }
  topic.markers = (take(rem, 'markers', isMarkerArr) ?? []).map((m): Marker => {
    const { markerId, ...extra } = m as { markerId: string } & Extra;
    return { markerId, extra };
  });
  topic.labels = take(rem, 'labels', (x): x is string[] => isArr(x) && x.every(isStr)) ?? [];

  const notes = take(rem, 'notes', isObj);
  if (notes) topic.notes = readNotes(notes);
  const href = take(rem, 'href', isStr);
  if (href !== undefined) topic.href = href;
  const image = take(rem, 'image', (x): x is Obj => isObj(x) && isStr(x.src));
  if (image) topic.image = readImage(image);
  const numbering = take(rem, 'numbering', isObj);
  if (numbering) {
    topic.numbering = readNumbering(numbering);
    topLevelSource.add(topic.numbering);
  }
  const task = take(rem, 'task', isObj);
  if (task) {
    topic.task = readTask(task);
    topLevelSource.add(topic.task);
  }
  readExtensions(rem, topic);
  const customWidth = take(rem, 'customWidth', isNum);
  if (customWidth !== undefined) topic.customWidth = customWidth;
  const position = take(rem, 'position', isPoint);
  if (position) topic.position = position;
  const style = take(rem, 'style', isObj);
  if (style) topic.style = readStyle(style);

  const boundaries = take(rem, 'boundaries', isArr);
  if (boundaries) topic.boundaries = boundaries.map(readBoundary);
  const summaries = take(rem, 'summaries', isArr);
  if (summaries) topic.summaries = summaries.map(readSummary);

  const children = take(rem, 'children', isObj);
  if (children) {
    const r = readChildren(children, `${path}/${id}`);
    topic.children = r.children;
    if (Object.keys(r.leftover).length > 0) rem.children = r.leftover;
  }
  topic.extra = rem;
  return topic;
}

export function writeTopic(t: Topic, isRoot = false): Obj {
  const out: Obj = { id: t.id };
  // XMind writes `class: "topic"` on the root topic only; elsewhere it lives in extra if present.
  if (isRoot) out.class = t.extra.class ?? 'topic';
  // XMind omits `title` on untitled topics (e.g. image-only), so an empty title is not written.
  if (t.title !== '') out.title = t.title;
  if (t.titleSpans) {
    out.attributedTitle = t.titleSpans.map((s) => ({ text: s.text, ...s.style }));
  }
  if (t.structureClass !== undefined) out.structureClass = t.structureClass;
  Object.assign(out, t.extra);
  if (t.folded) out.branch = 'folded';
  if (t.markers.length > 0) out.markers = t.markers.map((m) => ({ markerId: m.markerId, ...m.extra }));
  if (t.labels.length > 0) out.labels = [...t.labels];
  if (t.notes) out.notes = writeNotes(t.notes);
  if (t.href !== undefined) out.href = t.href;
  if (t.image) out.image = writeImage(t.image);
  if (t.numbering && topLevelSource.has(t.numbering)) out.numbering = writeNumbering(t.numbering);
  if (t.task && topLevelSource.has(t.task)) out.task = writeTask(t.task);
  writeExtensions(t, out);
  if (t.customWidth !== undefined) out.customWidth = t.customWidth;
  if (t.position) out.position = { x: t.position.x, y: t.position.y };
  if (t.style) out.style = writeStyle(t.style);
  if (t.boundaries.length > 0) out.boundaries = t.boundaries.map(writeBoundary);
  if (t.summaries.length > 0) out.summaries = t.summaries.map(writeSummary);

  const leftover = isObj(t.extra.children) ? t.extra.children : {};
  const ch: Obj = { ...leftover };
  const c = t.children;
  for (const kind of ['attached', 'detached', 'callout', 'summary'] as const) {
    if (c[kind].length > 0) ch[kind] = c[kind].map((c) => writeTopic(c));
  }
  for (const [kind, list] of Object.entries(c.other)) {
    if (list.length > 0) ch[kind] = list.map((c) => writeTopic(c));
  }
  if (Object.keys(ch).length > 0) out.children = ch;
  else delete out.children;
  return out;
}

// ---------- sheet ----------

function readRelationship(v: unknown): Relationship {
  if (!isObj(v)) throw new XmindFormatError('Invalid relationship entry');
  const rem = { ...v };
  const id = take(rem, 'id', isStr) ?? newId();
  const end1Id = take(rem, 'end1Id', isStr);
  const end2Id = take(rem, 'end2Id', isStr);
  if (end1Id === undefined || end2Id === undefined) {
    throw new XmindFormatError(`Relationship ${id} lacks end1Id or end2Id`);
  }
  const title = take(rem, 'title', isStr);
  const cp = take(
    rem,
    'controlPoints',
    (x): x is Obj => isObj(x) && Object.entries(x).every(([k, p]) => (k === '0' || k === '1') && isPoint(p)),
  );
  const style = take(rem, 'style', isObj);
  return {
    id,
    end1Id,
    end2Id,
    ...(title !== undefined && { title }),
    ...(cp && { controlPoints: cp as Relationship['controlPoints'] }),
    ...(style && { style: readStyle(style) }),
    extra: rem,
  };
}

function writeRelationship(r: Relationship): Obj {
  return clean({
    id: r.id,
    end1Id: r.end1Id,
    end2Id: r.end2Id,
    title: r.title,
    controlPoints: r.controlPoints && { ...r.controlPoints },
    style: r.style && writeStyle(r.style),
    ...r.extra,
  });
}

function readTheme(v: Obj): Theme {
  const rem = { ...v };
  const roles: Record<string, Style> = {};
  const theme: Theme = { roles, extra: rem };
  const id = take(rem, 'id', isStr);
  if (id !== undefined) theme.id = id;
  const title = take(rem, 'title', isStr);
  if (title !== undefined) theme.title = title;
  const skeleton = take(rem, 'skeletonThemeId', isStr);
  if (skeleton !== undefined) theme.skeletonThemeId = skeleton;
  const color = take(rem, 'colorThemeId', isStr);
  if (color !== undefined) theme.colorThemeId = color;
  for (const [k, val] of Object.entries(rem)) {
    if (isObj(val)) {
      roles[k] = readStyle(val);
      delete rem[k];
    }
  }
  return theme;
}

function writeTheme(t: Theme): Obj {
  const out: Obj = {};
  if (t.id !== undefined) out.id = t.id;
  if (t.title !== undefined) out.title = t.title;
  for (const [role, s] of Object.entries(t.roles)) out[role] = writeStyle(s);
  if (t.skeletonThemeId !== undefined) out.skeletonThemeId = t.skeletonThemeId;
  if (t.colorThemeId !== undefined) out.colorThemeId = t.colorThemeId;
  return Object.assign(out, t.extra);
}

function readZone(v: unknown): Zone {
  if (!isObj(v)) throw new XmindFormatError('Invalid zone entry');
  const rem = { ...v };
  return { id: take(rem, 'id', isStr) ?? newId(), extra: rem };
}

function readSheet(v: unknown, index: number): Sheet {
  if (!isObj(v)) throw new XmindFormatError(`Sheet ${index + 1} is not an object`);
  const rem = { ...v };
  const id = take(rem, 'id', isStr) ?? newId();
  const title = take(rem, 'title', isStr) ?? '';
  const root = take(rem, 'rootTopic', isObj);
  if (!root) throw new XmindFormatError(`Sheet "${title || id}" has no rootTopic`);
  const rels = take(rem, 'relationships', isArr);
  const theme = take(rem, 'theme', isObj);
  const style = take(rem, 'style', isObj);
  const zones = take(rem, 'zones', isArr);
  return {
    id,
    title,
    rootTopic: readTopic(root, `sheet[${index}].rootTopic`),
    relationships: (rels ?? []).map(readRelationship),
    ...(theme && { theme: readTheme(theme) }),
    ...(style && { style: readStyle(style) }),
    zones: (zones ?? []).map(readZone),
    extra: rem,
  };
}

function writeSheet(s: Sheet): Obj {
  const out: Obj = { id: s.id };
  out.class = s.extra.class ?? 'sheet';
  out.title = s.title;
  Object.assign(out, s.extra);
  out.class = s.extra.class ?? 'sheet';
  out.rootTopic = writeTopic(s.rootTopic, true);
  if (s.relationships.length > 0) out.relationships = s.relationships.map(writeRelationship);
  if (s.theme) out.theme = writeTheme(s.theme);
  if (s.style) out.style = writeStyle(s.style);
  out.zones = s.zones.map((z) => ({ id: z.id, ...z.extra }));
  return out;
}

export function decodeSheets(json: unknown): Sheet[] {
  if (!isArr(json)) throw new XmindFormatError('content.json must be an array of sheets');
  if (json.length === 0) throw new XmindFormatError('content.json contains no sheets');
  return json.map(readSheet);
}

export function encodeSheets(sheets: Sheet[]): unknown[] {
  return sheets.map(writeSheet);
}
