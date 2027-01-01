/** Public entry of the layout layer. */
import type { Rect } from './types';
import type { Sheet, Topic } from '../model/types';
import { hasSkeleton } from '../model/types';
import { pathOf } from '../model/tree';
import { LEGEND_WIDTH, legendHeight, legendOf } from '../model/legend';
import { BUILTIN_ENGINES, STRUCTURE_DEFS } from './engines';
import { gridEngine } from './grid';
import { brainstormEngine } from './brainstorm';
import { spreadsheetEngine } from './spreadsheet';
import { treetableEngine, treetableLeftEngine, treetableRightEngine, treetableBottomEngine } from './treetable';
import { build, flowSpec, place } from './flow';
import { DEFAULT_STRUCTURE, getEngine, newContext, registerEngine } from './registry';
import type { FlowSpec, InternalContext } from './registry';
import type { LayoutOptions, LayoutResult, Side } from './types';
import { hiddenByZones, placeZones, ZONE_TITLE_GAP, ZONE_TITLE_HEIGHT } from './zones';

export { registerEngine } from './registry';
export { neighbor } from './nav';
export { gridColumns } from './grid';
export { zoneRect } from './zones';
export type * from './types';

for (const e of BUILTIN_ENGINES) registerEngine(e);
registerEngine(spreadsheetEngine);
registerEngine(gridEngine);
registerEngine(brainstormEngine);
registerEngine(treetableEngine);
registerEngine(treetableLeftEngine);
registerEngine(treetableRightEngine);
registerEngine(treetableBottomEngine);

export const DEFAULT_LAYOUT_OPTIONS: Omit<LayoutOptions, 'measure'> = { hGap: 40, vGap: 12 };

/** Structures with an engine of their own (tables and grids); they are not flow structures, so STRUCTURE_DEFS does not list them. */
const TABLE_STRUCTURES: { id: string; label: string }[] = [
  { id: 'org.xmind.ui.spreadsheet', label: 'Spreadsheet' },
  { id: 'org.xmind.ui.treetable', label: 'Tree table (title left)' },
  { id: 'org.xmind.ui.treetable.toptitle', label: 'Tree table (title top)' },
  { id: 'org.xmind.ui.treetable.righttitle', label: 'Tree table (title right)' },
  { id: 'org.xmind.ui.treetable.bottomtitle', label: 'Tree table (title bottom)' },
  { id: 'org.xmind.ui.grid', label: 'Grid' },
  { id: 'org.xmind.ui.grid.brainstorming.root', label: 'Grid (brainstorming)' },
];

export const SUPPORTED_STRUCTURES: { id: string; label: string }[] = [...STRUCTURE_DEFS.map((d) => ({ id: d.id, label: d.label })), ...TABLE_STRUCTURES];

/** True for the structures that lay their cells out in `grid-number-of-columns` columns. */
export function isGridStructure(id: string): boolean {
  return id === 'org.xmind.ui.grid' || id === 'org.xmind.ui.grid.brainstorming.root';
}

/**
 * The structure a topic is drawn with: its own `structureClass`, else the nearest ancestor's, else the sheet's default
 * (`mainTopic` below the central topic, `centralTopic` for the central topic itself and everything that has no default).
 */
export function effectiveStructure(sheet: Sheet, topicId: string): string {
  const defaults = structureDefaultsOf(sheet);
  const path = pathOf(sheet, topicId);
  for (let i = path.length - 1; i >= 0; i--) {
    const own = (path[i] as Topic).structureClass;
    if (own) return own;
    if (i === 1 && defaults?.mainTopic) return defaults.mainTopic;
  }
  return defaults?.centralTopic ?? DEFAULT_STRUCTURE;
}

export interface LayoutOutcome {
  result: LayoutResult;
  /** E.g. unknown structureClass values that fell back to the default. Show or log them. */
  warnings: string[];
}

function union(rects: Iterable<Rect>): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return minX === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * XMind stores the position of a floating topic next to a layout that is a little different from ours, so the
 * block of a floating topic can land on top of a branch. Move such a block (on screen only, the stored position
 * stays as it is) up or down, whichever is shorter, until it touches no topic.
 */
function clearOfTopics(topics: Iterable<{ rect: Rect }>, x: number, y: number, ext: { l: number; r: number; t: number; b: number }, gap: number): number {
  const rects = [...topics].map((t) => t.rect);
  // Only a real overlap counts: fonts differ a little between XMind and us, so edges that just touch stay as they are.
  const SLIVER = 10;
  const hits = (cy: number, th: number): Rect | undefined =>
    rects.find((r) => Math.min(x + ext.r, r.x + r.width) - Math.max(x - ext.l, r.x) > th && Math.min(cy + ext.b, r.y + r.height) - Math.max(cy - ext.t, r.y) > th);
  const slide = (dir: 1 | -1): number => {
    let cy = y;
    for (let i = 0; i < 50; i++) {
      const hit = hits(cy, 0);
      if (!hit) return cy;
      cy = dir === 1 ? hit.y + hit.height + gap + ext.t : hit.y - gap - ext.b;
    }
    return cy;
  };
  if (!hits(y, SLIVER)) return y;
  const down = slide(1);
  const up = slide(-1);
  return Math.abs(down - y) <= Math.abs(up - y) ? down : up;
}

/** Reads the sheet's default structures (`org.xmind.ui.skeleton.structure.style` extension). */
function structureDefaultsOf(sheet: Sheet): LayoutOptions['structureDefaults'] {
  const exts = sheet.extra['extensions'];
  if (!Array.isArray(exts)) return undefined;
  for (const x of exts as Array<{ provider?: string; content?: Record<string, unknown> }>) {
    if (x?.provider !== 'org.xmind.ui.skeleton.structure.style' || !x.content) continue;
    const c = x.content['centralTopic'];
    const m = x.content['mainTopic'];
    return {
      ...(typeof c === 'string' && getEngine(c) && { centralTopic: c }),
      ...(typeof m === 'string' && getEngine(m) && { mainTopic: m }),
    };
  }
  return undefined;
}

/** The sheet asks for "align by level" (root style or the theme's central topic): topics of one level are equally wide. */
function alignsByLevel(sheet: Sheet): boolean {
  return alignByLevelOf(sheet);
}

/** "Align by level" of a sheet: the central topic's own value, else its theme's ('actived' turns it on). */
export function alignByLevelOf(sheet: Sheet): boolean {
  const own = sheet.rootTopic.style?.properties['alignment-by-level'];
  const theme = sheet.theme?.roles['centralTopic']?.properties['alignment-by-level'];
  return (own ?? theme) === 'actived';
}

/** The central topic's branches use the plain "fold" form (a diagonal), which XMind spaces further apart in org charts. */
function foldsRoot(sheet: Sheet): boolean {
  const cls = sheet.rootTopic.style?.properties['line-class'] ?? sheet.theme?.roles['centralTopic']?.properties['line-class'];
  return typeof cls === 'string' && /\.fold$/i.test(cls);
}

export function layoutSheetWithWarnings(sheet: Sheet, options: LayoutOptions): LayoutOutcome {
  const first = layoutOnce(sheet, options);
  if (!alignsByLevel(sheet)) return first.outcome;
  return layoutOnce(sheet, options, first.ctx.levelSeen).outcome;
}

function layoutOnce(sheet: Sheet, options: LayoutOptions, fixed?: Map<string, number>): { outcome: LayoutOutcome; ctx: InternalContext } {
  const defaults = options.structureDefaults ?? structureDefaultsOf(sheet);
  const ctx = newContext({ ...options, structureDefaults: defaults });
  if (fixed) ctx.levelFixed = fixed;
  if (foldsRoot(sheet)) ctx.orgRootGap = 50;
  // XMind's default skeleton (no theme, or a colour theme) arcs the stages of a vertical timeline
  if (!hasSkeleton(sheet.theme)) ctx.freeArcs = true;
  const root = sheet.rootTopic;
  const rootEngine = ctx.engineFor(root, defaults?.centralTopic ?? DEFAULT_STRUCTURE);
  const rootSpec = flowSpec(rootEngine);
  const node = build(ctx, root, 'central', 0, rootSpec ? { spec: rootSpec } : { external: rootEngine }, 'right', 'root');
  place(ctx, node, 0, 0);

  let floatIndex = 0;
  for (const f of root.children.detached) {
    const pos = f.position;
    const side: Side = pos && pos.x < 0 ? 'left' : 'right';
    let spec: FlowSpec = { kind: 'logic', dir: side, shape: 'curve' };
    if (f.structureClass) {
      const s = flowSpec(ctx.engineFor(f, DEFAULT_STRUCTURE));
      if (s && s.kind !== 'map') spec = s;
    }
    const fn = build(ctx, f, 'floating', 1, { spec }, side, 'floating');
    // shortcut: a floating topic without a stored position is stacked to the right of the map
    const at = pos ?? { x: node.ext.r + options.hGap * 2 + fn.ext.l, y: floatIndex * (fn.h + options.vGap) };
    floatIndex += 1;
    // a floating topic without text (a circle round a name, a sticker) is drawn on purpose over other topics: leave it where it is
    // a floating topic on a grid (label, bar) belongs on its cells
    const mark = (f.title.trim() === '' && !f.children.attached.length) || (!!pos && ctx.result.grids.some((g) => g.kind === 'grid'));
    const y = pos && !mark ? clearOfTopics([...ctx.result.topics.values()].filter((t) => t.role !== 'floating'), at.x, at.y, fn.ext, options.vGap) : at.y;
    place(ctx, fn, at.x, y, node);
  }

  const r = ctx.result;
  // a folded zone hides the topics inside it (and what hangs on them), like a folded branch does
  // zones as drawn (one that fits its content is drawn from its topics) decide which zones lie inside a folded one
  const placedZones = placeZones(sheet, r.topics);
  const hidden = hiddenByZones(sheet, new Map(placedZones.map((z) => [z.id, z.rect])));
  if (hidden.topics.size) {
    const gone = new Set(hidden.topics);
    for (let more = true; more; ) {
      more = false;
      for (const [id, t] of r.topics) {
        if (!gone.has(id) && t.parentId && gone.has(t.parentId)) {
          gone.add(id);
          more = true;
        }
      }
    }
    for (const id of gone) r.topics.delete(id);
    r.connectors = r.connectors.filter((c) => !gone.has(c.fromId) && !gone.has(c.toId));
    r.boundaries = r.boundaries.filter((b) => !gone.has(b.ownerId));
    r.summaries = r.summaries.filter((s) => !gone.has(s.ownerId) && !gone.has(s.topicId));
  }
  const rects: Rect[] = [...[...r.topics.values()].map((t) => t.rect), ...r.boundaries.map((b) => b.rect)];
  for (const s of r.summaries) {
    for (const p of s.bracket) rects.push({ x: p.x, y: p.y, width: 0, height: 0 });
  }
  for (const g of r.grids) rects.push(g.rect);
  const zones = placedZones.filter((z) => !hidden.zones.has(z.id));
  if (zones.length) {
    r.zones = zones;
    // a folded zone is only its title bar
    for (const z of zones) rects.push({ x: z.rect.x, y: z.rect.y - ZONE_TITLE_HEIGHT - ZONE_TITLE_GAP, width: z.rect.width, height: (z.folded ? 0 : z.rect.height) + ZONE_TITLE_HEIGHT + ZONE_TITLE_GAP });
  }
  const legend = legendOf(sheet);
  const rootRect = r.topics.get(root.id)?.rect;
  if (legend && rootRect) {
    // without a stored position (legend switched on here) it sits 40px right of the map, level with its top
    const map = union(rects);
    const box = legend.position
      ? { x: rootRect.x + rootRect.width / 2 + legend.position.x, y: rootRect.y + rootRect.height / 2 + legend.position.y }
      : { x: map.x + map.width + 40, y: map.y };
    r.legend = { ...box, width: LEGEND_WIDTH, height: legendHeight(legend) };
    rects.push(r.legend);
  }
  r.bounds = union(rects);
  return { outcome: { result: r, warnings: ctx.warnings }, ctx };
}

export function layoutSheet(sheet: Sheet, options: LayoutOptions): LayoutResult {
  return layoutSheetWithWarnings(sheet, options).result;
}

export function isStructureSupported(id: string): boolean {
  return getEngine(id) !== undefined;
}

