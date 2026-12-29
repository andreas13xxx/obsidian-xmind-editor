import { createTopic } from '../model/types';
import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, PlacedGrid, Rect, TopicRole } from './types';
import type { InternalContext } from './registry';
import { build, place } from './flow';
import type { Node } from './flow';

/**
 * Spreadsheet structure (org.xmind.ui.spreadsheet), read from "Stimmungsverfolger einer Woche.xmind":
 * the central topic is the title bar, its main topics are the rows, and the columns are named in the
 * `org.xmind.ui.spreadsheet` extension of the central topic. A subtopic of a row sits in the column whose name
 * is among its labels. The header row and the grid lines are drawn from its entry in `LayoutResult.grids`.
 *
 * shortcut: only a spreadsheet as the central topic's structure is handled (one grid per sheet, depths 1 and 2).
 * Sub-topics of a cell hang to its right like a logic chart (XMind 27, Strukturen-Test.xmind) and widen the column
 * when they need room.
 */
export const SPREADSHEET_ID = 'org.xmind.ui.spreadsheet';

/**
 * Sizes from XMind 27: tables.xmind ("Wochenplan") shows that a column is as wide as its header or its widest cell,
 * whichever needs more, and the row heads as wide as the widest head; cell titles wrap at CELL_TEXT_W. With
 * "align by level" every column is as wide as the widest ("Stimmungsverfolger einer Woche.xmind": seven columns of
 * 260px). The title bar is at least 70px high, the header row at least 45px. A row is as high as its head or its tallest
 * cell stack.
 */
const MIN_TITLE_H = 70;
const MIN_HEADER_H = 45;
const CELL_PAD = 8;
const CELL_GAP = 6;
/** Room left and right of a column name and of a row head's box. */
const HEAD_PAD = 12;
/** Widest wrapped cell text (Stimmungsverfolger: long cell texts wrap at about 224px). */
const CELL_TEXT_W = 224;
/** Widest wrapped row head text (Stimmungsverfolger: "Ein bisschen niedergeschlagen..." wraps inside a 250px head). */
const HEAD_TEXT_W = 242;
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
  rowRole: TopicRole;
  cellSize: Map<string, { w: number; h: number; node?: Node; reach: number; underline?: boolean }>;
  headW: number;
  colW: number[];
  rowH: number[];
  width: number;
  height: number;
  TITLE_H: number;
  HEADER_H: number;
}

function plan(ctx: LayoutContext, topic: Topic, role: TopicRole, depth: number): Plan {
    const rows = topic.children.attached;
    const names = spreadsheetColumns(topic);
    // cells without named columns still need a column to sit in
    const columns = names.length || !rows.some((r) => r.children.attached.length) ? names : [''];
    const hasCols = columns.length > 0;
    // rows are one level below the title, cells two (main topics and sub-topics under a central title)
    const rowRole: TopicRole = role === 'central' ? 'main' : 'sub';
    // a table inside another structure is as compact as its texts (XMind 27, tables.xmind: "Liste" as a branch of a map)
    const inner = role !== 'central';
    const headPad = inner ? CELL_PAD : HEAD_PAD;
    const rowPad = inner ? CELL_PAD : ROW_PAD;

    const cellSize = new Map<string, { w: number; h: number; node?: Node; reach: number; underline?: boolean }>();
    for (const row of rows) {
      for (const cell of row.children.attached) {
        if (cell.children.attached.length) {
          // a cell with sub-topics is a small logic chart; the cell keeps its own width and the chart hangs to its right
          const node = build(ctx, cell, 'sub', depth + 2, { spec: { kind: 'logic', dir: 'right', shape: 'rounded-elbow' } }, 'right', 'child');
          cellSize.set(cell.id, { w: node.w, h: node.ext.t + node.ext.b, node, reach: node.w / 2 + node.ext.r });
          continue;
        }
        const m = ctx.measure(cell, 'sub', { textWidth: CELL_TEXT_W });
        cellSize.set(cell.id, { w: m.width, h: m.height + (m.below ?? 0), reach: m.width, ...(m.underline && { underline: true }) });
      }
    }
    const heads = rows.map((r) => ctx.measure(r, rowRole, hasCols ? { textWidth: HEAD_TEXT_W } : undefined));
    // a column name is set like a row head (XMind 27, tables.xmind): measure it as one
    const model = rows[0] ?? topic;
    const headers = columns.map((name) => ctx.measure(createTopic(name, { id: `${model.id}#column:${name}`, ...(model.style && { style: model.style }) }), rowRole));
    const rootSize = ctx.measure(topic, role);
    // Without columns (an empty table) the rows are as wide as the widest row head or the title.
    let headW = hasCols ? Math.max(0, ...heads.map((h) => h.width + 2 * headPad)) : Math.max(rootSize.width, ...heads.map((h) => h.width + 24));
    let colW = columns.map((_, ci) => {
      let w = (headers[ci]?.width ?? 0) + 2 * headPad;
      for (const row of rows) for (const cell of row.children.attached) if (columnOf(cell, columns) === ci) w = Math.max(w, CELL_PAD * 2 + (cellSize.get(cell.id)?.reach ?? 0));
      return w;
    });
    // "align by level" makes every column as wide as the widest (second pass of an aligned sheet)
    if ((ctx as Partial<InternalContext>).levelFixed && colW.length) {
      const widest = Math.max(...colW);
      colW = colW.map(() => widest);
    }
    // the title bar holds its title on one line when it can: a narrow table widens its last column (or the heads)
    const short = rootSize.width + 48 - (headW + colW.reduce((a, b) => a + b, 0));
    if (short > 0 && colW.length) colW[colW.length - 1] = (colW[colW.length - 1] as number) + short;
    else if (short > 0) headW += short;
    const width = headW + colW.reduce((a, b) => a + b, 0);
    const title = ctx.measure(topic, role, { textWidth: width - 48 });
    const TITLE_H = Math.max(inner ? 0 : MIN_TITLE_H, title.height);
    const HEADER_H = Math.max(inner ? 0 : MIN_HEADER_H, ...headers.map((h) => h.height + rowPad));

    const rowH = rows.map((row, i) => {
      const stacks = columns.map(() => CELL_PAD);
      for (const cell of row.children.attached) {
        const c = columnOf(cell, columns);
        stacks[c] = (stacks[c] as number) + (cellSize.get(cell.id) as { h: number }).h + CELL_GAP;
      }
      const tallest = stacks.length ? Math.max(...stacks.map((s) => s - CELL_GAP + CELL_PAD)) : 0;
      return Math.max(tallest, (heads[i]?.height ?? 0) + rowPad);
    });
    const height = TITLE_H + HEADER_H + rowH.reduce((a, b) => a + b, 0);

    return { rows, columns, hasCols, rowRole, cellSize, headW, colW, rowH, width, height, TITLE_H, HEADER_H };
}

export const spreadsheetEngine: LayoutEngine = {
  ids: [SPREADSHEET_ID],
  /** The whole table, so a parent structure can reserve the room (a table as a branch of a map). */
  size(ctx: LayoutContext, topic: Topic, role: TopicRole) {
    const p = plan(ctx, topic, role, role === 'central' ? 0 : 1);
    return { width: p.width, height: p.height };
  },
  /** `origin` is the centre of the title bar of the central topic; of the whole table for a table inside another structure. */
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const placedRoot = ctx.result.topics.get(topic.id);
    const role = placedRoot?.role ?? 'central';
    const depth = placedRoot?.depth ?? 0;
    const { rows, columns, hasCols, rowRole, cellSize, headW, colW, rowH, width, height, TITLE_H, HEADER_H } = plan(ctx, topic, role, depth);
    // the table is centred on the origin horizontally, the title bar is centred on it vertically
    const left = origin.x - width / 2;
    const top = role === 'central' ? origin.y - TITLE_H / 2 : origin.y - height / 2;
    const table: Rect = { x: left, y: top, width, height };

    const titleRect: Rect = { x: left, y: top, width, height: TITLE_H };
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
    const grid: PlacedGrid = {
      owner: topic.id,
      rect: table,
      lines: [],
      title: titleRect,
      corner: { x: left, y: headerTop, width: headW, height: HEADER_H },
      columns: columns.map((name, i) => ({ title: name, rect: { x: colX[i] as number, y: headerTop, width: colW[i] as number, height: HEADER_H } })),
      rows: [],
    };

    let y = headerTop + HEADER_H;
    rows.forEach((row, i) => {
      const h = rowH[i] as number;
      grid.rows.push({ topicId: row.id, rect: { x: left, y, width, height: h } });
      // every body cell has its own outline (XMind 27, tables.xmind: lines between the columns of every row)
      columns.forEach((_, ci) => grid.lines?.push({ x: colX[ci] as number, y, width: colW[ci] as number, height: h }));
      ctx.result.topics.set(row.id, {
        topic: row,
        role: rowRole,
        depth: depth + 1,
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
          depth: depth + 2,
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
    ctx.result.grids.push(grid);
  },
};
