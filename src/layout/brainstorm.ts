import type { Point, Topic } from '../model/types';
import type { LayoutContext, LayoutEngine, Rect } from './types';
import { build, place } from './flow';
import type { Node } from './flow';
import { gridColumns } from './grid';

/**
 * Brainstorming grid (org.xmind.ui.grid.brainstorming.root), read from an XMind 27 screenshot of
 * Strukturen-Test-2.xmind: the attached topics are grey cells in `grid-number-of-columns` columns; a cell shows its
 * title at the top left and its sub-topics as boxes with a black shadow, which flow from left to right and wrap.
 *
 * Measured: a column is 430px wide, a row 400px high. The title sits 55px below the cell's top edge and 40px in; the
 * boxes start 93px below the top, 33px in, are at least 164x45 and 30px apart. They wrap when the boxes alone (not their
 * children) no longer fit into the 359px between the paddings; the column grows when the children need more room.
 *
 * The central topic is not drawn (XMind 27 shows only the cells).
 */
export const BRAINSTORM_IDS = ['org.xmind.ui.grid.brainstorming.root'];

const COL_W = 430;
const ROW_H = 400;
const PAD_L = 33;
const PAD_R = 38;
const TITLE_Y = 35;
const TITLE_H = 40;
const TITLE_INSET = 40;
const CARDS_Y = 93;
const CARD_MIN_W = 164;
const CARD_MIN_H = 45;
const CARD_TEXT_PAD = 40;
/** Room above and below a wrapped text (XMind 27: a box with two lines is about 64px high). */
const CARD_VPAD = 14;
const GAP = 30;
const BOTTOM = 30;

export const brainstormEngine: LayoutEngine = {
  ids: BRAINSTORM_IDS,
  layout(ctx: LayoutContext, topic: Topic, origin: Point): void {
    const cells = topic.children.attached;
    const cols = gridColumns(topic);
    const rowCount = Math.ceil(cells.length / cols);
    // the boxes have a minimum size, whatever their text needs
    const cardIds = new Set<string>();
    for (const c of cells) if (!c.folded) for (const s of c.children.attached) cardIds.add(s.id);
    const sized: LayoutContext = {
      ...ctx,
      measure: (t, role, opts) => {
        // a box keeps its width and wraps its text (XMind 27: "Idee mit Unterpunkten" in two lines), unless it has a width of its own
        const m = ctx.measure(t, role, cardIds.has(t.id) && t.customWidth === undefined ? { ...opts, textWidth: Math.min(opts?.textWidth ?? Infinity, CARD_MIN_W - CARD_TEXT_PAD) } : opts);
        // a box is drawn as a card, never as an underline: its lines leave from the middle of its side
        return cardIds.has(t.id) ? { ...m, underline: false, width: Math.max(CARD_MIN_W, m.width + 8), height: Math.max(CARD_MIN_H, m.height + CARD_VPAD) } : m;
      },
    };
    const availW = COL_W - PAD_L - PAD_R;

    interface Block {
      node: Node;
      x: number;
      y: number;
    }
    interface Flow {
      blocks: Block[];
      width: number;
      height: number;
    }
    const flows = cells.map((cell): Flow => {
      const blocks: Block[] = [];
      let x = 0;
      let cardsX = 0;
      let rowTop = 0;
      let rowH = 0;
      let width = 0;
      if (!cell.folded) {
        for (const sub of cell.children.attached) {
          const node = build(sized, sub, 'sub', 2, { spec: { kind: 'logic', dir: 'right', shape: 'rounded-elbow' } }, 'right', 'child');
          const full = node.ext.l + node.ext.r;
          // the boxes of a row share their top edge; sub-topics may reach above it (XMind 27: "x" level with the box's top)
          const high = node.h / 2 + node.ext.b;
          if (cardsX > 0 && cardsX + node.w > availW) {
            x = 0;
            cardsX = 0;
            rowTop += rowH + GAP;
            rowH = 0;
          }
          blocks.push({ node, x, y: rowTop });
          x += full + (node.kids.length ? 0 : GAP);
          cardsX += node.w + GAP;
          rowH = Math.max(rowH, high);
          width = Math.max(width, x - (node.kids.length ? 0 : GAP));
        }
      }
      return { blocks, width, height: rowTop + rowH };
    });

    const colW = Array.from({ length: cols }, (_, ci) => {
      let w = COL_W;
      flows.forEach((f, i) => {
        if (i % cols === ci) w = Math.max(w, f.width + PAD_L + PAD_R);
      });
      return w;
    });
    const rowHs = Array.from({ length: rowCount }, (_, ri) => {
      let h = ROW_H;
      for (let ci = 0; ci < cols; ci++) {
        const f = flows[ri * cols + ci];
        if (f) h = Math.max(h, CARDS_Y + f.height + BOTTOM);
      }
      return h;
    });
    const width = colW.reduce((a, b) => a + b, 0);
    const height = rowHs.reduce((a, b) => a + b, 0);

    const title = ctx.measure(topic, 'central');
    const rootW = typeof topic.extra['customWidth'] === 'number' ? topic.extra['customWidth'] : 0;
    const titleW = Math.max(rootW, title.width);
    const titleRect: Rect = { x: origin.x - titleW / 2, y: origin.y - title.height / 2, width: titleW, height: title.height };
    // XMind 27 does not draw the central topic of a brainstorming grid (screenshot at 100 %): it keeps a thin box on the
    // grid's top edge, so it can still be selected from the keyboard and holds the place of the map's centre
    const placedRoot = ctx.result.topics.get(topic.id);
    if (placedRoot) {
      placedRoot.rect = { x: titleRect.x, y: titleRect.y + titleRect.height - 1, width: titleRect.width, height: 1 };
      placedRoot.look = 'hidden';
      if (rootW) placedRoot.textWidth = rootW;
    }

    const left = origin.x - width / 2;
    const top = titleRect.y + titleRect.height;
    const lines: Rect[] = [];
    let y = top;
    for (let ri = 0; ri < rowCount; ri++) {
      let x = left;
      for (let ci = 0; ci < cols; ci++) {
        const i = ri * cols + ci;
        const rect: Rect = { x, y, width: colW[ci] as number, height: rowHs[ri] as number };
        x += rect.width;
        const cell = cells[i];
        if (!cell) continue;
        lines.push(rect);
        ctx.result.topics.set(cell.id, {
          topic: cell,
          role: 'main',
          depth: 1,
          rect: { x: rect.x, y: rect.y + TITLE_Y, width: rect.width, height: TITLE_H },
          parentId: topic.id,
          side: 'right',
          textWidth: rect.width - 2 * TITLE_INSET,
          alignStart: true,
          textAlign: 'left',
          textInset: TITLE_INSET,
          inGrid: true,
          look: 'title',
        });
        for (const b of (flows[i] as Flow).blocks) {
          place(ctx, b.node, rect.x + PAD_L + b.x + b.node.ext.l, rect.y + CARDS_Y + b.y + b.node.h / 2);
          const placed = ctx.result.topics.get(b.node.topic.id);
          if (placed) {
            placed.parentId = cell.id;
            placed.look = 'card';
            placed.alignStart = true;
            placed.textAlign = 'left';
            placed.textInset = 12;
            // the renderer wraps the text at the same width the layout measured it with
            if (b.node.topic.customWidth === undefined) placed.textWidth = CARD_MIN_W - CARD_TEXT_PAD;
          }
        }
      }
      y += rowHs[ri] as number;
    }
    ctx.result.grids.push({
      kind: 'grid',
      owner: topic.id,
      look: 'brainstorm',
      lineWidth: 1,
      rect: { x: left, y: top, width, height },
      title: { x: left, y: top, width: 0, height: 0 },
      lines,
      columns: [],
      rows: [],
    });
  },
};
