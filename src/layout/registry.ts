import type { ConnectorShape, LayoutContext, LayoutEngine, LayoutOptions, LayoutResult, Side } from './types';

/** How an engine arranges the children of a topic. */
export type FlowKind = 'map' | 'logic' | 'tree' | 'brace' | 'org' | 'fishbone' | 'timeline' | 'timelineH';
export type MapOrder = 'unbalanced' | 'balanced' | 'clockwise' | 'anticlockwise';

export interface FlowSpec {
  kind: FlowKind;
  /** Direction children grow to (for `map` only used as the default). */
  dir: Side;
  shape: ConnectorShape;
  order?: MapOrder;
  /** Vertical timeline whose stages sit on alternating sides of the axis, each side stacked on its own. */
  free?: boolean;
  /** Horizontal timeline whose stops sit on the axis itself (timeline.horizontal) instead of beside it. */
  onAxis?: boolean;
  /** Bottom to top: the head sits at the bottom, its first branch nearest to it (tree.*.btt, timeline.vertical.btt). Only the head goes up; deeper levels hang down. */
  up?: boolean;
  /** Tree whose trunk runs along the edge of the head, with the branches 47px from it (tree.branch-aligned.*). */
  edge?: boolean;
  /** Right to left: the structure is laid out as usual and its result is mirrored at the head (timeline.*.rtl). */
  mirror?: boolean;
  /** Vertical timeline whose stages hang their sub-topics on both sides of the axis, split by height like a map (timeline.through.symmetric.vertical). */
  symmetric?: boolean;
  /** Map of a symmetric stage: from three sub-topics on, half of them (rounded down) go left (see symmetricLeft). */
  symmetricSplit?: boolean;
}

/** Built-in engines carry a `spec`; engines without it are "external" (see flow.ts). */
export interface FlowEngine extends LayoutEngine {
  readonly spec: FlowSpec;
}

export interface InternalContext extends LayoutContext {
  readonly warnings: string[];
  /** "Align by level": widest topic seen per level and side (first pass) and the widths to apply (second pass). */
  readonly levelSeen: Map<string, number>;
  levelFixed?: Map<string, number>;
  /** Extra space between the central topic of an org chart and its main topics (the theme draws a diagonal "fold" there). */
  orgRootGap?: number;
  /** Sheet without a theme: the lines to the stages of a vertical timeline arc in from the axis, so the stages keep more room from it. */
  freeArcs?: boolean;
}

export const DEFAULT_STRUCTURE = 'org.xmind.ui.map.unbalanced';

const registry = new Map<string, LayoutEngine>();

export function registerEngine(engine: LayoutEngine): void {
  for (const id of engine.ids) registry.set(id, engine);
}

export function getEngine(id: string): LayoutEngine | undefined {
  return registry.get(id);
}

export function isFlowEngine(e: LayoutEngine): e is FlowEngine {
  return 'spec' in e;
}

export function newContext(options: LayoutOptions): InternalContext {
  const warnings: string[] = [];
  const result: LayoutResult = {
    topics: new Map(),
    connectors: [],
    boundaries: [],
    summaries: [],
    grids: [],
    bounds: { x: 0, y: 0, width: 0, height: 0 },
  };
  return {
    options,
    result,
    warnings,
    levelSeen: new Map(),
    measure: options.measure,
    engineFor(topic, inherited) {
      const id = topic.structureClass ?? inherited;
      const e = registry.get(id);
      if (e) return e;
      warnings.push(`Unknown structureClass "${id}" (topic ${topic.id}); using ${DEFAULT_STRUCTURE}.`);
      return registry.get(DEFAULT_STRUCTURE) as LayoutEngine;
    },
  };
}
