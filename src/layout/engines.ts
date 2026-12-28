import type { Point, Topic } from '../model/types';
import { build, place } from './flow';
import type { FlowEngine, FlowSpec } from './registry';
import type { LayoutContext } from './types';

interface Def {
  id: string;
  label: string;
  spec: FlowSpec;
}

const C = 'curve' as const;
const R = 'rounded-elbow' as const;
const E = 'elbow' as const;

/** structureClass ids as used by XMind (verified against the sample files and the XMind structure list). */
export const STRUCTURE_DEFS: readonly Def[] = [
  { id: 'org.xmind.ui.map.unbalanced', label: 'Map (unbalanced)', spec: { kind: 'map', dir: 'right', shape: C, order: 'unbalanced' } },
  // XMind 27 draws `map` and `map.anticlockwise` exactly like `map.clockwise` (Strukturen-Test.xmind, 5 main topics: 1-2 right, 5-4-3 left).
  { id: 'org.xmind.ui.map', label: 'Map', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.map.clockwise', label: 'Map (clockwise)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.map.anticlockwise', label: 'Map (anticlockwise)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  // XMind 27 (Strukturen-Test-2.xmind): these draw like the structures they are named after
  { id: 'org.xmind.ui.map.floating', label: 'Map (floating)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.map.floating.clockwise', label: 'Map (floating, clockwise)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.map.floating.anticlockwise', label: 'Map (floating, anticlockwise)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.map.unbalanced.symmetric', label: 'Map (symmetric)', spec: { kind: 'map', dir: 'right', shape: C, order: 'clockwise' } },
  { id: 'org.xmind.ui.logic-chart.right', label: 'Logic chart (right, XMind 27)', spec: { kind: 'logic', dir: 'right', shape: R } },
  { id: 'org.xmind.ui.logic-chart.left', label: 'Logic chart (left, XMind 27)', spec: { kind: 'logic', dir: 'left', shape: R } },
  { id: 'org.xmind.ui.logic.right', label: 'Logic chart (right)', spec: { kind: 'logic', dir: 'right', shape: R } },
  { id: 'org.xmind.ui.logic.left', label: 'Logic chart (left)', spec: { kind: 'logic', dir: 'left', shape: R } },
  { id: 'org.xmind.ui.org-chart.down', label: 'Org chart (down)', spec: { kind: 'org', dir: 'down', shape: E } },
  { id: 'org.xmind.ui.org-chart.up', label: 'Org chart (up)', spec: { kind: 'org', dir: 'up', shape: E } },
  { id: 'org.xmind.ui.tree.right', label: 'Tree chart (right)', spec: { kind: 'tree', dir: 'right', shape: E } },
  { id: 'org.xmind.ui.tree.left', label: 'Tree chart (left)', spec: { kind: 'tree', dir: 'left', shape: E } },
  { id: 'org.xmind.ui.tree.right.btt', label: 'Tree chart (right, upwards)', spec: { kind: 'tree', dir: 'right', shape: E, up: true } },
  { id: 'org.xmind.ui.tree.left.btt', label: 'Tree chart (left, upwards)', spec: { kind: 'tree', dir: 'left', shape: E, up: true } },
  // trunk along the head's edge: "right" has its branches on the left of the trunk (XMind 27, Strukturen-Test-2.xmind)
  { id: 'org.xmind.ui.tree.branch-aligned.right', label: 'Tree chart (branch aligned, right)', spec: { kind: 'tree', dir: 'left', shape: E, edge: true } },
  { id: 'org.xmind.ui.tree.branch-aligned.left', label: 'Tree chart (branch aligned, left)', spec: { kind: 'tree', dir: 'right', shape: E, edge: true } },
  { id: 'org.xmind.ui.tree.branch-aligned.right.btt', label: 'Tree chart (branch aligned, right, upwards)', spec: { kind: 'tree', dir: 'left', shape: E, edge: true, up: true } },
  { id: 'org.xmind.ui.tree.branch-aligned.left.btt', label: 'Tree chart (branch aligned, left, upwards)', spec: { kind: 'tree', dir: 'right', shape: E, edge: true, up: true } },
  { id: 'org.xmind.ui.brace.right', label: 'Brace (right)', spec: { kind: 'brace', dir: 'right', shape: 'straight' } },
  { id: 'org.xmind.ui.brace.left', label: 'Brace (left)', spec: { kind: 'brace', dir: 'left', shape: 'straight' } },
  // Fishbone: id rightHeaded seen in Fisch.xmind (head on the right, bones grow to the left); leftHeaded is named
  // in the same file's skeleton extension and drawn as its mirror image (assumption, no screenshot).
  { id: 'org.xmind.ui.fishbone.rightHeaded', label: 'Fishbone (head right)', spec: { kind: 'fishbone', dir: 'left', shape: 'fishbone-bone' } },
  { id: 'org.xmind.ui.fishbone.leftHeaded', label: 'Fishbone (head left)', spec: { kind: 'fishbone', dir: 'right', shape: 'fishbone-bone' } },
  // Horizontal timeline with the topics on alternating sides of the axis, read from Eis herstellen.xmind and its
  // thumbnail (no other horizontal timeline variant has been seen yet).
  { id: 'org.xmind.ui.timeline.sided.horizontal', label: 'Timeline (horizontal)', spec: { kind: 'timelineH', dir: 'right', shape: 'straight' } },
  // Seen in XMind 27 (Strukturen-Test.xmind): the stops sit on the axis in a row; their children go up and down in turn.
  { id: 'org.xmind.ui.timeline.horizontal', label: 'Timeline (horizontal, stops on the axis)', spec: { kind: 'timelineH', dir: 'right', shape: 'straight', onAxis: true } },
  // Englisch Sprechfertigkeit.xmind writes the vertical timeline as `timeline.vertical` (no "through"); its stages sit in
  // the same column on the axis, and each stage brings its own structure (logic left/right) for its children.
  { id: 'org.xmind.ui.timeline.vertical', label: 'Timeline (vertical, free stages)', spec: { kind: 'timeline', dir: 'down', shape: 'straight', free: true } },
  { id: 'org.xmind.ui.timeline.vertical.btt', label: 'Timeline (vertical, upwards)', spec: { kind: 'timeline', dir: 'down', shape: 'straight', free: true, up: true } },
  // XMind 27 (Strukturen-Test-2.xmind): right to left is the mirror image, upwards puts the head at the bottom
  { id: 'org.xmind.ui.timeline.horizontal.rtl', label: 'Timeline (horizontal, right to left)', spec: { kind: 'timelineH', dir: 'right', shape: 'straight', onAxis: true, mirror: true } },
  { id: 'org.xmind.ui.timeline.sided.horizontal.rtl', label: 'Timeline (sided, right to left)', spec: { kind: 'timelineH', dir: 'right', shape: 'straight', mirror: true } },
  { id: 'org.xmind.ui.timeline.through.vertical.btt', label: 'Timeline (vertical, through, upwards)', spec: { kind: 'timeline', dir: 'down', shape: 'straight', up: true } },
  { id: 'org.xmind.ui.timeline.through.symmetric.vertical', label: 'Timeline (vertical, symmetric)', spec: { kind: 'timeline', dir: 'down', shape: 'straight', symmetric: true } },
  { id: 'org.xmind.ui.timeline.through.symmetric.vertical.btt', label: 'Timeline (vertical, symmetric, upwards)', spec: { kind: 'timeline', dir: 'down', shape: 'straight', symmetric: true, up: true } },
  // XMind 27 does not know these two and draws an unbalanced map
  { id: 'org.xmind.ui.timeline.horizontal.up', label: 'Map (as timeline.horizontal.up)', spec: { kind: 'map', dir: 'right', shape: C, order: 'unbalanced' } },
  { id: 'org.xmind.ui.timeline.horizontal.down', label: 'Map (as timeline.horizontal.down)', spec: { kind: 'map', dir: 'right', shape: C, order: 'unbalanced' } },
  { id: 'org.xmind.ui.timeline.through.vertical', label: 'Timeline (vertical, through)', spec: { kind: 'timeline', dir: 'down', shape: 'straight' } },
];

function make(def: Def): FlowEngine {
  return {
    ids: [def.id],
    spec: def.spec,
    layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
      const node = build(ctx, topic, 'central', 0, { spec: def.spec }, def.spec.dir, 'root');
      place(ctx, node, origin.x, origin.y);
    },
  };
}

export const BUILTIN_ENGINES: readonly FlowEngine[] = STRUCTURE_DEFS.map(make);
