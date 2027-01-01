import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, Rect, TopicRole } from './types';
import { build, place } from './flow';
import type { Node } from './flow';

/**
 * Grid structure (org.xmind.ui.grid), read from "Supply Chain Optimization.xmind" (XMind 27) and XMind 27 screenshots
 * of test/suite/tables.xmind: the title sits above the grid; its attached topics are the cells, laid out row by row in
 * `grid-number-of-columns` columns. Floating topics (labels, bars) sit on the grid where the file puts them.
 *
 * Every cell holds its topic as a box of its own size, with its sub-topics hanging to the right like a logic chart. A
 * column is as wide as its widest cell content plus the padding, a row as high as its tallest (tables.xmind: "Zelle 2"
 * in a narrow column next to the wide "Zelle 3" chart). Supply Chain's wide cells come from the cells' `customWidth`.
 *
 * Read: `grid-cell-content-align` (cell; `center` centres the box, otherwise it sits at the top left),
 * `grid-cell-border-line-width` and `grid-cell-border-line-pattern` (title topic).
 */
export const GRID_IDS = ['org.xmind.ui.grid'];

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
 * Number of columns of a grid: the extended style of the title topic, at least 1. Without one XMind 27 uses 2 columns
 * (tables.xmind: 4 and 7 cells; Pruefungen-Test.xmind: 3 cells). Strukturen-Test-2.xmind's 5 cells in 3 columns
 * carry the number in the file.
 */
export function gridColumns(topic: Topic): number {
  const n = Number.parseInt(extendedStyle(topic)['grid-number-of-columns'] ?? '', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_COLUMNS) : Math.max(1, Math.min(2, topic.children.attached.length));
}

interface Plan {
  cells: Topic[];
  cols: number;
  charts: Node[];
  colW: number[];
  rowH: number[];
  width: number;
  height: number;
  title: { width: number; height: number };
  rootW: number;
  padX: number;
  padY: number;
}

/** Sizes of the grid under `topic`; its cells are one level below it (main topics under a central title, else sub-topics). */
function plan(ctx: LayoutContext, topic: Topic, role: TopicRole, depth: number): Plan {
  const cells = topic.children.attached;
  const cols = gridColumns(topic);
  const rowCount = Math.ceil(cells.length / cols);
  const kidRole: TopicRole = role === 'central' ? 'main' : 'sub';
  // a grid inside another structure keeps less room round its cells (XMind 27, tables.xmind: "Raster" as a branch of a map)
  const padX = role === 'central' ? CELL_PAD_X : CELL_PAD_X / 2;
  const padY = role === 'central' ? CELL_PAD_Y : CELL_PAD_Y / 2;
  const charts = cells.map((c) => build(ctx, c, kidRole, depth + 1, { spec: { kind: 'logic', dir: 'right', shape: 'rounded-elbow' } }, 'right', 'child'));
  const colW = Array.from({ length: cols }, (_, ci) => {
    let w = 0;
    charts.forEach((chart, i) => {
      if (i % cols === ci) w = Math.max(w, chart.ext.l + chart.ext.r + 2 * padX);
    });
    return w;
  });
  const rowH = Array.from({ length: rowCount }, (_, ri) => {
    let h = 0;
    for (let ci = 0; ci < cols; ci++) {
      const chart = charts[ri * cols + ci];
      if (chart) h = Math.max(h, chart.ext.t + chart.ext.b + 2 * padY);
    }
    return h;
  });
  const rootW = topic.customWidth ?? 0;
  const m = ctx.measure(topic, role, rootW ? { textWidth: rootW } : undefined);
  // a title with a width of its own makes the columns equally wide: the grid reaches one cell padding beyond the title
  // on each side (XMind 27 screenshot of "Raster mit Balken" in tables.xmind: title 600, grid about 647, three equal columns)
  if (rootW) {
    const target = Math.max(rootW, m.width) + 2 * padX;
    if (colW.reduce((a, b) => a + b, 0) < target) {
      const even = Math.max(target / colW.length, ...colW);
      for (let i = 0; i < colW.length; i++) colW[i] = even;
    }
  }
  return {
    cells,
    cols,
    charts,
    colW,
    rowH,
    width: colW.reduce((a, b) => a + b, 0),
    height: rowH.reduce((a, b) => a + b, 0),
    title: { width: Math.max(rootW, m.width), height: m.height },
    rootW,
    padX,
    padY,
  };
}

export const gridEngine: LayoutEngine = {
  ids: GRID_IDS,
  /** The title and the grid under it, so a parent structure can reserve the room (a grid as a branch of a map). */
  size(ctx: LayoutContext, topic: Topic, role: TopicRole) {
    const p = plan(ctx, topic, role, role === 'central' ? 0 : 1);
    return { width: Math.max(p.width, p.title.width), height: p.title.height + p.height };
  },
  /** `origin` is the centre of the title for the central topic; of the whole block (title and grid) for a grid inside another structure. */
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const placedRoot = ctx.result.topics.get(topic.id);
    const role = placedRoot?.role ?? 'central';
    const { cells, cols, charts, colW, rowH, width, height, title, rootW, padX, padY } = plan(ctx, topic, role, placedRoot?.depth ?? 0);
    const titleY = role === 'central' ? origin.y - title.height / 2 : origin.y - (title.height + height) / 2;
    const titleRect: Rect = { x: origin.x - title.width / 2, y: titleY, width: title.width, height: title.height };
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
    for (let ri = 0; ri < rowH.length; ri++) {
      for (let ci = 0; ci < cols; ci++) {
        const rect: Rect = { x: colX[ci] as number, y, width: colW[ci] as number, height: rowH[ri] as number };
        lines.push(rect);
        const cell = cells[ri * cols + ci];
        const chart = charts[ri * cols + ci];
        if (!cell || !chart) continue;
        // XMind 27 (tables.xmind, "Raster mit Zellstilen"): `center` centres the box in its cell, else it sits at the top left
        const center = extendedStyle(cell)['grid-cell-content-align'] === 'center';
        const cw = chart.ext.l + chart.ext.r;
        const ch = chart.ext.t + chart.ext.b;
        const cx = center ? rect.x + (rect.width - cw) / 2 : rect.x + padX;
        const cy = center ? rect.y + (rect.height - ch) / 2 : rect.y + padY;
        place(ctx, chart, cx + chart.ext.l, cy + chart.ext.t);
        const placed = ctx.result.topics.get(cell.id);
        if (placed) placed.parentId = topic.id;
      }
      y += rowH[ri] as number;
    }
    ctx.result.grids.push({
      kind: 'grid',
      owner: topic.id,
      rect: { x: Math.min(left, titleRect.x), y: titleRect.y, width: Math.max(left + width, titleRect.x + title.width) - Math.min(left, titleRect.x), height: title.height + height },
      title: titleRect,
      lines,
      columns: [],
      rows: [],
      ...(Number.isFinite(lineWidth) && lineWidth > 0 ? { lineWidth } : {}),
      ...(style['grid-cell-border-line-pattern'] ? { linePattern: style['grid-cell-border-line-pattern'] } : {}),
    });
  },
};
