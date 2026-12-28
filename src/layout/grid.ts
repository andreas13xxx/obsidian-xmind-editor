import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, Rect } from './types';
import { build, place } from './flow';
import type { Node } from './flow';

/**
 * Grid structure (org.xmind.ui.grid), read from "Supply Chain Optimization.xmind" (XMind 27) and its thumbnail:
 * the central topic is a title above the grid; its attached topics are the cells, laid out row by row in
 * `grid-number-of-columns` columns. Floating topics (labels, bars) sit on the grid where the file puts them.
 *
 * Sizes measured on the thumbnail: a cell is 201px wide and 77px high; the title is centred over the grid and sits
 * directly above it. Cells are outlined in the central topic's line colour. A cell is never narrower than the default
 * (its `customWidth` only widens the column); a row is as high as its tallest cell.
 *
 * Sub-topics of a cell hang to its right like a logic chart (as in the spreadsheet); the column and row grow to hold
 * them.
 *
 * Read: `grid-cell-content-align` (cell), `grid-cell-border-line-width` and `grid-cell-border-line-pattern` (central
 * topic). shortcut: `grid-cell-fill-pattern` is not read; a cell's fill comes from its topic style.
 */
export const GRID_IDS = ['org.xmind.ui.grid'];

const CELL_W = 201;
const CELL_H = 77;
/** Space between a cell's edge and its content, measured on an XMind 27 screenshot (box 24px from the left edge, rows 36px above and below). */
const CELL_PAD_X = 24;
const CELL_PAD_Y = 18;
/** A file may carry any number; more columns than this are not a grid anyone draws. */
const MAX_COLUMNS = 64;
const EXTENDED_STYLE = 'org.xmind.ui.extended-style';

/** The `org.xmind.ui.extended-style` values of a topic (empty when it has none). */
export function extendedStyle(topic: Topic): Record<string, string> {
  const exts = topic.extra['extensions'];
  if (!Array.isArray(exts)) return {};
  for (const x of exts as Array<{ provider?: string; content?: unknown }>) {
    if (x?.provider === EXTENDED_STYLE && x.content && typeof x.content === 'object') return x.content as Record<string, string>;
  }
  return {};
}

/**
 * Number of columns of a grid: the extended style of the central topic, at least 1. Without one XMind 27 makes the grid
 * about square: 5 cells in 3 columns, 3 cells in 2 (Strukturen-Test-2.xmind, Pruefungen-Test.xmind).
 */
export function gridColumns(topic: Topic): number {
  const n = Number.parseInt(extendedStyle(topic)['grid-number-of-columns'] ?? '', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_COLUMNS) : Math.max(1, Math.ceil(Math.sqrt(topic.children.attached.length)));
}

export const gridEngine: LayoutEngine = {
  ids: GRID_IDS,
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const cells = topic.children.attached;
    const cols = gridColumns(topic);
    const rowCount = Math.ceil(cells.length / cols);
    const sizes = cells.map((c) => ctx.measure(c, 'main', { textWidth: CELL_W - 24 }));
    // a cell with sub-topics is a small logic chart; the cell keeps its own width and the chart hangs to its right
    const charts = new Map<string, Node>();
    for (const c of cells) {
      // a cell without a style of its own (not made by a template) holds its topic as a box of natural size, like XMind draws it
      const natural = Object.keys(extendedStyle(c)).length === 0;
      if (c.children.attached.length || natural) charts.set(c.id, build(ctx, c, 'main', 1, { spec: { kind: 'logic', dir: 'right', shape: 'rounded-elbow' } }, 'right', 'child'));
    }
    const colW = Array.from({ length: cols }, (_, ci) => {
      let w = CELL_W;
      cells.forEach((c, i) => {
        if (i % cols !== ci) return;
        if (typeof c.extra['customWidth'] === 'number') w = Math.max(w, c.extra['customWidth']);
        const chart = charts.get(c.id);
        if (chart) w = Math.max(w, chart.ext.l + chart.ext.r + 2 * CELL_PAD_X);
      });
      return w;
    });
    const rowH = Array.from({ length: rowCount }, (_, ri) => {
      let h = CELL_H;
      for (let ci = 0; ci < cols; ci++) {
        const chart = charts.get(cells[ri * cols + ci]?.id ?? '');
        h = Math.max(h, (sizes[ri * cols + ci]?.height ?? 0) + 16, chart ? chart.ext.t + chart.ext.b + 2 * CELL_PAD_Y : 0);
      }
      return h;
    });
    const width = colW.reduce((a, b) => a + b, 0);
    const height = rowH.reduce((a, b) => a + b, 0);

    const rootW = typeof topic.extra['customWidth'] === 'number' ? topic.extra['customWidth'] : 0;
    const title = ctx.measure(topic, 'central', rootW ? { textWidth: rootW } : undefined);
    const titleW = Math.max(rootW, title.width);
    const titleRect: Rect = { x: origin.x - titleW / 2, y: origin.y - title.height / 2, width: titleW, height: title.height };
    const placedRoot = ctx.result.topics.get(topic.id);
    if (placedRoot) {
      placedRoot.rect = titleRect;
      if (rootW) placedRoot.textWidth = rootW;
    }

    const left = origin.x - width / 2;
    const top = titleRect.y + titleRect.height;
    const colX: number[] = [];
    let x = left;
    for (const w of colW) {
      colX.push(x);
      x += w;
    }
    const style = extendedStyle(topic);
    const lineWidth = Number.parseFloat(style['grid-cell-border-line-width'] ?? '');
    const lines: Rect[] = [];
    let y = top;
    for (let ri = 0; ri < rowCount; ri++) {
      for (let ci = 0; ci < cols; ci++) {
        const cell = cells[ri * cols + ci];
        const rect: Rect = { x: colX[ci] as number, y, width: colW[ci] as number, height: rowH[ri] as number };
        lines.push(rect);
        if (!cell) continue;
        const chart = charts.get(cell.id);
        if (chart) {
          // the chart's own layout places the cell; the whole chart sits at the cell's left edge, vertically centred
          place(ctx, chart, rect.x + CELL_PAD_X + chart.ext.l, rect.y + rect.height / 2 + (chart.ext.t - chart.ext.b) / 2);
          const placed = ctx.result.topics.get(cell.id);
          if (placed) placed.parentId = topic.id;
          continue;
        }
        const align = extendedStyle(cell)['grid-cell-content-align'];
        ctx.result.topics.set(cell.id, {
          topic: cell,
          role: 'main',
          depth: 1,
          rect,
          parentId: topic.id,
          side: 'right',
          textWidth: rect.width - 24,
          inGrid: true,
          ...(align === 'top-left' ? { alignStart: true, textAlign: 'left' as const } : { textAlign: 'center' as const }),
        });
      }
      y += rowH[ri] as number;
    }
    ctx.result.grid = {
      kind: 'grid',
      rect: { x: Math.min(left, titleRect.x), y: titleRect.y, width: Math.max(left + width, titleRect.x + titleW) - Math.min(left, titleRect.x), height: title.height + height },
      title: titleRect,
      lines,
      columns: [],
      rows: [],
      ...(Number.isFinite(lineWidth) && lineWidth > 0 ? { lineWidth } : {}),
      ...(style['grid-cell-border-line-pattern'] ? { linePattern: style['grid-cell-border-line-pattern'] } : {}),
    };
  },
};
