import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, Rect } from './types';
import type { InternalContext } from './registry';

/**
 * Grid structure (org.xmind.ui.grid), read from "Supply Chain Optimization.xmind" (XMind 27) and its thumbnail:
 * the central topic is a title above the grid; its attached topics are the cells, laid out row by row in
 * `grid-number-of-columns` columns. Floating topics (labels, bars) sit on the grid where the file puts them.
 *
 * Sizes measured on the thumbnail: a cell is 201px wide and 77px high; the title is centred over the grid and sits
 * directly above it. Cells are outlined in the central topic's line colour. A cell is never narrower than the default
 * (its `customWidth` only widens the column); a row is as high as its tallest cell.
 *
 * shortcut: cells with sub-topics lay out only the cell itself; `grid-cell-*` styles other than the content
 * alignment and the border width/pattern are not read.
 */
export const GRID_IDS = ['org.xmind.ui.grid'];

const CELL_W = 201;
const CELL_H = 77;
const DEFAULT_COLUMNS = 3;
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

/** Number of columns of a grid: the extended style of the central topic, at least 1. */
export function gridColumns(topic: Topic): number {
  const n = Number.parseInt(extendedStyle(topic)['grid-number-of-columns'] ?? '', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_COLUMNS) : DEFAULT_COLUMNS;
}

export const gridEngine: LayoutEngine = {
  ids: GRID_IDS,
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const cells = topic.children.attached;
    const nested = cells.find((c) => c.children.attached.length);
    if (nested) (ctx as Partial<InternalContext>).warnings?.push(`Grid cell "${nested.title}" (topic ${nested.id}) has sub-topics; they are not shown yet.`);
    const cols = gridColumns(topic);
    const rowCount = Math.ceil(cells.length / cols);
    const sizes = cells.map((c) => ctx.measure(c, 'main', { textWidth: CELL_W - 24 }));
    const colW = Array.from({ length: cols }, (_, ci) => {
      let w = CELL_W;
      cells.forEach((c, i) => {
        if (i % cols === ci && typeof c.extra['customWidth'] === 'number') w = Math.max(w, c.extra['customWidth']);
      });
      return w;
    });
    const rowH = Array.from({ length: rowCount }, (_, ri) => {
      let h = CELL_H;
      for (let ci = 0; ci < cols; ci++) h = Math.max(h, (sizes[ri * cols + ci]?.height ?? 0) + 16);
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
    };
  },
};
