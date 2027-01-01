/**
 * Layout machinery shared by all built-in engines.
 *
 * Two passes, both O(n):
 * 1. `build` measures bottom-up. Every node gets `ext`: how far its whole block (box, children,
 *    callouts, summaries, boundaries) reaches from the node's center (l/r/t/b), and every child gets
 *    its offset (rx, ry) from the parent's center.
 * 2. `place` walks top-down, adds the offsets and writes topics/connectors/boundaries/summaries.
 * Because blocks are described relative to the node center, any structure can nest in any other.
 */
import type { Boundary, Point, Summary, Topic } from '../model/types';
import { type FlowKind, type FlowSpec, type InternalContext, isFlowEngine } from './registry';
import type { ConnectorShape, LayoutContext, LayoutEngine, LayoutResult, Rect, Side, TopicRole } from './types';

interface Ext {
  l: number;
  r: number;
  t: number;
  b: number;
}

interface BBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface SummaryItem {
  summary: Summary;
  node: Node;
  bracket: Point[];
  tip: Point;
  /** Kid index range actually used. */
  ownerId: string;
}

interface BoundaryItem {
  boundary: Boundary;
  rect: Rect; // relative to the owner's center
}

export interface Node {
  topic: Topic;
  role: TopicRole;
  depth: number;
  w: number;
  h: number;
  spec: FlowSpec | undefined;
  external?: LayoutEngine;
  /** Direction relative to the parent. */
  side: Side;
  shape: ConnectorShape;
  ext: Ext;
  /** Drawn as an underline: branch lines end at the bottom edge, not at the middle (see columnOf). */
  underline?: boolean;
  /** Offset of this node's center from its parent's center (set by the parent). */
  rx: number;
  ry: number;
  kids: Node[];
  callouts: Node[];
  sums: SummaryItem[];
  bounds: BoundaryItem[];
  /** Fishbone spine and bone starts, as distance from the head center along the spine (`sign` = direction). */
  fish?: { sign: 1 | -1; end: number; starts: number[] };
  /** Fishbone bone: where each sub-topic's stub leaves the bone, relative to the node's centre. */
  stubs?: Point[];
  /** Brace spine, relative to the node center (brace structures only). */
  spine?: { x: number; y1: number; y2: number };
  link: 'child' | 'callout' | 'summary' | 'floating' | 'root';
  /** Made as wide as the widest topic of its level ("align by level"): the text sits at one edge, not in the middle. */
  stretched?: boolean;
  /** Horizontal timeline axis, from and to the distance right of the head's centre. */
  axis?: { start: number; end: number };
  /** A stop of a horizontal timeline (a child of the head). */
  stop?: boolean;
  /** Head of a sided timeline drawn without a theme: stops close to the axis. */
  plainStops?: boolean;
}

const PAD = 8; // boundary padding
const SUMMARY_GAP = 36; // range bbox -> summary topic
/**
 * Extra parent-to-child distance of brace structures, measured on XMind thumbnails: 84px between the
 * central topic and its main topics, 54px between a main topic and its subtopics (hGap is 40).
 */
const BRACE_EXTRA_ROOT = 44;
const BRACE_EXTRA = 14;
/**
 * Extra distance between a central topic with a logic chart and its main topics: XMind 27 draws about 90px there, a map
 * about 40 (screenshots of Nummerierung, Legende and Standard-Strukturen in content.xmind).
 */
const LOGIC_EXTRA_ROOT = 50;
/**
 * Extra vertical gap between the main topics (children of the central topic); XMind spaces whole
 * branches about 35px wider than siblings inside a branch.
 */
const MAIN_GAP_EXTRA = 28;
const CALLOUT_GAP = 8;

export function flowSpec(e: LayoutEngine): FlowSpec | undefined {
  return isFlowEngine(e) ? e.spec : undefined;
}

function emptyBox(): BBox {
  return { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
}

function addBox(b: BBox, minX: number, maxX: number, minY: number, maxY: number): void {
  if (minX < b.minX) b.minX = minX;
  if (maxX > b.maxX) b.maxX = maxX;
  if (minY < b.minY) b.minY = minY;
  if (maxY > b.maxY) b.maxY = maxY;
}

function kidBox(k: Node, into: BBox): void {
  addBox(into, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
}

function grow(e: Ext, minX: number, maxX: number, minY: number, maxY: number): void {
  e.l = Math.max(e.l, -minX);
  e.r = Math.max(e.r, maxX);
  e.t = Math.max(e.t, -minY);
  e.b = Math.max(e.b, maxY);
}

/** Vertical stack of kids (top to bottom), centered on y=0. Returns total height. */
function stack(kids: Node[], gap: number): number {
  let cursor = 0;
  for (const k of kids) {
    k.ry = cursor + k.ext.t;
    cursor += k.ext.t + k.ext.b + gap;
  }
  const total = kids.length ? cursor - gap : 0;
  for (const k of kids) k.ry -= total / 2;
  return total;
}

export function roleFor(parent: Node): TopicRole {
  return parent.depth === 0 && parent.role === 'central' ? 'main' : 'sub';
}

function resolveSpec(ctx: LayoutContext, topic: Topic, inherited: string): { spec?: FlowSpec; external?: LayoutEngine } {
  const e = ctx.engineFor(topic, inherited);
  const spec = flowSpec(e);
  return spec ? { spec } : { external: e };
}

/** Spec for a child of `parent`; `side` is where the parent's layout puts it. */
function childSpec(ctx: LayoutContext, parent: Node, kid: Topic, side: Side): { spec?: FlowSpec; external?: LayoutEngine } {
  const own = parent.spec as FlowSpec;
  const mapDefault: FlowSpec = { kind: 'logic', dir: side, shape: 'curve' };
  if (own.kind === 'map') {
    const inherited = kid.structureClass ? '' : (ctx.options.structureDefaults?.mainTopic ?? '');
    if (!kid.structureClass && !inherited) return { spec: mapDefault };
    const r = resolveSpec(ctx, kid, inherited);
    const s = r.spec;
    if (!s || s.kind === 'map' || s.kind === 'logic') return r.external ? r : { spec: mapDefault };
    if (s.kind === 'org') return { spec: s };
    return { spec: { ...s, dir: side } }; // tree / brace follow the side they sit on
  }
  // the sheet's default for main topics applies below any central topic, not only a map (XMind 27: logic.right root with a
  // skeleton extension that asks for org-chart.down main topics)
  const mainDefault = ctx.options.structureDefaults?.mainTopic;
  if (!kid.structureClass && mainDefault && parent.depth === 0 && own.kind !== 'timeline') {
    const r = resolveSpec(ctx, kid, mainDefault);
    const s = r.spec;
    if (r.external) return r;
    if (s && s.kind !== 'map') return { spec: s.kind === 'org' ? s : { ...s, dir: s.kind === 'logic' ? own.dir : side } };
  }
  // a stage of a vertical timeline with free stages that names no structure hangs its sub-topics like a tree chart, on the
  // side of the axis it sits on (XMind 27, Strukturen-Test.xmind)
  if (!kid.structureClass && own.kind === 'timeline' && own.free && parent.depth === 0) return { spec: { kind: 'tree', dir: side, shape: 'elbow' } };
  // only the head of an upward or edge-aligned structure is special; the levels below are plain
  // symmetric: the sub-topics of a stage are split between both sides of the axis like a map's (XMind 27, Strukturen-Test-2.xmind)
  if (!kid.structureClass && own.kind === 'timeline' && own.symmetric && parent.depth === 0) return { spec: { kind: 'map', dir: 'right', shape: 'rounded-elbow', order: 'unbalanced', symmetricSplit: true } };
  if (!kid.structureClass) return { spec: own.up ? { ...own, up: false } : own };
  return resolveSpec(ctx, kid, '');
}

/** Callouts and summary topics never use the multi-sided map flow themselves. */
function plainSpec(spec: FlowSpec, side: Side): FlowSpec {
  return spec.kind === 'map' ? { kind: 'logic', dir: side, shape: 'curve' } : spec;
}

function makeNode(
  ctx: LayoutContext,
  topic: Topic,
  role: TopicRole,
  depth: number,
  r: { spec?: FlowSpec; external?: LayoutEngine },
  side: Side,
  link: Node['link'],
): Node {
  const own = ctx.measure(topic, role);
  // an engine of its own lays out a whole block under this topic: reserve its size
  const block = r.external?.size?.(ctx, topic, role);
  let stretched = false;
  let w = block ? block.width : own.width;
  const h = block ? block.height : own.height;
  // "align by level": the topics of one level and side are as wide as the widest of them
  const ictx = ctx as Partial<InternalContext>;
  if (!block && link === 'child' && (role === 'main' || role === 'sub') && ictx.levelSeen) {
    const key = `${depth}|${side}`;
    ictx.levelSeen.set(key, Math.max(ictx.levelSeen.get(key) ?? 0, own.width));
    const fixed = ictx.levelFixed?.get(key);
    if (fixed !== undefined) w = Math.max(w, fixed);
    stretched = w > own.width + 0.5;
  }
  const below = block ? 0 : (own.below ?? 0);
  const node: Node = {
    topic,
    role,
    depth,
    w,
    h,
    spec: r.spec,
    side,
    shape: r.spec?.shape ?? 'straight',
    ext: { l: w / 2, r: w / 2, t: h / 2, b: h / 2 + below },
    ...(own.underline && !block && { underline: true }),
    rx: 0,
    ry: 0,
    kids: [],
    callouts: [],
    sums: [],
    bounds: [],
    link,
  };
  if (r.external) node.external = r.external;
  if (stretched) node.stretched = true;
  return node;
}

function sideOfMapKid(order: NonNullable<FlowSpec['order']>, i: number, n: number, rightNumber: number | undefined): 'left' | 'right' {
  switch (order) {
    case 'balanced':
      return i % 2 === 0 ? 'right' : 'left';
    case 'unbalanced':
      return i < (rightNumber ?? Math.ceil(n / 2)) ? 'right' : 'left';
    default:
      return i < Math.ceil(n / 2) ? 'right' : 'left';
  }
}

/**
 * Clockwise and anticlockwise maps fill the right side first and the rest goes to the left; the split depends on the
 * heights of the branches (a tall branch keeps the right side short). Returns how many topics go right.
 */
function balancedSplit(ctx: LayoutContext, topic: Topic, kidRole: TopicRole, depth: number, node: Node): number {
  const attached = topic.children.attached;
  const gap = siblingGap(node, ctx.options.vGap);
  const heights = attached.map((k) => {
    const n = build(ctx, k, kidRole, depth + 1, childSpec(ctx, node, k, 'right'), 'right', 'child');
    return n.ext.t + n.ext.b;
  });
  return xmindSplit(heights, gap);
}

/**
 * XMind's own split (its layout function for map structures without a stored `right-number`): the branches are dealt
 * out from both ends, the side with the smaller sum so far takes the next one, from the top for the right side and from
 * the bottom for the left. If the first two branches are both small (under 180 * (ln(n) + 1) px) at least two stay on
 * the right. Branches of one boundary or summary stay together in XMind; that part is not modelled here.
 */
export function xmindSplit(heights: readonly number[], gap: number): number {
  const len = heights.length;
  if (len < 1) return 0;
  if (len === 1) return 1;
  let n = 0;
  let l = len;
  let a = 0;
  let right = 0;
  let left = 0;
  let count = 0;
  while (n < l) {
    const h = heights[a] as number;
    if (a === l) {
      if (left > 0) left += gap;
      left += h;
    } else {
      if (right > 0) right += gap;
      right += h;
      count += 1;
    }
    if (right > left) a = --l;
    else a = ++n;
  }
  const small = (h: number): boolean => h < 180 * (Math.log(len) + 1);
  return small(heights[0] as number) && small(heights[1] as number) ? Math.max(count, 2) : count;
}

/** Reads `right-number` from the unbalanced-map extension (kept in `topic.extra.extensions`). */
export function rightNumber(topic: Topic): number | undefined {
  const exts = topic.extra['extensions'];
  if (!Array.isArray(exts)) return undefined;
  for (const x of exts as Array<{ provider?: string; content?: unknown }>) {
    if (x?.provider !== 'org.xmind.ui.map.unbalanced' || !Array.isArray(x.content)) continue;
    for (const c of x.content as Array<{ name?: string; content?: unknown }>) {
      if (c?.name === 'right-number') {
        const n = Number(c.content);
        if (Number.isFinite(n) && n >= 0) return Math.floor(n);
      }
    }
  }
  return undefined;
}

/**
 * Sub-topics a stage of a symmetric timeline sends to the left (XMind 27 screenshots: 1 and 2 sub-topics all right,
 * 3 -> 1, 4 -> 2, 5 -> 2, 6 -> 3 left): half of them, rounded down, from three on.
 */
export function symmetricLeft(n: number): number {
  return n <= 2 ? 0 : Math.floor(n / 2);
}

/** Builds (measures) the subtree of `topic`. */
export function build(
  ctx: LayoutContext,
  topic: Topic,
  role: TopicRole,
  depth: number,
  r: { spec?: FlowSpec; external?: LayoutEngine },
  side: Side,
  link: Node['link'],
): Node {
  const node = makeNode(ctx, topic, role, depth, r, side, link);
  const spec = node.spec;
  if (!spec) return node; // external engine: only the box is known, it lays out its own children
  const expanded = depth === 0 || !topic.folded;
  if (!expanded) return node;

  const { hGap, vGap } = ctx.options;
  const attached = topic.children.attached;
  const kidRole = roleFor(node);
  let sdir: Side = spec.dir;
  const sideKids = new Map<Side, Node[]>();

  if (spec.kind === 'map') {
    const order = spec.order ?? 'unbalanced';
    const rn = rightNumber(topic);
    const right: Node[] = [];
    const left: Node[] = [];
    // without a stored `right-number` an unbalanced map splits by height like a clockwise one (Strukturen-Test.xmind, 5 topics: 2 right, 3 left)
    const split = spec.symmetricSplit ? attached.length - symmetricLeft(attached.length) : order === 'clockwise' || order === 'anticlockwise' || (order === 'unbalanced' && rn === undefined) ? balancedSplit(ctx, topic, kidRole, depth, node) : undefined;
    attached.forEach((k, i) => {
      const s = split !== undefined ? (i < split ? 'right' : 'left') : sideOfMapKid(order, i, attached.length, rn);
      const kid = build(ctx, k, kidRole, depth + 1, childSpec(ctx, node, k, s), s, 'child');
      node.kids.push(kid);
      (s === 'right' ? right : left).push(kid);
    });
    // visual order (top -> bottom) per side
    if (order === 'anticlockwise') right.reverse();
    // the left side is filled from the bottom up (Mediation.xmind and Zeitmanagement.xmind: unbalanced and clockwise)
    if (order === 'clockwise' || order === 'unbalanced') left.reverse();
    columnOf(node, right, 'right', hGap, siblingGap(node, vGap));
    columnOf(node, left, 'left', hGap, siblingGap(node, vGap));
    sideKids.set('right', right);
    sideKids.set('left', left);
    sdir = right.length >= left.length ? 'right' : 'left';
  } else {
    // the items of a timeline are built with the side of their head (a floating head can be on the left): their own children hang there
    const kidSide: Side = spec.kind === 'timeline' ? (node.side === 'left' ? 'left' : 'right') : spec.dir;
    const free = spec.kind === 'timeline' && spec.free === true && isHead(node);
    // the sub-topics of the stages of a vertical timeline hang on alternating sides of the axis (GRAP.xmind)
    const through = spec.kind === 'timeline' && !spec.free && isHead(node) && node.link !== 'floating' && node.depth === 0;
    attached.forEach((k, i) => {
      const s: Side = spec.symmetric && through ? 'right' : free || through ? (i % 2 === 0 ? 'right' : 'left') : kidSide;
      node.kids.push(build(ctx, k, kidRole, depth + 1, childSpec(ctx, node, k, s), s, 'child'));
    });
    sideKids.set(spec.dir, node.kids);
    switch (spec.kind) {
      case 'logic':
        columnOf(node, node.kids, spec.dir, hGap + (depth === 0 && role === 'central' ? LOGIC_EXTRA_ROOT : 0), siblingGap(node, vGap));
        break;
      case 'brace': {
        const braceGap = hGap + (depth === 0 ? BRACE_EXTRA_ROOT : BRACE_EXTRA);
        const before = { t: node.ext.t, b: node.ext.b };
        columnOf(node, node.kids, spec.dir, braceGap, siblingGap(node, vGap));
        centreOnEnds(node, before);
        braceSpine(node, spec.dir, braceGap);
        break;
      }
      case 'tree':
        treeOf(node, spec.dir, hGap, siblingGap(node, vGap));
        break;
      case 'org':
        orgOf(node, spec.dir, hGap + (depth === 0 ? ((ctx as Partial<InternalContext>).orgRootGap ?? 0) : 0), siblingGap(node, vGap));
        break;
      case 'fishbone':
        // only the head gets bones; deeper topics hang their children beside them as a column
        if (isHead(node)) fishboneOf(ctx, node, vGap, (ctx as Partial<InternalContext>).freeArcs === true);
        else columnOf(node, node.kids, spec.dir, hGap, vGap);
        break;
      case 'timelineH':
        // the head places the stops and the first level beyond them; deeper topics hang beside their parent
        if (isHead(node)) timelineHOf(node, (ctx as Partial<InternalContext>).freeArcs === true);
        else if (!node.stop) columnOf(node, node.kids, 'right', hGap, vGap);
        break;
      case 'timeline':
        if (isHead(node)) (spec.free ? () => timelineFreeOf(node, (ctx as Partial<InternalContext>).freeArcs === true) : () => timelineOf(node, (ctx as Partial<InternalContext>).freeArcs === true))();
        else columnOf(node, node.kids, node.side === 'left' ? 'left' : 'right', hGap, vGap);
        break;
    }
  }

  // callouts: stacked above the topic, aligned with its outer edge. shortcut: may touch a wide
  // neighbouring branch; upgrade when callouts need real collision handling.
  if (topic.children.callout.length) {
    // the bubble sits above the whole branch (XMind: a callout clears the sub-topics that reach above its topic)
    let cursor = -Math.max(node.h / 2, node.ext.t) - CALLOUT_GAP;
    const dirSign = spec.dir === 'left' ? -1 : 1;
    // XMind shows one callout per topic (the first)
    for (const c of topic.children.callout.slice(0, 1)) {
      const cn = build(ctx, c, 'callout', depth + 1, { spec: plainSpec(spec, spec.dir) }, spec.dir, 'callout');
      cn.ry = cursor - cn.ext.b;
      cn.rx = dirSign > 0 ? -node.w / 2 + cn.ext.l : node.w / 2 - cn.ext.r;
      cursor -= cn.ext.t + cn.ext.b + CALLOUT_GAP;
      node.callouts.push(cn);
      grow(node.ext, cn.rx - cn.ext.l, cn.rx + cn.ext.r, cn.ry - cn.ext.t, cn.ry + cn.ext.b);
    }
  }

  summariesOf(ctx, node, sideKids, sdir);
  boundariesOf(node);
  return node;
}

/**
 * The topic a fishbone or timeline starts at: the central topic, a floating topic, or a branch that names such a
 * structure itself (Organisation.xmind: departments of an org chart that are vertical timelines).
 */
function isHead(node: Node): boolean {
  if (node.link === 'root' || node.depth === 0 || node.link === 'floating') return true;
  const k = node.spec?.kind;
  return node.topic.structureClass !== undefined && (k === 'timeline' || k === 'timelineH' || k === 'fishbone');
}

function siblingGap(node: Node, vGap: number): number {
  return node.role === 'central' && node.depth === 0 ? vGap + MAIN_GAP_EXTRA : vGap;
}

/** Places `list` as one vertical column on `dir` side of the node. */
function columnOf(node: Node, list: Node[], dir: Side, gap: number, vGap: number): void {
  if (!list.length) return;
  const H = stack(list, vGap);
  // XMind centres the points where the branch lines end on the parent: an underlined topic's line ends at the bottom of its
  // box, so the column moves up by half the box height of the outermost children (1 child: its underline is level with the parent's middle)
  // An underlined parent sends its lines from the end of its own underline (its bottom edge), so the children are centred on that point:
  // a chain of underlined topics with one child each runs along one level line (XMind 27, "Pfeilspitzen groß").
  const lift = ((list[0]!.underline ? list[0]!.h : 0) + (list[list.length - 1]!.underline ? list[list.length - 1]!.h : 0)) / 4 - (node.underline && list.every((k) => k.underline) ? node.h / 2 : 0);
  for (const k of list) k.ry -= lift;
  let far = 0;
  for (const k of list) {
    if (dir === 'right') {
      k.rx = node.w / 2 + gap + k.ext.l;
      far = Math.max(far, k.rx + k.ext.r);
    } else {
      k.rx = -(node.w / 2 + gap + k.ext.r);
      far = Math.max(far, -k.rx + k.ext.l);
    }
  }
  if (dir === 'right') node.ext.r = Math.max(node.ext.r, far);
  else node.ext.l = Math.max(node.ext.l, far);
  node.ext.t = Math.max(node.ext.t, H / 2 + lift);
  node.ext.b = Math.max(node.ext.b, H / 2 - lift);
}

/**
 * XMind 27 puts the parent of a brace level with the middle between its first and last child (brace.right in
 * structures.xmind: Haupt 1 at 147, Haupt 5 at 527, centre at 337), not in the middle of the whole column.
 */
function centreOnEnds(node: Node, before: { t: number; b: number }): void {
  if (!node.kids.length) return;
  const shift = -((node.kids[0] as Node).ry + (node.kids[node.kids.length - 1] as Node).ry) / 2;
  let t = before.t;
  let b = before.b;
  for (const k of node.kids) {
    k.ry += shift;
    t = Math.max(t, -(k.ry - k.ext.t));
    b = Math.max(b, k.ry + k.ext.b);
  }
  node.ext.t = t;
  node.ext.b = b;
}

/** Brace spine halfway between parent and children, from the first to the last child's centre (as XMind). */
function braceSpine(node: Node, dir: Side, gap: number): void {
  if (!node.kids.length) return;
  const sign = dir === 'left' ? -1 : 1;
  const bb = emptyBox();
  for (const k of node.kids) addBox(bb, 0, 0, k.ry, k.ry);
  // a single child gets a brace as high as its box (Raumschiff.xmind), at least 20px
  const mid = (bb.minY + bb.maxY) / 2;
  const half = Math.max(10, (bb.maxY - bb.minY) / 2, node.kids.length === 1 ? (node.kids[0] as Node).h / 2 : 0);
  node.spine = { x: sign * (node.w / 2 + gap / 2), y1: mid - half, y2: mid + half };
}

/** Children below the parent, indented, one per row. */
const EDGE_TRUNK_GAP = 47;

function treeOf(node: Node, dir: Side, hGap: number, vGap: number): void {
  if (!node.kids.length) return;
  const edge = node.spec?.edge === true;
  const up = node.spec?.up === true;
  // aligned to the branch: the head's trunk runs along its edge, the trunk of a branch down its middle (XMind 27 screenshot)
  const indent = edge ? (node.depth === 0 ? EDGE_TRUNK_GAP : node.w / 2) : Math.max(12, hGap / 2);
  let cursor = node.h / 2 + vGap;
  for (const k of node.kids) {
    // upwards: the first branch is nearest the head and the rest are stacked above it
    k.ry = up ? -(cursor + k.ext.b) : cursor + k.ext.t;
    cursor += k.ext.t + k.ext.b + vGap;
    if (dir === 'left') {
      k.rx = node.w / 2 - indent - k.ext.r;
    } else {
      k.rx = -node.w / 2 + indent + k.ext.l;
    }
    node.ext.r = Math.max(node.ext.r, k.rx + k.ext.r);
    node.ext.l = Math.max(node.ext.l, -k.rx + k.ext.l);
  }
  if (up) node.ext.t = Math.max(node.ext.t, cursor - vGap);
  else node.ext.b = Math.max(node.ext.b, cursor - vGap);
}

/**
 * Fishbone, measured on an XMind screenshot of Fisch.xmind: a spine leaves the head sideways, main topics alternate
 * above and below it (first one above), each on a slanted bone. Bones start 100px from the head and 35px apart;
 * topics on the same side keep 34px between them. The bone ends at the topic's middle, on the edge facing the spine.
 */
const FISH_FIRST = 100;
const FISH_STEP = 35;
const FISH_GAP = 34;
const FISH_SLANT = 0.55; // horizontal run of a bone per px of height (about 60 degrees)

/**
 * Sub-topics of a bone hang on the bone itself (XMind 27, Strukturen-Test.xmind and Versäumte Deadline.xmind): short
 * horizontal stubs leave the slanted bone and point away from the head. The first sub-topic is the one nearest the
 * main topic, 80px below its edge, the last one 73px from the spine; the bone is as long as that needs.
 */
const BONE_FIRST_STUB = 80;
const BONE_LAST_STUB = 73;
const BONE_STUB = 40;
const BONE_EMPTY = 73;
/**
 * Without a theme XMind 27 draws a tighter fishbone (XMind 27 screenshot of fishbone.leftHeaded in structures.xmind): the first bone
 * leaves the spine about 55px from the head, the first stub sits 50px below the main topic, the last 55px above the
 * spine, and the sub-topics are about 5px closer together.
 */
const PLAIN_FISH = { first: 55, firstStub: 50, lastStub: 55, tighter: 5 };

function fishboneOf(ctx: LayoutContext, node: Node, vGap0: number, plain = false): void {
  if (!node.kids.length) return;
  const vGap = plain ? Math.max(0, vGap0 - PLAIN_FISH.tighter) : vGap0;
  const FIRST = plain ? PLAIN_FISH.first : FISH_FIRST;
  const FIRST_STUB = plain ? PLAIN_FISH.firstStub : BONE_FIRST_STUB;
  const LAST_STUB = plain ? PLAIN_FISH.lastStub : BONE_LAST_STUB;
  const sign: 1 | -1 = node.spec?.dir === 'right' ? 1 : -1;
  const empty = Math.max(BONE_EMPTY, node.h / 2 + 17);
  const starts: number[] = [];
  const far: number[] = [];
  let end = node.w / 2;
  node.kids.forEach((k, i) => {
    const up = i % 2 === 0;
    k.side = up ? 'up' : 'down';
    const subs = k.kids;
    // distance of each sub-topic's stub from the spine, nearest the main topic first
    let span = 0;
    subs.forEach((c, j) => {
      if (j) span += (subs[j - 1] as Node).ext.b + c.ext.t + vGap;
    });
    const L = subs.length ? FIRST_STUB + span + LAST_STUB : empty; // bone length (spine to the main topic's edge)
    const calloutTop = Math.max(k.h / 2, ...k.callouts.map((c) => -(c.ry - c.ext.t)));
    const calloutBottom = Math.max(k.h / 2, ...k.callouts.map((c) => c.ry + c.ext.b));
    k.ry = up ? -(L + calloutBottom) : L + calloutTop;
    // rebuild the extent: the box and its callouts, then the sub-topics as they are placed below
    k.ext = { l: k.w / 2, r: k.w / 2, t: k.h / 2, b: k.h / 2 };
    for (const c of k.callouts) grow(k.ext, c.rx - c.ext.l, c.rx + c.ext.r, c.ry - c.ext.t, c.ry + c.ext.b);
    let d = L - FIRST_STUB;
    const reach: number[] = [];
    k.stubs = [];
    subs.forEach((c, j) => {
      if (j) d -= (subs[j - 1] as Node).ext.b + c.ext.t + vGap;
      const y = up ? -d : d;
      const dx = FISH_SLANT * (d - L); // the bone's x at this height, relative to the main topic's centre (towards the head)
      c.side = sign < 0 ? 'left' : 'right';
      c.rx = sign * (dx + BONE_STUB + c.w / 2);
      // XMind draws the stub and the sub-topic's underline as one line: the topic sits on the stub, not centred on it
      k.stubs?.push({ x: sign * dx, y: y - k.ry });
      c.ry = y - k.ry - c.h / 2;
      reach.push(FISH_SLANT * d + BONE_STUB + c.w / 2 + (sign < 0 ? c.ext.l : c.ext.r));
      grow(k.ext, c.rx - c.ext.l, c.rx + c.ext.r, c.ry - c.ext.t, c.ry + c.ext.b);
    });
    // summaries and boundaries were measured on the old positions
    k.sums = [];
    k.bounds = [];
    if (k.spec) summariesOf(ctx, k, new Map([[k.spec.dir, k.kids]]), k.spec.dir);
    boundariesOf(k);
    const farExt = sign < 0 ? k.ext.l : k.ext.r;
    let u = i === 0 ? node.w / 2 + FIRST : (starts[i - 1] as number) + FISH_STEP;
    if (i >= 2) {
      u = Math.max(u, (far[i - 2] as number) + FISH_GAP + k.w / 2 - FISH_SLANT * L);
      // the sub-topics of the bone before the previous one on this side must clear this bone at their own height
      u = Math.max(u, (far[i - 2] as number) + FISH_GAP);
    }
    const c = u + FISH_SLANT * L;
    starts.push(u);
    const reachAbs = reach.length ? Math.max(...reach) + u : 0;
    far.push(Math.max(c + k.w / 2, reachAbs));
    end = Math.max(end, c + farExt);
    k.rx = sign * c;
    grow(node.ext, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
  });
  node.fish = { sign, end, starts };
  grow(node.ext, sign * end, sign * end, 0, 0);
}

/**
 * Vertical timeline ("through"), measured on an XMind screenshot of Fisch.xmind: the main topics hang in one column
 * below the central topic, centred under it, 100px apart, joined by one line through all of them.
 */
const TIMELINE_GAP = 100;

function timelineOf(node: Node, plain = false): void {
  const up = node.spec?.up === true;
  let cursor = node.h / 2 + TIMELINE_GAP + (plain ? PLAIN_FIRST_GAP : 0);
  node.kids.forEach((k, i) => {
    // without a theme XMind 27 centres the sub-topics on the stage; with one the first sits on the stage's row
    if (!plain) alignFirstKid(k);
    k.side = 'down';
    k.rx = 0;
    // without a theme the first stage keeps its distance from the head by its own box; its sub-topics may reach toward the head (XMind 27)
    const near = plain && i === 0 ? k.h / 2 : null;
    // upwards: the first stage is nearest the head, at the bottom; a stage's own sub-topics still read downwards
    k.ry = up ? -(cursor + (near ?? k.ext.b)) : cursor + (near ?? k.ext.t);
    cursor = up ? -k.ry + k.ext.t + TIMELINE_GAP : k.ry + k.ext.b + TIMELINE_GAP;
    grow(node.ext, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
  });
}

/** Extra distance of the first stage from the head when drawn without a theme (XMind 27: 110px edge to edge instead of 100). */
const PLAIN_FIRST_GAP = 10;

/** XMind puts the first sub-topic of a stage on the stage's own row; the rest of its subtree hangs below. */
function alignFirstKid(k: Node): void {
  const first = k.kids[0];
  if (!first || first.ry === 0 || k.spec?.kind === 'tree' || k.spec?.kind === 'map') return; // a tree chart hangs its sub-topics below the stage
  const dy = first.ry;
  for (const g of k.kids) g.ry -= dy;
  k.ext = { l: k.w / 2, r: k.w / 2, t: k.h / 2, b: k.h / 2 };
  for (const g of k.kids) grow(k.ext, g.rx - g.ext.l, g.rx + g.ext.r, g.ry - g.ext.t, g.ry + g.ext.b);
  for (const c of k.callouts) grow(k.ext, c.rx - c.ext.l, c.rx + c.ext.r, c.ry - c.ext.t, c.ry + c.ext.b);
}

const FREE_AXIS_GAP = 16;
const FREE_BLOCK_GAP = 15;
const FREE_STEP = 1.3;
/** How far from a stage the arc of its line starts on the axis (XMind 27 screenshot of timeline.vertical.btt: about 25px of radius). Without a theme the stages sit that far from the axis. */
const FREE_ARC = 50;

/**
 * Vertical timeline with free stages (Englisch Sprechfertigkeit.xmind, measured on its XMind screenshot): the stages
 * alternate right/left of the axis, 16px from it; each side is stacked on its own with about 15px between blocks.
 */
function timelineFreeOf(node: Node, arcs: boolean): void {
  const up = node.spec?.up === true;
  const start = node.h / 2 + FREE_BLOCK_GAP;
  const cursor = { right: start, left: start };
  let prevY = up ? Infinity : -Infinity;
  for (const k of node.kids) {
    alignFirstKid(k);
    const right = k.side !== 'left';
    const c = right ? 'right' : 'left';
    // the stages keep their order along the axis: each is at least 1.3 stage heights beyond the previous one
    // (upwards: the first stage is nearest the head, at the bottom; a stage's own sub-topics hang below it)
    k.ry = up ? Math.min(-(cursor[c] + k.ext.b), prevY - k.h * FREE_STEP) : Math.max(cursor[c] + k.ext.t, prevY + k.h * FREE_STEP);
    prevY = k.ry;
    cursor[c] = up ? -k.ry + k.ext.t + FREE_BLOCK_GAP : k.ry + k.ext.b + FREE_BLOCK_GAP;
    const gap = arcs ? FREE_ARC : FREE_AXIS_GAP;
    k.rx = right ? gap + k.ext.l : -(gap + k.ext.r);
    grow(node.ext, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
  }
}

/**
 * Horizontal timeline with the stops on both sides of the axis, measured on the thumbnail of Eis herstellen.xmind
 * (scale 0.87, sizes here are in real px): the axis starts 19px inside the head's right edge (the head's text is left-aligned in a wider box), the first stop is 147px along
 * it, stops alternate above and below (first one above) and are at least 159px apart; stops on one side keep 10px
 * between their widest parts. A stop sits 80px from the axis. Its children hang beyond it on the same side, their
 * left edge 56px right of the stop's centre and 54px from it. The axis ends 148px after the last stop.
 */
const TH_AXIS_GAP = -19;
const TH_FIRST = 147;
const TH_STEP = 159;
const TH_SAME_GAP = 10;
const TH_FROM_AXIS = 80;
const TH_CHILD_DX = 56;
const TH_CHILD_GAP = 54;
const TH_TAIL = 148;
/** Length of the arrow that points from the axis to a stop. */
export const TH_ARROW = 40;

/** Stops on the axis (timeline.horizontal), measured on an XMind 27 screenshot: 98px from the head, 100px between stops. */
const TA_GAP = 100;
const TA_CHILD_FROM_STOP = 24;
const TA_CHILD_GAP = 11;

function timelineOnAxisOf(node: Node): void {
  let x = node.w / 2;
  const reach = { up: -Infinity, down: -Infinity };
  node.kids.forEach((k, i) => {
    const up = i % 2 === 0;
    k.side = up ? 'up' : 'down';
    k.stop = true;
    let cursor = k.h / 2 + TA_CHILD_FROM_STOP;
    for (const c of up ? [...k.kids].reverse() : k.kids) {
      c.side = k.side;
      c.rx = 6 + c.w / 2;
      c.ry = up ? -(cursor + c.ext.b) : cursor + c.ext.t;
      cursor += c.ext.t + c.ext.b + TA_CHILD_GAP;
      grow(k.ext, c.rx - c.ext.l, c.rx + c.ext.r, c.ry - c.ext.t, c.ry + c.ext.b);
    }
    // the stops keep 100px between their boxes (children do not push them apart), but the children of two stops on
    // one side must not touch
    k.rx = Math.max(x + TA_GAP - 2 + k.w / 2, reach[k.side] + TH_SAME_GAP + k.ext.l);
    reach[k.side] = k.rx + k.ext.r;
    k.ry = 0;
    x = k.rx + k.w / 2;
    grow(node.ext, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
  });
  node.axis = { start: node.w / 2, end: (node.kids[node.kids.length - 1] as Node).rx };
}

/** Without a theme XMind 27 puts the stops of a sided timeline this close to the axis, joined by a short stub with a dot (no arrow). */
const TH_PLAIN_FROM_AXIS = 15;
/**
 * Without a theme XMind 27 also stacks the sub-topics of a stop tightly (structures-xmind27.xmind, timeline.sided.horizontal.rtl,
 * scaled to our sizes): the nearest underline about 25px from the stop's edge, the next ones 3px apart (box to box).
 */
const TH_PLAIN_CHILD_FIRST = 25;
const TH_PLAIN_CHILD_GAP = 3;

function timelineHOf(node: Node, plain = false): void {
  if (!node.kids.length) return;
  if (node.spec?.onAxis) return timelineOnAxisOf(node);
  node.plainStops = plain;
  const start = node.w / 2 + TH_AXIS_GAP;
  const reach = { up: -Infinity, down: -Infinity };
  let prev = start + TH_FIRST - TH_STEP;
  let end = start;
  node.kids.forEach((k, i) => {
    const up = i % 2 === 0;
    k.side = up ? 'up' : 'down';
    k.stop = true;
    let cursor = k.h / 2 + (plain ? TH_PLAIN_CHILD_FIRST : TH_CHILD_GAP);
    // above the axis the first child is the top one (Strukturen-Test.xmind), so the stack grows outward from the last one
    for (const c of up ? [...k.kids].reverse() : k.kids) {
      c.side = k.side;
      c.rx = TH_CHILD_DX + c.w / 2;
      c.ry = up ? -(cursor + c.ext.b) : cursor + c.ext.t;
      cursor += c.ext.t + c.ext.b + (plain ? TH_PLAIN_CHILD_GAP : TH_CHILD_GAP / 2);
      grow(k.ext, c.rx - c.ext.l, c.rx + c.ext.r, c.ry - c.ext.t, c.ry + c.ext.b);
    }
    const x = Math.max(prev + TH_STEP, reach[k.side] + k.ext.l + TH_SAME_GAP);
    reach[k.side] = x + k.ext.r;
    prev = x;
    k.rx = x;
    const away = plain ? TH_PLAIN_FROM_AXIS + k.h / 2 : TH_FROM_AXIS + k.h / 2;
    k.ry = up ? -away : away;
    end = Math.max(end, x + TH_TAIL);
    grow(node.ext, k.rx - k.ext.l, k.rx + k.ext.r, k.ry - k.ext.t, k.ry + k.ext.b);
  });
  node.axis = { start, end };
  grow(node.ext, end, end, 0, 0);
}

/** Children in a row below (down) or above (up) the parent. */
function orgOf(node: Node, dir: Side, hGap: number, vGap: number): void {
  if (!node.kids.length) return;
  const up = dir === 'up';
  let total = 0;
  for (const k of node.kids) total += k.ext.l + k.ext.r + vGap;
  total -= vGap;
  let cursor = -total / 2;
  for (const k of node.kids) {
    k.rx = cursor + k.ext.l;
    cursor += k.ext.l + k.ext.r + vGap;
    if (up) {
      k.ry = -(node.h / 2 + hGap + k.ext.b);
      node.ext.t = Math.max(node.ext.t, -k.ry + k.ext.t);
    } else {
      k.ry = node.h / 2 + hGap + k.ext.t;
      node.ext.b = Math.max(node.ext.b, k.ry + k.ext.b);
    }
  }
  node.ext.l = Math.max(node.ext.l, total / 2);
  node.ext.r = Math.max(node.ext.r, total / 2);
}

function summariesOf(ctx: LayoutContext, node: Node, sideKids: Map<Side, Node[]>, sdir: Side): void {
  const topic = node.topic;
  for (const s of topic.summaries) {
    const st = topic.children.summary.find((t) => t.id === s.topicId);
    const n = node.kids.length;
    const start = Math.max(0, s.range.start);
    const end = Math.min(n - 1, s.range.end);
    if (!st || start > end) continue;
    const inRange = new Set(node.kids.slice(start, end + 1));
    const side = sdir;
    const group = (sideKids.get(side) ?? node.kids).filter((k) => inRange.has(k));
    if (!group.length) continue;
    const bb = emptyBox();
    for (const k of group) kidBox(k, bb);
    const sn = build(ctx, st, 'summary', node.depth + 1, { spec: plainSpec(node.spec as FlowSpec, side) }, side, 'summary');
    const midX = (bb.minX + bb.maxX) / 2;
    const midY = (bb.minY + bb.maxY) / 2;
    let bracket: Point[];
    let tip: Point;
    switch (side) {
      case 'right': {
        const x0 = bb.maxX + 6, x1 = bb.maxX + 14;
        bracket = [{ x: x0, y: bb.minY }, { x: x1, y: bb.minY }, { x: x1, y: bb.maxY }, { x: x0, y: bb.maxY }];
        tip = { x: x1, y: midY };
        sn.rx = bb.maxX + SUMMARY_GAP + sn.ext.l;
        sn.ry = midY;
        break;
      }
      case 'left': {
        const x0 = bb.minX - 6, x1 = bb.minX - 14;
        bracket = [{ x: x0, y: bb.minY }, { x: x1, y: bb.minY }, { x: x1, y: bb.maxY }, { x: x0, y: bb.maxY }];
        tip = { x: x1, y: midY };
        sn.rx = bb.minX - SUMMARY_GAP - sn.ext.r;
        sn.ry = midY;
        break;
      }
      case 'down': {
        const y0 = bb.maxY + 6, y1 = bb.maxY + 14;
        bracket = [{ x: bb.minX, y: y0 }, { x: bb.minX, y: y1 }, { x: bb.maxX, y: y1 }, { x: bb.maxX, y: y0 }];
        tip = { x: midX, y: y1 };
        sn.rx = midX;
        sn.ry = bb.maxY + SUMMARY_GAP + sn.ext.t;
        break;
      }
      case 'up': {
        const y0 = bb.minY - 6, y1 = bb.minY - 14;
        bracket = [{ x: bb.minX, y: y0 }, { x: bb.minX, y: y1 }, { x: bb.maxX, y: y1 }, { x: bb.maxX, y: y0 }];
        tip = { x: midX, y: y1 };
        sn.rx = midX;
        sn.ry = bb.minY - SUMMARY_GAP - sn.ext.b;
        break;
      }
    }
    node.sums.push({ summary: s, node: sn, bracket, tip, ownerId: topic.id });
    for (const p of bracket) grow(node.ext, p.x, p.x, p.y, p.y);
    grow(node.ext, sn.rx - sn.ext.l, sn.rx + sn.ext.r, sn.ry - sn.ext.t, sn.ry + sn.ext.b);
  }
}

/**
 * Height of a boundary's title tab, estimated without measuring text (a letter is about 0.6 of the 12px size). The
 * renderer wraps the title to the boundary width less 36px.
 */
export function boundaryTabHeight(title: string | undefined, boundaryWidth: number): number {
  if (!title) return 0;
  const perLine = Math.max(1, Math.floor((boundaryWidth - 36) / 7.2));
  const lines = title.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return lines * 15 + 6;
}

function boundariesOf(node: Node): void {
  for (const b of node.topic.boundaries) {
    let minX: number, maxX: number, minY: number, maxY: number;
    if (b.range === 'master') {
      minX = -node.ext.l; maxX = node.ext.r; minY = -node.ext.t; maxY = node.ext.b;
    } else {
      const n = node.kids.length;
      const start = Math.max(0, b.range.start);
      const end = Math.min(n - 1, b.range.end);
      if (start > end) continue;
      const bb = emptyBox();
      for (const k of node.kids.slice(start, end + 1)) kidBox(k, bb);
      ({ minX, maxX, minY, maxY } = bb);
    }
    minX -= PAD; maxX += PAD; minY -= PAD; maxY += PAD;
    node.bounds.push({ boundary: b, rect: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } });
    // the title tab sits above the boundary and wraps to its width (renderer: 12px text, 1.25 line height): keep room for it
    grow(node.ext, minX, maxX, minY - boundaryTabHeight(b.title, maxX - minX), maxY);
  }
}

// ---------------------------------------------------------------- pass 2

function rectOf(n: Node, cx: number, cy: number): Rect {
  return { x: cx - n.w / 2, y: cy - n.h / 2, width: n.w, height: n.h };
}

function elbow(s: Point, e: Point, vertical: boolean): Point[] {
  if (vertical) {
    const my = (s.y + e.y) / 2;
    return [s, { x: s.x, y: my }, { x: e.x, y: my }, e];
  }
  const mx = (s.x + e.x) / 2;
  return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e];
}

/**
 * Start of a branch of the central topic: where the line from the topic's center to the child leaves its border.
 * Gives every branch its own start point (XMind does the same) and the direction to leave in.
 */
function fanStart(pr: Rect, target: Point): { s: Point; tangent: Point } {
  const cx = pr.x + pr.width / 2;
  const cy = pr.y + pr.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  const sx = dx === 0 ? Infinity : pr.width / 2 / Math.abs(dx);
  const sy = dy === 0 ? Infinity : pr.height / 2 / Math.abs(dy);
  const k = Math.min(sx, sy);
  const s = { x: cx + dx * k, y: cy + dy * k };
  const onSide = sx <= sy;
  return { s, tangent: onSide ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) } };
}

function linkPoints(parent: Node, pr: Rect, kid: Node, kr: Rect, hGap: number): { points: Point[]; tangent?: Point } {
  const kind: FlowKind = parent.spec?.kind ?? 'logic';
  const shape = kid.shape;
  const pcx = pr.x + pr.width / 2, pcy = pr.y + pr.height / 2;
  const kcx = kr.x + kr.width / 2, kcy = kr.y + kr.height / 2;
  if (kind === 'org') {
    const down = kid.side !== 'up';
    const s = { x: pcx, y: down ? pr.y + pr.height : pr.y };
    const e = { x: kcx, y: down ? kr.y : kr.y + kr.height };
    return { points: shape === 'curve' || shape === 'straight' ? [s, e] : elbow(s, e, true) };
  }
  if (kind === 'tree') {
    const indent = Math.max(12, hGap / 2);
    const left = kid.side === 'left';
    const edge = parent.spec?.edge === true;
    const up = parent.spec?.up === true;
    const sx = edge ? (parent.depth === 0 ? (left ? pr.x + pr.width : pr.x) : pcx) : left ? pr.x + pr.width - indent / 2 : pr.x + indent / 2;
    const s = { x: sx, y: up ? pr.y : pr.y + pr.height };
    const e = { x: left ? kr.x + kr.width : kr.x, y: kcy };
    return { points: [s, { x: s.x, y: e.y }, e] };
  }
  const left = kid.side === 'left';
  const s = { x: left ? pr.x : pr.x + pr.width, y: pcy };
  const e = { x: left ? kr.x + kr.width : kr.x, y: kcy };
  if (kind === 'map' && parent.role === 'central' && shape === 'curve') {
    const fan = fanStart(pr, { x: kcx, y: kcy });
    return { points: [fan.s, e], tangent: fan.tangent };
  }
  return { points: shape === 'curve' || shape === 'straight' ? [s, e] : elbow(s, e, false) };
}

/** Places `node` (center cx,cy) and everything below it into ctx.result. */
export function place(ctx: LayoutContext, node: Node, cx: number, cy: number, parent?: Node): void {
  if (!(node.spec?.mirror && isHead(node))) return placeNode(ctx, node, cx, cy, parent);
  const mark = snapshot(ctx.result);
  placeNode(ctx, node, cx, cy, parent);
  mirrorSince(ctx.result, mark, cx);
}

function snapshot(res: LayoutResult): { topics: Set<string>; connectors: number; boundaries: number; summaries: number } {
  return { topics: new Set(res.topics.keys()), connectors: res.connectors.length, boundaries: res.boundaries.length, summaries: res.summaries.length };
}

/** Mirrors everything placed since `mark` at the vertical line x = `axis` (the text stays unmirrored; sides and alignment swap). */
function mirrorSince(res: LayoutResult, mark: ReturnType<typeof snapshot>, axis: number): void {
  const flip = (r: Rect): void => {
    r.x = 2 * axis - (r.x + r.width);
  };
  const swap = <T extends string>(v: T | undefined): T | undefined => (v === 'left' ? ('right' as T) : v === 'right' ? ('left' as T) : v);
  for (const [id, t] of res.topics) {
    if (mark.topics.has(id)) continue;
    flip(t.rect);
    t.side = swap(t.side) as typeof t.side;
    if (t.textAlign) t.textAlign = swap(t.textAlign);
  }
  for (const c of res.connectors.slice(mark.connectors)) {
    for (const p of c.points) p.x = 2 * axis - p.x;
    if (c.tangent) c.tangent = { x: -c.tangent.x, y: c.tangent.y };
  }
  for (const b of res.boundaries.slice(mark.boundaries)) flip(b.rect);
  for (const s of res.summaries.slice(mark.summaries)) for (const p of s.bracket) p.x = 2 * axis - p.x;
}

function placeNode(ctx: LayoutContext, node: Node, cx: number, cy: number, parent?: Node): void {
  const res = ctx.result;
  const rect = rectOf(node, cx, cy);
  res.topics.set(node.topic.id, {
    topic: node.topic,
    role: node.role,
    depth: node.depth,
    rect,
    ...(parent && { parentId: parent.topic.id }),
    side: node.side,
    ...(node.stretched && { alignStart: true, textInset: node.role === 'main' ? 16 : 10 }),
  });

  if (node.external) {
    node.external.layout(ctx, node.topic, { x: cx, y: cy });
    return;
  }

  const hGap = ctx.options.hGap;

  const root = isHead(node);
  if (node.spec?.kind === 'fishbone' && root && node.fish) {
    placeFishbone(ctx, node, rect, cx, cy);
    return placeRest(ctx, node, rect, cx, cy);
  }
  if (node.spec?.kind === 'timelineH' && root && node.axis && node.kids.length) {
    const last = node.kids[node.kids.length - 1] as Node;
    // the axis takes the colour of the last stop (as the fishbone spine does)
    res.connectors.push({ fromId: node.topic.id, toId: last.topic.id, points: [{ x: cx + node.axis.start, y: cy }, { x: cx + node.axis.end, y: cy }], shape: 'straight', fixed: true });
    for (const k of node.kids) {
      place(ctx, k, cx + k.rx, cy + k.ry, node);
      const up = k.side === 'up';
      if (node.spec.onAxis) continue; // the stops sit on the axis: no stub, no dot
      const len = node.plainStops ? TH_PLAIN_FROM_AXIS : TH_ARROW;
      res.connectors.push({ fromId: node.topic.id, toId: k.topic.id, points: [{ x: cx + k.rx, y: cy }, { x: cx + k.rx, y: cy + (up ? -len : len) }], shape: 'straight', fixed: true, marks: true, ...(node.plainStops && { dotOnly: true }) });
    }
    return placeRest(ctx, node, rect, cx, cy);
  }
  if (node.spec?.kind === 'timelineH' && node.stop) {
    // a stop: its children hang beyond it; the line leaves the stop's edge, goes along it and then to the child's side
    const up = node.side === 'up';
    for (const k of node.kids) {
      place(ctx, k, cx + k.rx, cy + k.ry, node);
      const kr = rectOf(k, cx + k.rx, cy + k.ry);
      const edge = up ? rect.y : rect.y + rect.height;
      // XMind 27: straight along the stop's centre line up (or down) to the underline of the child, a rounded corner, then flat along it
      const ey = kr.y + kr.height;
      res.connectors.push({
        fromId: node.topic.id,
        toId: k.topic.id,
        points: [{ x: cx, y: edge }, { x: cx, y: ey }, { x: kr.x, y: ey }],
        shape: 'rounded-elbow',
        fixed: true,
      });
    }
    return placeRest(ctx, node, rect, cx, cy);
  }
  if (node.spec?.kind === 'timeline' && node.spec.free && root) {
    const up = node.spec.up === true;
    let end = up ? rect.y : rect.y + rect.height;
    for (const k of node.kids) {
      place(ctx, k, cx + k.rx, cy + k.ry, node);
      const kr = rectOf(k, cx + k.rx, cy + k.ry);
      const my = kr.y + kr.height / 2;
      end = up ? Math.min(end, my) : Math.max(end, my);
      const right = k.side !== 'left';
      // the arc leaves the axis up to FREE_ARC from the stage, but not inside the head
      const reach = up ? rect.y - my : my - (rect.y + rect.height);
      // only the upwards timeline arcs in (XMind 27: timeline.vertical joins its stages with straight lines)
      const join = up && (ctx as Partial<InternalContext>).freeArcs ? Math.min(FREE_ARC, Math.max(0, reach)) : 0;
      res.connectors.push({ fromId: node.topic.id, toId: k.topic.id, points: [{ x: cx, y: my }, { x: right ? kr.x : kr.x + kr.width, y: my }], shape: 'straight', axis: 'h', join: up ? join : -join });
    }
    const last = node.kids[node.kids.length - 1];
    if (last) res.connectors.push({ fromId: node.topic.id, toId: last.topic.id, points: [{ x: cx, y: up ? rect.y : rect.y + rect.height }, { x: cx, y: end }], shape: 'straight', axis: 'v' });
    return placeRest(ctx, node, rect, cx, cy);
  }
  if (node.spec?.kind === 'timeline' && root) {
    let prev = rect;
    const up = node.spec.up === true;
    for (const k of node.kids) {
      place(ctx, k, cx + k.rx, cy + k.ry, node);
      const kr = rectOf(k, cx + k.rx, cy + k.ry);
      res.connectors.push({ fromId: node.topic.id, toId: k.topic.id, points: up ? [{ x: cx, y: prev.y }, { x: cx, y: kr.y + kr.height }] : [{ x: cx, y: prev.y + prev.height }, { x: cx, y: kr.y }], shape: 'straight', axis: 'v' });
      prev = kr;
    }
    return placeRest(ctx, node, rect, cx, cy);
  }

  for (const [j, k] of node.kids.entries()) {
    place(ctx, k, cx + k.rx, cy + k.ry, node);
    if (node.spec?.kind === 'brace') continue; // the brace below is the only connector
    const stub = node.stubs?.[j];
    if (stub) {
      // a sub-topic of a fishbone bone: a short level stub from the bone to the topic's near edge
      const kr = rectOf(k, cx + k.rx, cy + k.ry);
      const toward = k.side === 'left' ? kr.x + kr.width : kr.x;
      res.connectors.push({ fromId: node.topic.id, toId: k.topic.id, points: [{ x: cx + stub.x, y: cy + stub.y }, { x: toward, y: kr.y + kr.height }], shape: 'straight', fixed: true });
      continue;
    }
    // a table or grid as a branch: the line goes to its title, not to the edge of the whole block (XMind 27, tables.xmind)
    const kr = (k.external && res.topics.get(k.topic.id)?.rect) || rectOf(k, cx + k.rx, cy + k.ry);
    const link = linkPoints(node, rect, k, kr, hGap);
    res.connectors.push({
      fromId: node.topic.id,
      toId: k.topic.id,
      points: link.points,
      // below the sub-topics of a bone XMind 27 joins the children with rounded corners (fishbone.leftHeaded in structures.xmind)
      shape: k.shape === 'fishbone-bone' ? 'rounded-elbow' : k.shape,
      ...(link.tangent && { tangent: link.tangent }),
      axis: node.spec?.kind === 'org' ? 'v' : 'h',
    });
  }
  if (node.spec?.kind === 'brace' && node.spine && node.kids.length) {
    const first = node.kids[0] as Node;
    const sx = cx + node.spine.x;
    const sign = node.spec.dir === 'left' ? -1 : 1;
    const span = node.spine.y2 - node.spine.y1;
    // the tip points at the parent; deeper for tall braces (about 8px at 130px, 25px at 1100px)
    const depthTip = Math.min(25, Math.max(8, span / 45));
    res.connectors.push({
      fromId: node.topic.id,
      toId: first.topic.id,
      // tip, then both ends of the brace spine (renderer draws the curly brace through them)
      points: [
        { x: sx - sign * depthTip, y: cy + (node.spine.y1 + node.spine.y2) / 2 },
        { x: sx, y: cy + node.spine.y1 },
        { x: sx, y: cy + node.spine.y2 },
      ],
      shape: 'bracket',
    });
  }
  placeRest(ctx, node, rect, cx, cy);
}

function placeFishbone(ctx: LayoutContext, node: Node, rect: Rect, cx: number, cy: number): void {
  const res = ctx.result;
  const fish = node.fish as NonNullable<Node['fish']>;
  const last = node.kids[node.kids.length - 1] as Node;
  // the spine takes the colour of the last bone (seen in XMind)
  res.connectors.push({ fromId: node.topic.id, toId: last.topic.id, points: [{ x: cx + fish.sign * (node.w / 2), y: cy }, { x: cx + fish.sign * fish.end, y: cy }], shape: 'fishbone-bone' });
  node.kids.forEach((k, i) => {
    place(ctx, k, cx + k.rx, cy + k.ry, node);
    const kr = rectOf(k, cx + k.rx, cy + k.ry);
    const endY = k.side === 'up' ? kr.y + kr.height : kr.y;
    res.connectors.push({ fromId: node.topic.id, toId: k.topic.id, points: [{ x: cx + fish.sign * (fish.starts[i] as number), y: cy }, { x: kr.x + kr.width / 2, y: endY }], shape: 'fishbone-bone' });
  });
}

/** Callouts, summaries and boundaries of a placed node. */
function placeRest(ctx: LayoutContext, node: Node, rect: Rect, cx: number, cy: number): void {
  const res = ctx.result;
  for (const c of node.callouts) {
    place(ctx, c, cx + c.rx, cy + c.ry, node);
    const cr = rectOf(c, cx + c.rx, cy + c.ry);
    res.connectors.push({
      fromId: node.topic.id,
      toId: c.topic.id,
      points: [{ x: cr.x + cr.width / 2, y: cr.y + cr.height }, { x: cr.x + cr.width / 2, y: rect.y }],
      shape: 'straight',
    });
  }

  for (const s of node.sums) {
    const sn = s.node;
    place(ctx, sn, cx + sn.rx, cy + sn.ry, node);
    const sr = rectOf(sn, cx + sn.rx, cy + sn.ry);
    const abs = (p: Point): Point => ({ x: cx + p.x, y: cy + p.y });
    const tip = abs(s.tip);
    const horizontal = sn.side === 'left' || sn.side === 'right';
    const anchor: Point = horizontal
      ? { x: sn.side === 'right' ? sr.x : sr.x + sr.width, y: sr.y + sr.height / 2 }
      : { x: sr.x + sr.width / 2, y: sn.side === 'down' ? sr.y : sr.y + sr.height };
    res.summaries.push({ id: s.summary.id, ownerId: s.ownerId, bracket: s.bracket.map(abs), topicId: sn.topic.id });
    res.connectors.push({ fromId: node.topic.id, toId: sn.topic.id, points: [tip, anchor], shape: 'straight' });
  }

  for (const b of node.bounds) {
    res.boundaries.push({
      id: b.boundary.id,
      ownerId: node.topic.id,
      rect: { x: cx + b.rect.x, y: cy + b.rect.y, width: b.rect.width, height: b.rect.height },
    });
  }
}

