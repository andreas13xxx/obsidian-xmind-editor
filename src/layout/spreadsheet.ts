import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, Rect, TopicRole } from './types';
import { build, place } from './flow';
import type { Node } from './flow';

/**
 * Spreadsheet structure (org.xmind.ui.spreadsheet), read from "Stimmungsverfolger einer Woche.xmind":
 * the central topic is the title bar, its main topics are the rows, and the columns are named in the
 * `org.xmind.ui.spreadsheet` extension of the central topic. A subtopic of a row sits in the column whose name
 * is among its labels. The header row and the grid lines are drawn from `LayoutResult.grid`.
 *
 * shortcut: only a spreadsheet as the central topic's structure is handled (one grid per sheet, depths 1 and 2).
 * Sub-topics of a cell hang to its right like a logic chart (XMind 27, Strukturen-Test.xmind) and widen the column
 * when they need room.
 */
export const SPREADSHEET_ID = 'org.xmind.ui.spreadsheet';

/**
 * Sizes measured on the thumbnail of "Stimmungsverfolger einer Woche.xmind" (XMind 27): every column is 260px wide
 * and the row heads 250px; cell titles wrap inside their column. The title bar is at least 70px high, the header
 * row 45px. A row is as high as its head or its tallest cell stack.
 */
const MIN_TITLE_H = 70;
const HEADER_H = 45;
const ROW_HEAD_W = 250;
const COL_W = 260;
const CELL_PAD = 8;
const CELL_GAP = 6;
/** Room the topic's own padding takes from the wrap width (sub and main paddings of the renderer, both sides). */
const CELL_TEXT_W = COL_W - CELL_PAD * 2 - 20;
// our fallback font is wider than XMind's own handwriting font, so the head text may use nearly the whole cell
const HEAD_TEXT_W = ROW_HEAD_W - 8;
const ROW_PAD = 16;

/**
 * Column names from the extension. A table written without it (ProjectTemplatex.xmind, from XMind 8) takes the
 * distinct labels of its cells, in order of appearance; empty when there are none.
 */
export function spreadsheetColumns(topic: Topic): string[] {
  const named = columnsOfExtension(topic);
  if (named.length) return named;
  const seen: string[] = [];
  for (const row of topic.children.attached) for (const cell of row.children.attached) for (const l of cell.labels) if (!seen.includes(l)) seen.push(l);
  return seen;
}

function columnsOfExtension(topic: Topic): string[] {
  const exts = topic.extra['extensions'];
  if (!Array.isArray(exts)) return [];
  for (const x of exts as Array<{ provider?: string; content?: unknown }>) {
    if (x?.provider !== SPREADSHEET_ID || !Array.isArray(x.content)) continue;
    for (const c of x.content as Array<{ name?: string; content?: unknown }>) {
      if (c?.name !== 'columns' || !Array.isArray(c.content)) continue;
      return (c.content as Array<{ content?: unknown }>).map((k) => typeof k?.content === 'string' ? k.content : '');
    }
  }
  return [];
}

/** Column of a cell: the first column named among its labels; the first column when none matches. */
function columnOf(kid: Topic, columns: string[]): number {
  const i = columns.findIndex((c) => kid.labels.includes(c));
  return i < 0 ? 0 : i;
}

interface Plan {
  rows: Topic[];
  columns: string[];
  hasCols: boolean;
  cellSize: Map<string, { w: number; h: number; node?: Node; reach: number; underline?: boolean }>;
  heads: Array<{ width: number; height: number }>;
  headW: number;
  colW: number[];
  rowH: number[];
  width: number;
  height: number;
  TITLE_H: number;
}

function plan(ctx: LayoutContext, topic: Topic, role: TopicRole): Plan {
    const rows = topic.children.attached;
    const names = spreadsheetColumns(topic);
    // cells without named columns still need a column to sit in
    const columns = names.length || !rows.some((r) => r.children.attached.length) ? names : [''];
    const hasCols = columns.length > 0;

    const cellSize = new Map<string, { w: number; h: number; node?: Node; reach: number; underline?: boolean }>();
    for (const row of rows) {
      for (const cell of row.children.attached) {
        if (cell.children.attached.length) {
          // a cell with sub-topics is a small logic chart; the cell keeps its own width and the chart hangs to its right
          const node = build(ctx, cell, 'sub', 2, { spec: { kind: 'logic', dir: 'right', shape: 'rounded-elbow' } }, 'right', 'child');
          cellSize.set(cell.id, { w: node.w, h: node.ext.t + node.ext.b, node, reach: node.w / 2 + node.ext.r });
          continue;
        }
        const m = ctx.measure(cell, 'sub', { textWidth: CELL_TEXT_W });
        cellSize.set(cell.id, { w: m.width, h: m.height + (m.below ?? 0), reach: 0, ...(m.underline && { underline: true }) });
      }
    }
    const heads = rows.map((r) => ctx.measure(r, 'main', hasCols ? { textWidth: HEAD_TEXT_W } : undefined));
    const rootSize = ctx.measure(topic, role);
    // Without columns (an empty table) the rows are as wide as the widest row head or the title.
    const headW = hasCols ? ROW_HEAD_W : Math.max(rootSize.width, ...heads.map((h) => h.width + 24));
    // a column is widened by the widest chart in it
    const colW = columns.map((_, ci) => {
      let w = COL_W;
      for (const row of rows) for (const cell of row.children.attached) if (columnOf(cell, columns) === ci) w = Math.max(w, CELL_PAD * 2 + (cellSize.get(cell.id)?.reach ?? 0));
      return w;
    });
    const width = headW + colW.reduce((a, b) => a + b, 0);
    const title = ctx.measure(topic, role, { textWidth: width - 48 });
    const TITLE_H = Math.max(MIN_TITLE_H, title.height);

    const rowH = rows.map((row, i) => {
      const stacks = columns.map(() => CELL_PAD);
      for (const cell of row.children.attached) {
        const c = columnOf(cell, columns);
        stacks[c] = (stacks[c] as number) + (cellSize.get(cell.id) as { h: number }).h + CELL_GAP;
      }
      const tallest = stacks.length ? Math.max(...stacks.map((s) => s - CELL_GAP + CELL_PAD)) : 0;
      return Math.max(tallest, (heads[i]?.height ?? 0) + ROW_PAD);
    });
    const height = TITLE_H + HEADER_H + rowH.reduce((a, b) => a + b, 0);

    return { rows, columns, hasCols, cellSize, heads, headW, colW, rowH, width, height, TITLE_H };
}

export const spreadsheetEngine: LayoutEngine = {
  ids: [SPREADSHEET_ID],
  /** The whole table, so a parent structure can reserve the room (a table as a branch of a map). */
  size(ctx: LayoutContext, topic: Topic, role: TopicRole) {
    const p = plan(ctx, topic, role);
    return { width: p.width, height: p.height };
  },
  /** `origin` is the centre of the title bar of the central topic; of the whole table for a table inside another structure. */
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const role = ctx.result.topics.get(topic.id)?.role ?? 'central';
    const { rows, columns, hasCols, cellSize, headW, colW, rowH, width, height, TITLE_H } = plan(ctx, topic, role);
    // the table is centred on the origin horizontally, the title bar is centred on it vertically
    const left = origin.x - width / 2;
    const top = role === 'central' ? origin.y - TITLE_H / 2 : origin.y - height / 2;
    const table: Rect = { x: left, y: top, width, height };

    const titleRect: Rect = { x: left, y: top, width, height: TITLE_H };
    const placedRoot = ctx.result.topics.get(topic.id);
    if (placedRoot) {
      placedRoot.rect = titleRect;
      placedRoot.textWidth = width - 48;
      placedRoot.inGrid = true;
    }

    const colX: number[] = [];
    let x = left + headW;
    for (const w of colW) {
      colX.push(x);
      x += w;
    }
    const headerTop = top + TITLE_H;
    const grid = {
      rect: table,
      title: titleRect,
      corner: { x: left, y: headerTop, width: headW, height: HEADER_H },
      columns: columns.map((name, i) => ({ title: name, rect: { x: colX[i] as number, y: headerTop, width: colW[i] as number, height: HEADER_H } })),
      rows: [] as Array<{ topicId: string; rect: Rect }>,
    };

    let y = headerTop + HEADER_H;
    rows.forEach((row, i) => {
      const h = rowH[i] as number;
      grid.rows.push({ topicId: row.id, rect: { x: left, y, width, height: h } });
      ctx.result.topics.set(row.id, {
        topic: row,
        role: 'main',
        depth: 1,
        rect: { x: left, y, width: headW, height: h },
        parentId: topic.id,
        side: 'right',
        ...(hasCols && { textWidth: HEAD_TEXT_W }),
        alignStart: true,
        inGrid: true,
      });
      const used = columns.map(() => y + CELL_PAD);
      for (const cell of row.children.attached) {
        const c = columnOf(cell, columns);
        const size = cellSize.get(cell.id) as { w: number; h: number; node?: Node; underline?: boolean };
        const cy = used[c] as number;
        if (size.node) {
          const cx = (colX[c] as number) + CELL_PAD + size.w / 2;
          place(ctx, size.node, cx, cy + size.node.ext.t);
          const placed = ctx.result.topics.get(cell.id);
          if (placed) {
            placed.parentId = row.id;
            // measured at its natural width by the flow layout: no wrap width here, or the text would wrap differently
            placed.alignStart = true;
            // an underlined cell topic keeps its line (XMind 27: spreadsheet in structures.xmind, Wochenplan in tables.xmind)
            if (!size.node.underline) placed.inGrid = true;
          }
          used[c] = cy + size.h + CELL_GAP;
          continue;
        }
        ctx.result.topics.set(cell.id, {
          topic: cell,
          role: 'sub',
          depth: 2,
          // an underlined cell topic is drawn as text on a line as long as the text (XMind 27:
          // spreadsheet in structures.xmind, Wochenplan in tables.xmind); other cell topics fill the cell
          rect: { x: (colX[c] as number) + CELL_PAD, y: cy, width: size.underline ? size.w : (colW[c] as number) - CELL_PAD * 2, height: size.h },
          parentId: row.id,
          side: 'right',
          textWidth: CELL_TEXT_W,
          alignStart: true,
          ...(!size.underline && { inGrid: true }),
        });
        used[c] = cy + size.h + CELL_GAP;
      }
      y += h;
    });
    const before = ctx.result.grid;
    if (before && before.kind === undefined) {
      // several tables on one sheet (a table as a branch of a map): keep the headers and rows of every one
      const x1 = Math.min(before.rect.x, table.x), y1 = Math.min(before.rect.y, table.y);
      const x2 = Math.max(before.rect.x + before.rect.width, table.x + table.width);
      const y2 = Math.max(before.rect.y + before.rect.height, table.y + table.height);
      before.rect = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
      before.moreTitles = [...(before.moreTitles ?? []), titleRect];
      before.moreTitleOwners = [...(before.moreTitleOwners ?? []), topic.id];
      before.columns.push(...grid.columns);
      before.rows.push(...grid.rows);
      return;
    }
    ctx.result.grid = grid;
  },
};
