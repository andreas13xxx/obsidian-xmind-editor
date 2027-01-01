import type { Point, Sheet, Topic } from '../model/types';

/**
 * CONTRACT for the layout layer.
 *
 * Pure functions: model + measured sizes -> positions. No DOM.
 * A LayoutEngine places the children of one topic. Engines nest: a child may use
 * another structureClass (XMind allows a different structure per branch).
 */

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

/** Measures a topic box (text, markers, image, labels). Provided by the renderer. */
/** `below` is the extra height under the box (labels hang there); the box itself is `width` x `height`. `underline`: the topic is drawn as a line under its text, which is where branch lines end. */
export type MeasureFn = (topic: Topic, role: TopicRole, opts?: MeasureOpts) => Size & { below?: number; underline?: boolean };

/** `textWidth`: wrap the title at this width instead of the role default (table cells). */
export interface MeasureOpts {
  textWidth?: number;
}

export type TopicRole = 'central' | 'main' | 'sub' | 'floating' | 'callout' | 'summary';

export type Side = 'left' | 'right' | 'up' | 'down';

export interface PlacedTopic {
  topic: Topic;
  role: TopicRole;
  depth: number;
  /** Box in sheet coordinates (origin = root topic center). */
  rect: Rect;
  parentId?: string;
  /** Side the topic grows to; drives connector anchors and keyboard navigation. */
  side: Side;
  /** Wrap width the topic was measured with; the renderer must draw with the same one. */
  textWidth?: number;
  /** Content sits at the left of a box wider than it (table cells), instead of in the middle. */
  alignStart?: boolean;
  /** Text alignment that wins over the topic's style (cells of a tree table with the title at the left: leaves are right-aligned). */
  textAlign?: 'left' | 'center' | 'right';
  /** Part of a table: the grid draws the lines, the topic is a plain rectangle without its own border. */
  inGrid?: boolean;
  /** With `alignStart`: space between the cell edge and the text (left or right edge, by text alignment). */
  textInset?: number;
  /** Table title: markers at this distance from the left edge, text centred. */
  markersAside?: number;
  /** Brainstorming grid: `title` is a cell's name, `card` a box with a black shadow, `hidden` the central topic XMind does not draw. */
  look?: 'title' | 'card' | 'hidden';
  /** True when hidden by a folded ancestor. Hidden topics are not in the result. */
}

/**
 * The seven branch forms of XMind: curve, straight, elbow (square corners), rounded-elbow, fold and rounded-fold
 * (the trunk sits close to the parent), arc (fully rounded corners). `bracket` and `fishbone-bone` are for braces and fishbones.
 */
export type ConnectorShape = 'curve' | 'straight' | 'elbow' | 'rounded-elbow' | 'fold' | 'rounded-fold' | 'arc' | 'bracket' | 'fishbone-bone';

export interface Connector {
  fromId: string;
  toId: string;
  /** Path points in sheet coordinates; renderer turns them into SVG path by `shape`. */
  points: Point[];
  shape: ConnectorShape;
  /**
   * Direction in which a curve leaves the parent (unit vector). Set for branches of the central topic: they start
   * at different points of its border, each leaving at a right angle to the border, as in XMind.
   */
  tangent?: Point;
  /** Direction of the branch: 'h' leaves the parent sideways, 'v' leaves it up or down (org charts). */
  axis?: 'h' | 'v';
  /** Drawn as given: the branch form of the file does not replace the shape (timeline axis and arrows). */
  fixed?: boolean;
  /** Stage of a vertical timeline: with rounded elbows the line leaves the axis this far (signed, in y) from the stage and arcs into it, as XMind draws it. */
  join?: number;
  /** A dot at the first point and an arrow head at the last one (timeline stops). */
  marks?: boolean;
  /** With `marks`: a dot on the axis only, no arrow head. */
  dotOnly?: boolean;
}

export interface PlacedBoundary {
  id: string;
  ownerId: string;
  rect: Rect;
}

/** A zone of the sheet (XMind 27): a framed area with a title bar, drawn under the topics it holds. */
export interface PlacedZone {
  id: string;
  /** The frame; the title bar sits above its top edge. */
  rect: Rect;
  title: string;
  /** Own style of the zone (`svg:fill`, `border-line-color`, `border-line-width`, `border-line-pattern`, `fo:color`). */
  style: Record<string, unknown>;
  /** The zone is folded: only the title bar is drawn. */
  folded: boolean;
}

export interface PlacedSummary {
  id: string;
  ownerId: string;
  /** Bracket from range start to end, on the outer side. */
  bracket: Point[];
  topicId: string;
}

/** One table or grid on a sheet: the renderer draws its header row and grid lines from it. */
export interface PlacedGrid {
  /** `tree-table`: only outlined cells; no header row. Default: spreadsheet. */
  kind?: 'spreadsheet' | 'tree-table' | 'grid';
  /** Topic whose structure made this table (its title): the renderer takes colours and line style from it. */
  owner: string;
  /** Grey cells with a thin light outline (brainstorming grid). */
  look?: 'brainstorm';
  /** Line pattern of the outlined cells (grid structure, `grid-cell-border-line-pattern`, e.g. `dash`); default solid. */
  linePattern?: string;
  /** Line width of the outlined cells (grid structure, `grid-cell-border-line-width`); default 2. */
  lineWidth?: number;
  rect: Rect;
  title: Rect;
  corner?: Rect;
  /** Outlined cells (tree table, grid, the body cells of a spreadsheet). */
  lines?: Rect[];
  columns: Array<{ title: string; rect: Rect }>;
  rows: Array<{ topicId: string; rect: Rect }>;
}

export interface LayoutResult {
  topics: Map<string, PlacedTopic>;
  connectors: Connector[];
  boundaries: PlacedBoundary[];
  /** Zones in file order; a later one is drawn over an earlier one. */
  zones?: PlacedZone[];
  summaries: PlacedSummary[];
  /** Every table and grid of the sheet, in layout order (a table can be a branch of a map, so there may be several). */
  grids: PlacedGrid[];
  /** Box of the marker legend, when the sheet shows one. */
  legend?: Rect;
  bounds: Rect;
}

export interface LayoutOptions {
  measure: MeasureFn;
  /** Gap between parent and child column, px. */
  hGap: number;
  /** Gap between siblings, px. */
  vGap: number;
  /** Structure of topics without their own `structureClass` (the sheet's `skeleton.structure.style` extension). */
  structureDefaults?: { centralTopic?: string; mainTopic?: string };
}

export interface LayoutEngine {
  /** structureClass values this engine handles, e.g. ["org.xmind.ui.logic.right"]. */
  readonly ids: readonly string[];
  /** Lays out a subtree. `origin` is the center of `topic`'s box. */
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void;
  /**
   * Size of the whole block the engine lays out for `topic`. Without it the box of the topic itself is all a
   * parent structure knows, and the engine's own children may overlap the parent's other branches.
   */
  size?(ctx: LayoutContext, topic: Topic, role: TopicRole): { width: number; height: number };
}

/** Shared state the engines write into while laying out one sheet. */
export interface LayoutContext {
  readonly options: LayoutOptions;
  readonly result: LayoutResult;
  /** Resolve the engine for a topic (own structureClass, else inherited one). */
  engineFor(topic: Topic, inherited: string): LayoutEngine;
  measure(topic: Topic, role: TopicRole, opts?: MeasureOpts): Size & { below?: number; underline?: boolean };
}

export interface LayoutApi {
  layoutSheet(sheet: Sheet, options: LayoutOptions): LayoutResult;
  registerEngine(engine: LayoutEngine): void;
}
