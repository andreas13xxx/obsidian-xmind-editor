/**
 * Domain model of an XMind workbook.
 *
 * CONTRACT (shared by all layers):
 * - Only `src/format/` knows JSON/XML field names. Every other layer uses these types.
 * - Every model object has `extra`: all fields the format layer did not map are kept
 *   there verbatim and written back unchanged on save (lossless round trip).
 * - Ids are XMind ids (uuid-like strings). New objects get ids from `newId()`.
 * - The model is plain data (no classes, no DOM) so it can be cloned, diffed and tested.
 */

export type Extra = Record<string, unknown>;

export interface Point {
  x: number;
  y: number;
}

/** XMind style properties, keyed by their XMind names (e.g. "fo:font-size", "svg:fill", "shape-class"). */
export type StyleProps = Record<string, string>;

export interface Style {
  id?: string;
  properties: StyleProps;
  extra: Extra;
}

export interface Marker {
  markerId: string; // e.g. "priority-1", "task-half", "smiley-smile"
  extra: Extra;
}

export interface Notes {
  plain?: string;
  /** XMind rich note (realHTML). Kept as HTML string. */
  html?: string;
  extra: Extra;
}

export interface TopicImage {
  /** "xap:resources/<file>" or an external URL. */
  src: string;
  width?: number;
  height?: number;
  align?: string;
  extra: Extra;
}

export interface Numbering {
  /** XMind 27: extension "org.xmind.ui.numbering" content.pattern, e.g. "numeral-arabic". Older: "numberFormat". */
  format?: string;
  /** XMind 27: show parent numbers too ("1.2"). */
  tiered?: boolean;
  prefix?: string;
  suffix?: string;
  depth?: string;
  extra: Extra;
}

/** Text span of a rich-text title (attributedTitle). */
export interface TitleSpan {
  text: string;
  style?: StyleProps;
}

/** Planned task (XMind 25+). Fields beyond these stay in `extra`. */
export interface Task {
  /** XMind 27: extension "org.xmind.ui.task" content.status, e.g. "todo", "done". */
  status?: string;
  progress?: number; // 0..1
  priority?: number;
  start?: string; // ISO date
  due?: string; // ISO date
  extra: Extra;
}

/** Child lists of a topic. Unknown child kinds are kept in `other`. */
export interface TopicChildren {
  attached: Topic[];
  /** Floating topics (only meaningful on the root topic). */
  detached: Topic[];
  callout: Topic[];
  /** Summary topics; linked from `Summary.topicId`. */
  summary: Topic[];
  other: Record<string, Topic[]>;
}

/** Range syntax as in XMind: "(start,end)" child indexes, inclusive. */
export interface IndexRange {
  start: number;
  end: number;
}

export interface Boundary {
  id: string;
  title?: string;
  range: IndexRange | 'master';
  style?: Style;
  extra: Extra;
}

export interface Summary {
  id: string;
  range: IndexRange;
  topicId: string;
  style?: Style;
  extra: Extra;
}

export interface Topic {
  id: string;
  title: string;
  /** Rich title; when present it is the source of truth and `title` is its plain text. */
  titleSpans?: TitleSpan[];
  /** e.g. "org.xmind.ui.map.unbalanced", "org.xmind.ui.logic.right". Undefined = inherit. */
  structureClass?: string;
  children: TopicChildren;
  folded: boolean; // XMind: branch === "folded"
  markers: Marker[];
  labels: string[];
  notes?: Notes;
  /** Web URL, "xmind:#<topicId>" internal link, or "obsidian://..." / vault link. */
  href?: string;
  image?: TopicImage;
  numbering?: Numbering;
  task?: Task;
  customWidth?: number;
  /** Absolute position; set for floating (detached) topics and the root. */
  position?: Point;
  style?: Style;
  boundaries: Boundary[];
  summaries: Summary[];
  extra: Extra;
}

export interface Relationship {
  id: string;
  end1Id: string;
  end2Id: string;
  title?: string;
  /** Bezier control points relative to the ends, as XMind stores them. */
  controlPoints?: { '0'?: Point; '1'?: Point };
  style?: Style;
  extra: Extra;
}

/** Theme block per role: centralTopic, mainTopic, subTopic, floatingTopic, calloutTopic, summaryTopic, boundary, relationship, summary, map, importantTopic, minorTopic, expiredTopic, ... */
export interface Theme {
  id?: string;
  title?: string;
  roles: Record<string, Style>;
  skeletonThemeId?: string;
  colorThemeId?: string;
  extra: Extra;
}

export interface Zone {
  id: string;
  extra: Extra;
}

export interface Sheet {
  id: string;
  title: string;
  rootTopic: Topic;
  relationships: Relationship[];
  theme?: Theme;
  style?: Style;
  zones: Zone[];
  extra: Extra;
}

export type SourceFormat = 'xmind-json' | 'xmind-legacy-xml';

export interface Workbook {
  sheets: Sheet[];
  activeSheetId?: string;
  /** Raw metadata.json (kept, `modifier`/`creator` updated on save). */
  metadata: Extra;
  /** All other ZIP entries (resources/*, Thumbnails/*, cache.json, unknown files) by path. */
  attachments: Map<string, Uint8Array>;
  /** Where it came from. Legacy XML is converted to JSON on save. */
  sourceFormat: SourceFormat;
  /** e.g. "3" from metadata.dataStructureVersion; undefined for ZEN/legacy. */
  dataStructureVersion?: string;
}

export const ROOT_STRUCTURE_DEFAULT = 'org.xmind.ui.map.unbalanced';

let counter = 0;
export function newId(): string {
  const c = typeof window === 'undefined' ? undefined : (window.crypto as Crypto | undefined);
  if (c?.randomUUID) return c.randomUUID();
  counter += 1;
  return `mw-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyChildren(): TopicChildren {
  return { attached: [], detached: [], callout: [], summary: [], other: {} };
}

/**
 * A sheet has a topic theme when its theme styles anything besides the map itself. A theme that holds only the `map`
 * role (a background or branch colours set from the sidebar) keeps XMind's default look for the topics and lines.
 */
export function hasTopicTheme(theme: Theme | undefined): boolean {
  return !!theme && Object.keys(theme.roles).some((k) => k !== 'map');
}

/**
 * A theme without a skeleton: it brings colours only (XMind 27 colour themes such as "Dawn" or "Rainbow"), no shape
 * or line form for the central, main or sub topics. XMind then draws its default skeleton: rounded boxes without a
 * border for main topics, sub-topics as text on an underline, curves from the centre and rounded elbows below.
 */
export function hasSkeleton(theme: Theme | undefined): boolean {
  if (!hasTopicTheme(theme)) return false;
  return ['centralTopic', 'mainTopic', 'subTopic'].some((k) => {
    const p = theme?.roles[k]?.properties;
    return !!p && (isSetValue(p['shape-class']) || isSetValue(p['line-class']));
  });
}

function isSetValue(v: unknown): boolean {
  return typeof v === 'string' && v !== '' && v !== 'inherited';
}

export function createTopic(title: string, partial: Partial<Topic> = {}): Topic {
  return {
    id: newId(),
    title,
    children: emptyChildren(),
    folded: false,
    markers: [],
    labels: [],
    boundaries: [],
    summaries: [],
    extra: {},
    ...partial,
  };
}
