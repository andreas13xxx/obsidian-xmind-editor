import type { Point, Topic } from '../model/types';
import type { InternalContext } from './registry';
import type { TopicRole } from './types';
import type { LayoutContext, LayoutEngine, Rect } from './types';

/**
 * Tree table with the title on top (org.xmind.ui.treetable.toptitle), read from "Filmproduktion.xmind" and
 * checked against an XMind screenshot: the central topic is a title bar as wide as the table, and the rest of the
 * tree is a table. Every depth is a column. The children of a topic are rows below each other, to the right of it;
 * a topic is as high as all the rows of its descendants together. A topic without children reaches to the right
 * edge of the table. Topics inside the table that carry the structure themselves (XMind writes it on them too) are
 * part of the same table.
 *
 * shortcut: callouts, summaries, boundaries and floating topics of the table are not laid out (a warning says so).
 *
 * Column width is the largest `customWidth` of the cells in it (120px when none has one). Row height is the
 * tallest single-row cell, at least MIN_ROW_H.
 */
export const TREETABLE_IDS = ['org.xmind.ui.treetable.toptitle'];
/**
 * Tree table with the title at the left (org.xmind.ui.treetable, Koordination der bevorstehenden Version 1.0.xmind): the
 * title is a column as high as the table; the columns of the body are wider than under a top title.
 */
export const TREETABLE_LEFT_IDS = ['org.xmind.ui.treetable'];
/** The same table with the title column at the right (org.xmind.ui.treetable.righttitle, XMind 27 screenshot of Strukturen-Test-2.xmind). */
export const TREETABLE_RIGHT_IDS = ['org.xmind.ui.treetable.righttitle'];
/** The title as a bar under the table (org.xmind.ui.treetable.bottomtitle, XMind 27 screenshot at 100 %): leaves are right-aligned; rows 50px, a row of a main topic at least 63px, the first column 157px, the others 107px, the bar 121px. */
export const TREETABLE_BOTTOM_IDS = ['org.xmind.ui.treetable.bottomtitle'];
const BOTTOM_FIRST_COL_W = 157;
const BOTTOM_COL_W = 107;
const BOTTOM_ROW_H = 50;
const BOTTOM_MAIN_ROW_H = 63;
const BOTTOM_TITLE_H = 121;
const LEFT_TITLE_W = 420;
const LEFT_COL_W = 360;
/** With the title at the right (XMind 27 screenshot: columns about 2.5 rows wide, the title 7.4 rows) the table is compact. */
const RIGHT_TITLE_W = 340;

const DEFAULT_COL_W = 120;
const MIN_ROW_H = 44;
const MIN_TITLE_H = 70;
/** Space a cell keeps above and below its text, beyond the topic's own padding (XMind rows: one text line 43px, three lines 86px). */
const CELL_VPAD = 18;
/** Space between the cell edge and its text. */
export const CELL_INSET = 12;
/** Room around a cell's text in a table inside another structure. */
const INNER_PAD = 8;

interface Cell {
  topic: Topic;
  col: number;
  row: number;
  rows: number;
  /** Reaches to the last column (a topic without children). */
  leaf: boolean;
}

interface Plan {
  cells: Cell[];
  colCount: number;
  colW: number[];
  colX: number[];
  rowH: number[];
  rowY: number[];
  width: number;
  titleH: number;
  /** Width of a title column at the left or right (0 for a title bar). */
  titleW: number;
  bodyH: number;
  span: (c: Cell) => number;
}

/** The cells right under a title that is the central topic are main topics; under a main topic they are subtopics. */
function plan(ctx: LayoutContext, topic: Topic, titleRole: TopicRole, left = false, right = false, bottom = false): Plan {
    const cells: Cell[] = [];
    let rowCount: number;
    let colCount = 0;
    const lay = (t: Topic, col: number, row: number): number => {
      const kids = t.folded ? [] : t.children.attached;
      colCount = Math.max(colCount, col + 1);
      if (!kids.length) {
        cells.push({ topic: t, col, row, rows: 1, leaf: true });
        return 1;
      }
      const cell: Cell = { topic: t, col, row, rows: 0, leaf: false };
      cells.push(cell);
      let r = row;
      for (const k of kids) r += lay(k, col + 1, r);
      cell.rows = r - row;
      return cell.rows;
    };
    let r0 = 0;
    for (const k of topic.children.attached) r0 += lay(k, 0, r0);
    rowCount = r0;

    // column widths: the widest declared width among the cells that end in the column
    const colW: number[] = Array.from({ length: Math.max(1, colCount) }, () => 0);
    for (const c of cells) {
      const w = c.topic.customWidth;
      if (w !== undefined && !c.leaf) colW[c.col] = Math.max(colW[c.col] as number, w);
      else if (w !== undefined && c.col === colCount - 1) colW[c.col] = Math.max(colW[c.col] as number, w);
    }
    // a table inside another structure is as compact as its texts (XMind 27, tables.xmind: "Zeitplan" as a branch of a map)
    const inner = titleRole !== 'central';
    if (inner) {
      for (const c of cells) {
        if (!c.leaf || c.col === colCount - 1) colW[c.col] = Math.max(colW[c.col] as number, ctx.measure(c.topic, 'sub').width + INNER_PAD * 2);
      }
    }
    // a table with the title at the left and no stored widths: XMind 27 fits every column to its texts (treetable in structures-xmind27.xmind)
    const fit = left && !right && !inner;
    if (fit) {
      for (const c of cells) {
        if (c.leaf && c.col !== colCount - 1) continue;
        const role = c.col === 0 && titleRole === 'central' ? 'main' : 'sub';
        if (c.topic.customWidth === undefined) colW[c.col] = Math.max(colW[c.col] as number, ctx.measure(c.topic, role).width + CELL_INSET * 2); // the text needs its inset, or it wraps
      }
    }
    for (let i = 0; i < colW.length; i++) if (!colW[i]) colW[i] = bottom ? (i === 0 ? BOTTOM_FIRST_COL_W : BOTTOM_COL_W) : left && !right ? LEFT_COL_W : DEFAULT_COL_W;
    if (inner && !left) {
      // the title bar is at least as wide as its own box
      const need = ctx.measure(topic, titleRole).width - colW.reduce((a, b) => a + b, 0);
      if (need > 0) colW[colW.length - 1] = (colW[colW.length - 1] as number) + need;
    }
    const width = colW.reduce((a, b) => a + b, 0);
    const colX: number[] = [];
    let x = 0;
    for (const w of colW) {
      colX.push(x);
      x += w;
    }
    const span = (c: Cell): number => {
      const to = c.leaf ? colCount : c.col + 1;
      let w = 0;
      for (let i = c.col; i < to; i++) w += colW[i] as number;
      return w;
    };

    // row heights
    const rowH: number[] = Array.from({ length: rowCount }, () => (inner ? 0 : bottom ? BOTTOM_ROW_H : MIN_ROW_H));
    const heights = new Map<string, number>();
    for (const c of cells) {
      const role = c.col === 0 && titleRole === 'central' ? 'main' : 'sub';
      const m = ctx.measure(c.topic, role, { textWidth: Math.max(20, span(c) - CELL_INSET * 2) });
      const h = m.height + (m.below ?? 0) + (inner ? INNER_PAD : CELL_VPAD);
      heights.set(c.topic.id, h);
      if (c.rows === 1) rowH[c.row] = Math.max(rowH[c.row] as number, h, bottom && c.col === 0 ? BOTTOM_MAIN_ROW_H : 0);
    }
    // a tall cell over several rows widens its last row
    for (const c of cells) {
      if (c.rows <= 1) continue;
      let sum = 0;
      for (let i = c.row; i < c.row + c.rows; i++) sum += rowH[i] as number;
      const need = heights.get(c.topic.id) as number;
      if (need > sum) rowH[c.row + c.rows - 1] = (rowH[c.row + c.rows - 1] as number) + (need - sum);
    }
    const rowY: number[] = [];
    let y = 0;
    for (const h of rowH) {
      rowY.push(y);
      y += h;
    }

    const titleW = !left ? 0 : right ? RIGHT_TITLE_W : fit ? ctx.measure(topic, titleRole).width + CELL_INSET * 4 : LEFT_TITLE_W;
    const title = ctx.measure(topic, titleRole, { textWidth: Math.max(20, (left ? titleW : width) - CELL_INSET * 2) });
    // a left title is a column as high as the body (at least its own text)
    const minTitle = inner ? 0 : MIN_TITLE_H;
    const titleH = left ? Math.max(minTitle, title.height, y) : Math.max(bottom && !inner ? BOTTOM_TITLE_H : minTitle, title.height);
    return { cells, colCount, colW, colX, rowH, rowY, width, titleH, titleW, bodyH: y, span };
}

function makeEngine(ids: string[], left: boolean, titleRight = false, bottom = false): LayoutEngine {
  return {
  ids,
  /** The whole table (title bar and body), so a parent structure can reserve the room. */
  size(ctx: LayoutContext, topic: Topic, role: TopicRole) {
    const p = plan(ctx, topic, role, left, titleRight, bottom);
    return left ? { width: p.titleW + p.width, height: p.titleH } : { width: p.width, height: p.titleH + p.bodyH };
  },
  /** `origin` is the centre of the whole table. */
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const titleRole = ctx.result.topics.get(topic.id)?.role ?? 'central';
    const { cells, colX, rowH, rowY, width, titleH, titleW: tw, bodyH, span } = plan(ctx, topic, titleRole, left, titleRight, bottom);
    const totalW = width + tw;
    const totalH = left ? titleH : titleH + bodyH;
    const x0 = origin.x - totalW / 2;
    const top = origin.y - totalH / 2;
    const titleRect: Rect = left ? { x: titleRight ? x0 + width : x0, y: top, width: tw, height: titleH } : { x: x0, y: bottom ? top + bodyH : top, width, height: titleH };
    const placedRoot = ctx.result.topics.get(topic.id);
    if (placedRoot) {
      placedRoot.rect = titleRect;
      placedRoot.textWidth = Math.max(20, titleRect.width - CELL_INSET * 2);
      placedRoot.inGrid = true;
      placedRoot.alignStart = true;
      placedRoot.textInset = CELL_INSET;
      placedRoot.markersAside = CELL_INSET;
    }

    for (const c of [topic, ...cells.map((x) => x.topic)]) {
      const extra = c.children.callout.length + c.children.summary.length + (c === topic ? 0 : c.children.detached.length) + c.boundaries.length;
      if (extra) (ctx as Partial<InternalContext>).warnings?.push(`Tree table topic "${c.title}" (topic ${c.id}) has callouts, summaries, boundaries or floating topics; they are not shown yet.`);
    }
    const lines: Rect[] = [];
    const body = left || bottom ? top : top + titleH;
    const bodyX = titleRight ? x0 : x0 + tw;
    const parents = new Map<string, string>();
    const stack: Array<{ id: string; col: number }> = [{ id: topic.id, col: -1 }];
    for (const c of cells) {
      while (stack.length > 1 && (stack[stack.length - 1] as { col: number }).col >= c.col) stack.pop();
      parents.set(c.topic.id, (stack[stack.length - 1] as { id: string }).id);
      stack.push({ id: c.topic.id, col: c.col });
      const rect: Rect = {
        x: bodyX + (colX[c.col] as number),
        y: body + (rowY[c.row] as number),
        width: span(c),
        height: rowH.slice(c.row, c.row + c.rows).reduce((a, b) => a + b, 0),
      };
      lines.push(rect);
      ctx.result.topics.set(c.topic.id, {
        topic: c.topic,
        role: c.col === 0 && titleRole === 'central' ? 'main' : 'sub',
        depth: c.col + 1,
        rect,
        parentId: parents.get(c.topic.id),
        side: 'right',
        textWidth: Math.max(20, rect.width - CELL_INSET * 2),
        alignStart: true,
        textInset: CELL_INSET,
        inGrid: true,
        // XMind 27 right-aligns the leaves of every tree table (screenshot of treetable.toptitle in structures.xmind; the other titles were seen before)
        ...(c.leaf && { textAlign: 'right' as const }),
      });
    }
    const tableRect: Rect = { x: x0, y: top, width: totalW, height: totalH };
    ctx.result.grids.push({ kind: 'tree-table', owner: topic.id, rect: tableRect, title: titleRect, columns: [], rows: [], lines });
  },
};
}

export const treetableEngine: LayoutEngine = makeEngine(TREETABLE_IDS, false);
export const treetableLeftEngine: LayoutEngine = makeEngine(TREETABLE_LEFT_IDS, true);
export const treetableRightEngine: LayoutEngine = makeEngine(TREETABLE_RIGHT_IDS, true, true);
export const treetableBottomEngine: LayoutEngine = makeEngine(TREETABLE_BOTTOM_IDS, false, false, true);
