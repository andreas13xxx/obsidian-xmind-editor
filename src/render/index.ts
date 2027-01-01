import { SPREADSHEET_ID, spreadsheetColumns } from '../layout/spreadsheet';
import { extendedStyle } from '../layout/grid';
import type { ConnectorShape, LayoutResult, MeasureFn, MeasureOpts, PlacedGrid, PlacedTopic, PlacedZone, Rect, Size, TopicRole } from '../layout/types';
import { ZONE_TITLE_GAP, ZONE_TITLE_HEIGHT } from '../layout/zones';
import type { Point, Sheet, StyleProps, Topic, Workbook } from '../model/types';
import { hasSkeleton, hasTopicTheme } from '../model/types';
import { type TextWidthFn, DEFAULT_IMAGE, ICON, imageFit, layoutContent } from './content';
import { LEGEND_HEAD, LEGEND_ROW, LEGEND_WIDTH, legendHeight, legendOf } from '../model/legend';
import { drawIcon, indicatorIcon, markerIcon, progressIcon } from './icons';
import { SHAPE_SIZE, arrowHead, bracePath, connectorPath, cubicAt, dashFor, handDrawnRect, polylinePath, rectEdgePoint, roundedRectPath, shapePath, taperedPath } from './shapes';
import {
  type Palette,
  type LinePattern,
  type ResolvedStyle,
  parseLinePattern,
  type SheetIndex,
  type StyleEnv,
  buildSheetIndex,
  contrastOn,
  isDarkColor,
  isSet,
  livePalette,
  normColor,
  pick,
  resolveLineStyle,
  applyTextTransform,
  resolveStyle,
  withoutSubtreeLine,
  staticPalette,
  toPx,
  toWidth,
} from './style';
import { SVG_NS, bytesToBase64, el, imageSize, mimeOf, paint, titleEl } from './svg';
import type { RenderOptions, SheetRenderer } from './types';

export type { RenderOptions, SheetRenderer } from './types';
export { resolveTopicStyle, type ResolvedStyle, type ShapeKind } from './style';
export { connectorPath } from './shapes';
export { markerIcon, progressIcon } from './icons';

const FALLBACK_FONT = 'sans-serif';

/** Extra renderer API beyond the contract (measure needs the sheet's theme to use the same fonts as drawing). */
export interface SheetRendererEx extends SheetRenderer {
  /**
   * Gives `measure` the theme, numbering and image resolver of the sheet, without drawing.
   * Call before `layoutSheet` after model edits; `render` calls it itself.
   */
  prepare(wb: Workbook, sheet: Sheet, options: Pick<RenderOptions, 'resolveResource' | 'dark'>): void;
}

export interface RendererOptions {
  /** Test seam / custom measurer: width in px of `text` set in the CSS font `font`. */
  measureText?: TextWidthFn;
}

// ---------------------------------------------------------------------------------------------
// text measurement

let warnedNoCanvas = false;

export function createTextWidth(doc: Document): TextWidthFn {
  type Ctx = { font: string; measureText(t: string): { width: number } };
  let ctx: Ctx | null | undefined;
  const get = (): Ctx | null => {
    if (ctx !== undefined) return ctx;
    try {
      ctx =
        typeof OffscreenCanvas !== 'undefined'
          ? (new OffscreenCanvas(1, 1).getContext('2d'))
          : (createEl('canvas').getContext('2d'));
    } catch (e) {
      console.error('[map-weaver] canvas text measurement unavailable', e);
      ctx = null;
    }
    return ctx ?? null;
  };
  const cache = new Map<string, number>();
  return (text, font) => {
    const key = `${font}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const c = get();
    let w: number;
    if (c) {
      c.font = font;
      w = c.measureText(text).width;
    } else {
      if (!warnedNoCanvas) {
        warnedNoCanvas = true;
        console.warn('[map-weaver] no 2D canvas, text widths are estimated');
      }
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 14);
      w = [...text].reduce((s, ch) => s + (ch.charCodeAt(0) > 0x2e7f ? size : size * 0.55), 0);
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, w);
    return w;
  };
}

// ---------------------------------------------------------------------------------------------
// drawing

interface DrawCtx {
  doc: Document;
  env: StyleEnv;
  sheet: Sheet;
  layout: LayoutResult;
  width: TextWidthFn;
  readOnly: boolean;
  /** true for exports: no hit areas, only literal colours. */
  standalone: boolean;
  imageUrl(src: string): string | undefined;
  imageSizeOf(topic: Topic): Size;
}

/** Line classes XMind 27 draws as one straight line to the middle of the child. */
const DIAGONAL_CLASSES = new Set(['arrowedcurve', 'brace', 'timeline', 'none']);

const CONNECTOR_CLASS: Record<string, ConnectorShape> = {
  curve: 'curve',
  // "bight": XMind's smooth tapering curve (Social-Media-Marketing.xmind)
  bight: 'curve',
  straight: 'straight',
  elbow: 'elbow',
  roundedelbow: 'rounded-elbow',
  fold: 'fold',
  roundedfold: 'rounded-fold',
  arc: 'arc',
};

function lineAttrs(e: Element, color: string, width: number, pattern: LinePattern): void {
  paint(e, 'stroke', color);
  e.setAttribute('stroke-width', String(width));
  const d = dashFor(pattern, width);
  if (d.dasharray) e.setAttribute('stroke-dasharray', d.dasharray);
  if (d.linecap) e.setAttribute('stroke-linecap', d.linecap);
}

const patternOf = parseLinePattern;

/** XMind 27's priority colours of planned tasks, P1 to P9 (tasks.xmind screenshot). */
const TASK_PRIORITY = ['#f0442f', '#f5862a', '#f2c200', '#59b82c', '#2fb7cf', '#1f88f0', '#6153e8', '#9c3ecf', '#e04a95'];

/** "P2" in a round badge in the priority's colour. */
function drawPriorityBadge(doc: Document, m: { x: number; y: number; size: number }, priority: number, family: string): SVGGElement {
  const g = el(doc, 'g', { class: 'mw-marker mw-task-priority', 'data-priority': priority });
  const r = m.size / 2;
  const c = el(doc, 'circle', { cx: m.x + r, cy: m.y + r, r: r - 0.5, stroke: '#ffffff', 'stroke-width': 1 });
  paint(c, 'fill', TASK_PRIORITY[Math.max(0, Math.min(8, priority - 1))] ?? '#999999');
  const t = el(doc, 'text', { x: m.x + r, y: m.y + r + m.size * 0.18, 'text-anchor': 'middle', 'font-size': +(m.size * 0.5).toFixed(2), 'font-weight': 700, 'font-family': family });
  paint(t, 'fill', '#ffffff');
  t.textContent = `P${priority}`;
  g.append(c, t);
  return g;
}

/** Progress bar, dotted line, dates with the days pill, and assignee chips of a planned task (XMind 27). */
function drawTaskCard(doc: Document, card: NonNullable<ReturnType<typeof layoutContent>['task']>, style: ResolvedStyle, palette: Palette): SVGGElement {
  const g = el(doc, 'g', { class: 'mw-task-card' });
  const ink = style.textColor;
  const dark = isDarkColor(style.fill ?? palette.bg);
  const track = dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.08)';
  const fillBar = dark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.35)';
  const text = (x: number, y: number, s: string, anchor: string): SVGElement => {
    const t = el(doc, 'text', { x, y, 'text-anchor': anchor, 'font-size': card.size, 'font-family': style.fontFamily });
    paint(t, 'fill', ink);
    t.textContent = s;
    return t;
  };
  if (card.bar) {
    const b = card.bar;
    const h = Math.max(3, card.size * 0.4);
    const tr = el(doc, 'rect', { x: b.x, y: b.y - h / 2, width: Math.max(0, b.width), height: h, rx: h / 2 });
    paint(tr, 'fill', track);
    g.appendChild(tr);
    if (b.progress > 0) {
      const f = el(doc, 'rect', { x: b.x, y: b.y - h / 2, width: Math.max(h, b.width * b.progress), height: h, rx: h / 2 });
      paint(f, 'fill', fillBar);
      g.appendChild(f);
    }
    g.appendChild(text(b.labelX, b.y + card.size * 0.35, b.label, 'end'));
  }
  if (card.separatorY !== undefined) {
    const l = el(doc, 'path', { d: `M${card.left} ${card.separatorY}H${card.right}`, 'stroke-width': 1, 'stroke-dasharray': '2 2', fill: 'none' });
    paint(l, 'stroke', track);
    g.appendChild(l);
  }
  if (card.dates) {
    const d = card.dates;
    g.appendChild(text(d.x, d.y, d.text, 'start'));
    const p = el(doc, 'rect', { x: d.pill.x, y: d.pill.y, width: d.pill.width, height: d.pill.height, rx: d.pill.height / 2 });
    paint(p, 'fill', track);
    g.appendChild(p);
    g.appendChild(text(d.pill.x + d.pill.width / 2, d.y, d.pill.text, 'middle'));
  }
  for (const a of card.people) {
    const p = el(doc, 'rect', { x: a.x, y: a.y, width: a.width, height: a.height, rx: a.height / 2 });
    paint(p, 'fill', track);
    const av = el(doc, 'circle', { cx: a.x + a.height / 2, cy: a.y + a.height / 2, r: a.height * 0.32 });
    paint(av, 'fill', fillBar);
    g.append(p, av, text(a.x + a.height + card.size * 0.2, a.y + a.height / 2 + card.size * 0.35, a.text, 'start'));
  }
  return g;
}

/** Task status box: empty when todo, filled with a check mark when done. */
function drawCheckbox(doc: Document, m: { x: number; y: number; size: number }, box: { shape: 'circle' | 'square'; done: boolean }, color: string, bg: string): SVGGElement {
  const g = el(doc, 'g', { class: `mw-marker mw-task-${box.done ? 'done' : 'todo'}`, 'data-task-shape': box.shape });
  const sw = Math.max(1.5, m.size / 12);
  const o = sw / 2;
  const inner = m.size - sw;
  const frame =
    box.shape === 'circle'
      ? el(doc, 'circle', { cx: m.x + m.size / 2, cy: m.y + m.size / 2, r: inner / 2, 'stroke-width': sw })
      : el(doc, 'rect', { x: m.x + o, y: m.y + o, width: inner, height: inner, rx: m.size * 0.2, 'stroke-width': sw });
  paint(frame, 'stroke', color);
  paint(frame, 'fill', box.done ? color : 'none');
  g.appendChild(frame);
  if (box.done) {
    const k = m.size / 16;
    const check = el(doc, 'path', { d: `M${f2(m.x + 4.2 * k)} ${f2(m.y + 8.4 * k)}l${f2(2.6 * k)} ${f2(2.6 * k)}l${f2(5 * k)} ${f2(-5.4 * k)}`, fill: 'none', 'stroke-width': Math.max(1.4, 1.7 * k), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    paint(check, 'stroke', bg);
    g.appendChild(check);
  }
  return g;
}

const f2 = (n: number): number => Math.round(n * 100) / 100;

/** Spreadsheet cells carry their column name as a label; XMind does not show it. */
function hiddenLabelsOf(index: SheetIndex, topic: Topic): string[] | undefined {
  const row = index.parent.get(topic.id);
  const root = row ? index.parent.get(row.id) : undefined;
  if (!root || root.structureClass !== SPREADSHEET_ID) return undefined;
  return spreadsheetColumns(root);
}

/** Left edge of the content box: centred, or at the cell edge (`alignStart`), pushed in by `textInset`. */
function contentX(pt: PlacedTopic, align: string, w: number, contentW: number): number {
  if (!pt.alignStart || align === 'center') return (w - contentW) / 2;
  const inset = pt.textInset ?? 0;
  // an equally wide topic on the left of the map mirrors "left" (Geschäftsplan.xmind)
  if (pt.side === 'left' && pt.depth > 0 && !pt.inGrid && align === 'left') return w - contentW - inset;
  return align === 'right' ? w - contentW - inset : inset;
}

function drawTopic(ctx: DrawCtx, pt: PlacedTopic): SVGGElement {
  const { doc, env } = ctx;
  const { topic, role, rect } = pt;
  const own = resolveStyle(env, topic, role);
  // table parts: the grid draws the lines, so no border and no rounded corners
  // a grid cell whose extended style says `grid-cell-fill-pattern: none` is not filled: the grid lines show through
  const cellFill = pt.inGrid && extendedStyle(topic)['grid-cell-fill-pattern'] === 'none' ? { fill: null } : {};
  const gridStyle = pt.inGrid ? { ...own, shape: 'rect' as const, borderWidth: 0, borderColor: null, ...cellFill } : own;
  const aligned = pt.textAlign ? { ...gridStyle, textAlign: pt.textAlign } : gridStyle;
  // brainstorming grid: the cell title is plain text, the sub-topics are boxes with a hard black shadow
  const style: ResolvedStyle =
    pt.look === 'card'
      ? { ...aligned, shape: 'rect', fill: '#f6f6f6', borderColor: '#000000', borderWidth: 1, textColor: '#1f1f1f' }
      : pt.look === 'title'
        ? { ...aligned, shape: 'none', fill: null, borderColor: null, borderWidth: 0, textColor: '#333333', fontWeight: '500' }
        : aligned;
  const g = el(doc, 'g', {
    class: `mw-topic mw-role-${role}${topic.folded ? ' mw-folded' : ''}`,
    'data-topic-id': topic.id,
    transform: `translate(${rect.x} ${rect.y})`,
  });
  const w = rect.width;
  const h = rect.height;
  if (pt.look === 'hidden') return g;

  if (!ctx.standalone) g.appendChild(el(doc, 'rect', { class: 'mw-hit', width: w, height: h, fill: '#000', 'fill-opacity': 0 }));

  if (pt.look === 'card') {
    const shadow = el(doc, 'rect', { class: 'mw-card-shadow', x: 6, y: 6, width: w, height: h });
    paint(shadow, 'fill', '#000000');
    g.appendChild(shadow);
  }
  const underlined = style.shape === 'underline' || style.shape === 'doubleUnderline';
  const shape = el(doc, 'path', { class: 'mw-shape', d: shapePath(style.shape === 'none' ? 'roundedRect' : style.shape, w, h, role === 'central', style.borderWidth) });
  if (underlined) {
    // underline shapes draw only the line(s), never a box or fill
    if (style.filledUnderline) {
      // hand-drawn fill pattern: the block is filled, the line stays at its foot
      const block = el(doc, 'rect', { class: 'mw-shape-fill', width: w, height: h });
      paint(block, 'fill', style.fill ?? 'none');
      g.appendChild(block);
    }
    paint(shape, 'fill', 'none');
    lineAttrs(shape, style.borderColor ?? style.lineColor, style.borderWidth, style.linePattern);
  } else if (SHAPE_SIZE[style.shape]?.open) {
    // bracket shapes: the brackets in the theme colour, over a plain box in the topic's fill (XMind 27)
    if (style.fill) {
      const block = el(doc, 'rect', { class: 'mw-shape-fill', width: w, height: h });
      paint(block, 'fill', style.fill);
      g.appendChild(block);
    }
    paint(shape, 'fill', 'none');
    paint(shape, 'stroke', style.shapeColor);
    shape.setAttribute('stroke-width', '2');
    shape.setAttribute('stroke-linecap', 'round');
    shape.setAttribute('stroke-linejoin', 'round');
  } else if (style.shape === 'singleQuote' || style.shape === 'doubleQuote') {
    if (style.fill) {
      const block = el(doc, 'rect', { class: 'mw-shape-fill', width: w, height: h });
      paint(block, 'fill', style.fill);
      g.appendChild(block);
    }
    paint(shape, 'fill', style.shapeColor);
    paint(shape, 'stroke', 'none');
  } else {
    paint(shape, 'fill', style.shape === 'none' ? 'none' : (style.fill ?? 'none'));
    if (style.shape === 'roundedHexagon') shape.setAttribute('stroke-linejoin', 'round');
    if (style.borderColor && style.borderWidth > 0 && style.shape !== 'none') lineAttrs(shape, style.borderColor, style.borderWidth, style.borderPattern);
    else paint(shape, 'stroke', 'none');
  }
  if (style.opacity < 1) shape.setAttribute('opacity', String(style.opacity));
  if (style.handDrawn && !pt.inGrid) shape.setAttribute('filter', `url(#${HAND_FILTER})`);
  g.appendChild(shape);
  if (role === 'callout' && style.fill) {
    // speech bubble: a small tail under the middle of the box points at the topic the callout belongs to
    // the tail sits above the middle of the topic, not of the (often wider) bubble (XMind 27)
    const owner = pt.parentId ? ctx.layout.topics.get(pt.parentId) : undefined;
    const tx = owner ? Math.min(Math.max(owner.rect.x + owner.rect.width / 2 - rect.x, 10), w - 10) : w / 2;
    // ... and reaches down to the topic when the bubble stands higher
    const len = owner ? Math.max(9, owner.rect.y - (rect.y + h)) : 9;
    const tail = el(doc, 'path', { class: 'mw-callout-tail', d: `M${tx - 7} ${h - 0.5}L${tx} ${h + len}L${tx + 7} ${h - 0.5}Z`, stroke: 'none' });
    paint(tail, 'fill', style.fill);
    g.appendChild(tail);
  }

  const content = layoutContent(
    {
      topic,
      role,
      style,
      numbering: env.index.numbering.get(topic.id),
      imageSize: topic.image ? ctx.imageSizeOf(topic) : undefined,
      hiddenLabels: hiddenLabelsOf(env.index, topic),
      ...(pt.textWidth !== undefined && { textWidth: pt.textWidth }),
      ...(pt.markersAside !== undefined && { markersAside: pt.markersAside }),
    },
    ctx.width,
  );
  const boxX = contentX(pt, style.textAlign, w, content.width);
  const inner = el(doc, 'g', { class: 'mw-content-box', transform: `translate(${boxX} ${(h - content.height) / 2})` });
  g.appendChild(inner);

  if (content.image && topic.image) {
    const url = ctx.imageUrl(topic.image.src);
    const { x, y, width, height } = content.image;
    if (url) inner.appendChild(el(doc, 'image', { class: 'mw-image', href: url, x, y, width, height, preserveAspectRatio: 'xMidYMid meet' }));
    else {
      const ph = el(doc, 'rect', { class: 'mw-image mw-image-missing', x, y, width, height, rx: 4, fill: 'none', 'stroke-dasharray': '4 3' });
      paint(ph, 'stroke', env.palette.muted);
      ph.appendChild(titleEl(doc, `Missing image: ${topic.image.src}`));
      inner.appendChild(ph);
    }
  }

  for (const m of content.markers) {
    if (m.priorityBadge !== undefined) {
      inner.appendChild(drawPriorityBadge(doc, m, m.priorityBadge, style.fontFamily));
      continue;
    }
    if (m.checkbox) {
      inner.appendChild(drawCheckbox(doc, m, m.checkbox, style.textColor, env.index.map['svg:fill'] ?? env.palette.bg));
      continue;
    }
    const icon = m.id ? markerIcon(m.id) : progressIcon(m.progress ?? 0);
    // table titles keep their markers at the cell edge: `markersAside` is measured from the cell, not from the content box
    const mg = drawIcon(doc, icon, pt.markersAside !== undefined ? m.x - boxX : m.x, m.y, m.size, 'mw-marker');
    if (m.id) mg.setAttribute('data-marker-id', m.id);
    inner.appendChild(mg);
  }

  if (content.numbering) {
    const n = content.numbering;
    const t = el(doc, 'text', { class: 'mw-numbering', x: n.x, y: n.y, 'font-size': +n.size.toFixed(2), 'font-family': style.fontFamily, 'font-weight': style.fontWeight });
    paint(t, 'fill', style.textColor);
    t.textContent = n.text;
    inner.appendChild(t);
  }

  for (const { line, x, y, anchor } of content.lines) {
    const t = el(doc, 'text', { class: 'mw-text', x, y, 'text-anchor': anchor });
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    for (const p of line.pieces) {
      const ts = el(doc, 'tspan', {
        'font-family': p.run.family,
        'font-size': +p.run.size.toFixed(2),
        'font-weight': p.run.weight,
        'font-style': p.run.fontStyle === 'normal' ? undefined : p.run.fontStyle,
        'text-decoration': p.run.decoration === 'none' ? undefined : p.run.decoration,
      });
      paint(ts, 'fill', p.run.color);
      ts.textContent = p.text;
      t.appendChild(ts);
    }
    inner.appendChild(t);
  }

  for (const ind of content.indicators) {
    const ig = drawIcon(doc, indicatorIcon(ind.spec.kind), ind.x, ind.y, ICON, 'mw-indicator', style.textColor);
    ig.setAttribute('data-indicator', ind.spec.kind);
    const title = ig.querySelector('title');
    if (title && ind.spec.title) title.textContent = ind.spec.title;
    inner.appendChild(ig);
  }

  if (content.task) inner.appendChild(drawTaskCard(doc, content.task, style, env.palette));

  for (const c of content.chips) {
    const chip = el(doc, 'g', { class: 'mw-label' });
    const r = el(doc, 'rect', { x: c.x, y: c.y, width: c.width, height: c.height, rx: 4, 'stroke-width': 1 });
    paint(r, 'fill', env.palette.bg2);
    paint(r, 'stroke', env.palette.border);
    const t = el(doc, 'text', { x: c.textX, y: c.textY, 'text-anchor': 'middle', 'font-size': c.size, 'font-family': style.fontFamily });
    paint(t, 'fill', env.palette.muted);
    t.textContent = c.text;
    chip.append(r, t);
    inner.appendChild(chip);
  }

  const kids = countDescendants(topic);
  if (topic.folded && kids > 0) {
    const horizontal = pt.side === 'left' || pt.side === 'right';
    const cx = horizontal ? (pt.side === 'right' ? w + 11 : -11) : w / 2;
    const cy = horizontal ? h / 2 : pt.side === 'down' ? h + 11 : -11;
    const fg = el(doc, 'g', { class: 'mw-fold', 'data-fold-id': topic.id });
    const c = el(doc, 'circle', { cx, cy, r: 9, 'stroke-width': 1.5 });
    paint(c, 'fill', mapBackground(env));
    paint(c, 'stroke', style.lineColor);
    const t = el(doc, 'text', { x: cx, y: cy + 3.5, 'text-anchor': 'middle', 'font-size': 10, 'font-family': style.fontFamily });
    paint(t, 'fill', style.lineColor); // XMind draws the number in the colour of the branch
    t.textContent = String(kids);
    fg.append(c, t, titleEl(doc, `${kids}`));
    g.appendChild(fg);
  }
  return g;
}

/** The number on a folded topic: all topics below it, as in XMind. */
function countDescendants(t: Topic): number {
  let n = 0;
  for (const k of t.children.attached) n += 1 + countDescendants(k);
  return n;
}

/** The colour behind the map: the sheet's own background, else the host's. Things that must hide what is behind them use it. */
function mapBackground(env: StyleEnv): string {
  const f = env.index.map['svg:fill'];
  return isSet(f) ? normColor(f) : env.palette.bg;
}

function drawConnector(ctx: DrawCtx, c: LayoutResult['connectors'][number]): SVGElement | undefined {
  const child = ctx.layout.topics.get(c.toId);
  if (!child || c.points.length < 2) return undefined;
  if (child.role === 'callout') return undefined; // a callout has a tail, no line
  const style = resolveStyle(ctx.env, child.topic, child.role);
  // the line TO a topic does not take the width, pattern, taper or arrows the topic sets for the lines below it
  const inc = resolveStyle(ctx.env, withoutSubtreeLine(child.topic), child.role);
  let shape = c.shape;
  // In XMind the line-class of a topic is the shape of the lines to its children (central topic: curve, main topic: elbow).
  const parent = ctx.layout.topics.get(c.fromId);
  // the line to the children of a topic whose own line width is 0 is not drawn (Steps of Problem solving.xmind: circles without a line to their text)
  if (parent && parent.role !== 'central' && !c.marks && resolveStyle(ctx.env, parent.topic, parent.role).lineWidth === 0) return undefined;
  const lineClass = (parent ? resolveStyle(ctx.env, parent.topic, parent.role).lineClass : undefined) ?? style.lineClass;
  const override = lineClass ? CONNECTOR_CLASS[lineClass.toLowerCase()] : undefined;
  let points = c.points;
  let tangent = c.tangent;
  let trunk = false;
  const axis = c.axis;
  // The branch form of the file wins over the form the structure would draw; trees and braces keep their own geometry.
  if (!c.fixed && override && c.shape !== 'bracket' && c.shape !== 'fishbone-bone' && points.length !== 3 && override !== c.shape) {
    shape = override;
    const a = points[0] as Point;
    const b = points[points.length - 1] as Point;
    if (tangent && (override !== 'curve' || lineClass?.toLowerCase() === 'bight')) {
      // the fan start is only for curves; other forms leave from the middle of the side
      const pr = parent?.rect;
      if (pr && lineClass?.toLowerCase() === 'roundedelbow') {
        // rounded elbows from the central topic of a map share one trunk through its centre (Projekt Werbung2.xmind)
        const mx = pr.x + pr.width / 2;
        points = [{ x: mx, y: pr.y + pr.height / 2 }, { x: mx, y: b.y }, b];
        shape = 'rounded-elbow';
        trunk = true;
      } else if (pr) points = [{ x: b.x >= pr.x + pr.width / 2 ? pr.x + pr.width : pr.x, y: pr.y + pr.height / 2 }, b];
      tangent = undefined;
    } else points = [a, b];
  }
  // stages of a vertical timeline: with rounded elbows the line arcs from the axis into the stage (XMind 27)
  if (c.join && (override === 'rounded-elbow' || override === 'curve' || override === undefined) && !c.marks) {
    const a = points[0] as Point;
    const b = points[points.length - 1] as Point;
    points = [{ x: a.x, y: a.y + c.join }, a, b];
    shape = 'arc';
  }
  // the elbows of tree charts take the corners of the file's branch form: rounded, or a full arc for curves (XMind 27,
  // tree.branch-aligned.*.btt without a theme)
  if (!c.fixed && c.shape === 'elbow' && c.points.length === 3) {
    if (override === 'rounded-elbow') shape = 'rounded-elbow';
    else if (override === 'curve' && !hasSkeleton(ctx.env.theme)) shape = 'arc';
  }
  // "bight" leaves from the middle of the side, not from the fan start of the plain curve
  if (tangent && lineClass?.toLowerCase() === 'bight' && parent) {
    const pr = parent.rect;
    const b = points[points.length - 1] as Point;
    points = [{ x: b.x >= pr.x + pr.width / 2 ? pr.x + pr.width : pr.x, y: pr.y + pr.height / 2 }, b];
    tangent = undefined;
  }
  // the line to an underlined topic ends at the underline, not at the middle of the box (XMind)
  if ((style.shape === 'underline' || style.shape === 'doubleUnderline') && !c.fixed && c.shape !== 'bracket' && axis !== 'v' && child.depth > 0 && shape !== 'fold') {
    const parentShape = parent ? resolveStyle(ctx.env, parent.topic, parent.role).shape : undefined;
    // an underlined parent sends its lines from the end of its own underline
    const first = parent && parent.look !== 'card' && (parentShape === 'underline' || parentShape === 'doubleUnderline') ? { ...(points[0] as Point), y: parent.rect.y + parent.rect.height } : (points[0] as Point);
    const last = points[points.length - 1] as Point;
    const endY = child.rect.y + child.rect.height;
    if ((shape === 'rounded-elbow' || shape === 'elbow') && points.length !== 3) {
      // XMind: a short stub from the parent, then a trunk with rounded corners that ends flat on the underline
      const dir = last.x >= first.x ? 1 : -1;
      const trunkX = first.x + dir * Math.min(14, Math.abs(last.x - first.x) / 2);
      points = [first, { x: trunkX, y: first.y }, { x: trunkX, y: endY }, { x: last.x, y: endY }];
    } else {
      // a corner point level with the old end moves down with it, so the last leg stays flat (tree charts)
      const before = points.slice(0, -1).map((p, i, all) => (i === all.length - 1 && i > 0 && Math.abs(p.y - last.y) < 0.5 ? { ...p, y: endY } : p));
      // a curve from an underlined parent leaves from the end of its underline (themes.xmind: Unter 2 -> Enkel is level)
      if (first !== points[0] && shape === 'curve' && before.length === 1) before[0] = first;
      points = [...before, { x: last.x, y: endY }];
    }
  }
  // trees: the trunk of a branch ends at the end of the child's underline; with rounded elbows it turns into the underline through
  // a rounded corner (XMind 27, tree.branch-aligned.*: the corner is round, not square)
  if (shape === 'rounded-elbow' && !c.fixed && c.shape === 'elbow' && points.length === 3 && (style.shape === 'underline' || style.shape === 'doubleUnderline')) {
    const [p0, p1, p2] = points as [Point, Point, Point];
    if (Math.abs(p1.x - p2.x) < 0.5) {
      const dir = child.rect.x + child.rect.width / 2 < p2.x ? -1 : 1;
      // a leg of 24px gives a corner of radius 12, as in XMind
      points = [p0, p1, { x: p2.x + dir * Math.min(24, child.rect.width), y: p2.y }];
      shape = 'arc';
    }
  }
  // XMind 27 draws the line classes arrowedCurve, brace, timeline and none the same way (Pruefungen-Test.xmind): one
  // straight line from the parent's side, level with the child as far as the side reaches, to the middle of the
  // child (of its underline when it has one)
  if (lineClass && DIAGONAL_CLASSES.has(lineClass.toLowerCase()) && !c.fixed && axis !== 'v' && parent && c.shape !== 'bracket') {
    const pr = parent.rect;
    const cr = child.rect;
    const right = cr.x + cr.width / 2 >= pr.x + pr.width / 2;
    const under = style.shape === 'underline' || style.shape === 'doubleUnderline';
    const endY = under ? cr.y + cr.height : cr.y + cr.height / 2;
    points = [{ x: right ? pr.x + pr.width : pr.x, y: Math.min(pr.y + pr.height, Math.max(pr.y, endY)) }, { x: cr.x + cr.width / 2, y: endY }];
    shape = 'straight';
    tangent = undefined;
  }
  // XMind "fold": one straight diagonal from the parent to the start of the child's underline, which carries on as the
  // line under the child (Lebensmittel Einkaufsliste). Trees and org charts (axis 'v') keep their elbows.
  if (shape === 'fold' && !c.fixed && axis !== 'v' && parent && points.length <= 2) {
    const pr = parent.rect;
    const cr = child.rect;
    const right = cr.x + cr.width / 2 >= pr.x + pr.width / 2;
    const under = (s: string): boolean => s === 'underline' || s === 'doubleUnderline';
    const childUnder = under(style.shape);
    const parentUnder = under(resolveStyle(ctx.env, parent.topic, parent.role).shape);
    const endY = childUnder ? cr.y + cr.height : cr.y + cr.height / 2;
    // XMind 27 ("Zweiglinien Formen"): the lines of a fold all leave from one point, the middle of the parent's side
    const startY = parentUnder ? pr.y + pr.height : pr.y + pr.height / 2;
    points = [{ x: right ? pr.x + pr.width : pr.x, y: startY }, { x: right ? cr.x : cr.x + cr.width, y: endY }];
    shape = 'straight';
    tangent = undefined;
  }
  // "fold" below or above the central topic of an org chart (Organisation.xmind): a diagonal from the topic's edge to a point
  // short of the child, then straight on to the child
  if (shape === 'fold' && !c.fixed && axis === 'v' && parent?.role === 'central' && points.length === 2) {
    const [from, to] = points as [Point, Point];
    if (Math.abs(from.x - to.x) > 1) {
      const dy = to.y - from.y;
      points = [from, { x: to.x, y: to.y - dy * 0.27 }, to];
      shape = 'straight';
      tangent = undefined;
    }
  }
  // "rounded fold" of the central topic (Geschäftsplan.xmind): a curve that leaves the top or bottom edge near the corner and
  // arrives level at the child; children beside the topic leave from the middle of its side
  let customD: string | undefined;
  // elbow lines of the central topic to children above or below it leave through its top or bottom edge and turn level
  // at the height of the child (Steps of Problem solving.xmind)
  if (lineClass?.toLowerCase() === 'elbow' && parent?.role === 'central' && !c.fixed && axis !== 'v' && points.length <= 2) {
    const pr = parent.rect;
    const b = points[points.length - 1] as Point;
    const above = b.y < pr.y;
    const below = b.y > pr.y + pr.height;
    if (above || below) {
      const right = b.x >= pr.x + pr.width / 2;
      const a = { x: pr.x + pr.width / 2 + (right ? 25 : -33), y: above ? pr.y : pr.y + pr.height };
      points = [a, { x: a.x, y: b.y }, b];
      shape = 'elbow';
      tangent = undefined;
    }
  }
  if (lineClass?.toLowerCase() === 'roundedfold' && parent?.role === 'central' && axis !== 'v' && !c.fixed && points.length <= 2) {
    const pr = parent.rect;
    const b = points[points.length - 1] as Point;
    const right = b.x >= pr.x + pr.width / 2;
    const above = b.y < pr.y;
    const below = b.y > pr.y + pr.height;
    const sideX = right ? pr.x + pr.width : pr.x;
    if (above || below) {
      const a = { x: right ? pr.x + pr.width - 30 : pr.x + 30, y: above ? pr.y : pr.y + pr.height };
      points = [a, b];
      customD = `M${f2(a.x)} ${f2(a.y)}C${f2(a.x)} ${f2(a.y + (b.y - a.y) * 0.75)} ${f2(a.x + (b.x - a.x) * 0.35)} ${f2(b.y)} ${f2(b.x)} ${f2(b.y)}`;
    } else {
      const a = { x: sideX, y: pr.y + pr.height / 2 };
      points = [a, b];
      customD = `M${f2(a.x)} ${f2(a.y)}C${f2(a.x + (b.x - a.x) * 0.5)} ${f2(a.y)} ${f2(a.x + (b.x - a.x) * 0.5)} ${f2(b.y)} ${f2(b.x)} ${f2(b.y)}`;
    }
    shape = 'curve';
  }
  // XMind 27 ("Zweiglinien Formen"), lines of a topic below the central one: "bight" and "roundedfold" are smooth S-curves that all
  // leave from the middle of the parent's side (or the end of its underline) and arrive level at the child; a plain "curve" first
  // runs a short way straight out of the parent, so the fan does not stick to the box
  const lc = lineClass?.toLowerCase();
  const sub = !!parent && parent.role !== 'central' && !c.fixed && axis !== 'v' && c.shape !== 'bracket' && points.length <= 2 && !c.marks;
  if (sub && parent && (lc === 'bight' || lc === 'roundedfold')) {
    const pr = parent.rect;
    const b = points[points.length - 1] as Point;
    const parentUnder = parent.look !== 'card' && ['underline', 'doubleUnderline'].includes(resolveStyle(ctx.env, parent.topic, parent.role).shape);
    const a = { x: b.x >= pr.x + pr.width / 2 ? pr.x + pr.width : pr.x, y: parentUnder ? pr.y + pr.height : pr.y + pr.height / 2 };
    const mx = (a.x + b.x) / 2;
    points = [a, b];
    customD = `M${f2(a.x)} ${f2(a.y)}C${f2(mx)} ${f2(a.y)} ${f2(mx)} ${f2(b.y)} ${f2(b.x)} ${f2(b.y)}`;
    shape = 'curve';
    tangent = undefined;
  } else if (sub && shape === 'curve' && !customD && !inc.tapered) {
    const a = points[0] as Point;
    const b = points[points.length - 1] as Point;
    const dir = b.x >= a.x ? 1 : -1;
    const stub = Math.min(12, Math.abs(b.x - a.x) / 3);
    const a2 = { x: a.x + dir * stub, y: a.y };
    const dx = b.x - a2.x;
    const dy = b.y - a2.y;
    customD = `M${f2(a.x)} ${f2(a.y)}L${f2(a2.x)} ${f2(a2.y)}C${f2(a2.x)} ${f2(a2.y + (dy * 2) / 3)} ${f2(b.x - (dx * 2) / 3)} ${f2(b.y)} ${f2(b.x)} ${f2(b.y)}`;
  }
  let p: SVGPathElement;
  const bight = lc === 'bight' && !sub;
  if ((inc.tapered || bight) && shape !== 'bracket') {
    // the trunk of a map takes the line width of the central topic it leaves (5pt in Projekt Werbung2.xmind)
    const lw = trunk && parent ? resolveStyle(ctx.env, parent.topic, parent.role).lineWidth : inc.lineWidth;
    p = el(ctx.doc, 'path', { d: taperedPath(points, shape, lw * 2.2, { ...(tangent && { tangent }), axis }), class: 'mw-connector mw-tapered', stroke: 'none' });
    paint(p, 'fill', style.lineColor);
  } else {
    p = el(ctx.doc, 'path', { d: customD ?? connectorPath(points, shape, { ...(tangent && { tangent }), axis }), class: 'mw-connector', fill: 'none', 'stroke-linecap': 'round' });
    const pst = inc.patternNone && parent ? resolveStyle(ctx.env, parent.topic, parent.role) : inc;
    lineAttrs(p, style.lineColor, trunk && parent ? resolveStyle(ctx.env, parent.topic, parent.role).lineWidth : pst.lineWidth, pst.linePattern);
  }
  if (style.handDrawn) p.setAttribute('filter', `url(#${HAND_FILTER})`);
  p.setAttribute('data-from-id', c.fromId);
  p.setAttribute('data-to-id', c.toId);
  // arrow head at the child's end of the line ("arrow-end-class" of the branch, e.g. Workshop.xmind: spearheads)
  const endTip = points[points.length - 1] as Point;
  const endFrom = points[points.length - 2] as Point;
  const horizontal = shape === 'curve' || shape === 'elbow' || shape === 'rounded-elbow' || shape === 'fold' || shape === 'rounded-fold';
  const ang = horizontal && axis !== 'v' ? (endTip.x >= endFrom.x ? 0 : Math.PI) : Math.atan2(endTip.y - endFrom.y, endTip.x - endFrom.x);
  const endKind = inc.arrowEndSet || !parent ? inc.arrowEnd : resolveStyle(ctx.env, parent.topic, parent.role).arrowEnd;
  const spine = axis === 'v' && parent?.role === 'central' && Math.abs((points[0] as Point).x - endTip.x) < 1; // the axis of a vertical timeline has no arrow heads
  const tip = !c.marks && !spine && endKind ? arrowHead(endKind, endTip, ang, 8 + inc.lineWidth * 1.5) : undefined;
  // arrow head at the parent's end of the line ("arrow-begin-class")
  const startPt = points[0] as Point;
  const startTo = points[1] as Point;
  const startAng = horizontal && axis !== 'v' ? (startPt.x >= startTo.x ? 0 : Math.PI) : Math.atan2(startPt.y - startTo.y, startPt.x - startTo.x);
  const beginTip = !c.marks && !spine && inc.arrowBegin && inc.arrowBegin !== 'none' ? arrowHead(inc.arrowBegin, startPt, startAng, 8 + inc.lineWidth * 1.5) : undefined;
  if (tip || beginTip) {
    const g = el(ctx.doc, 'g', { class: 'mw-connector-arrow', 'data-from-id': c.fromId, 'data-to-id': c.toId });
    g.appendChild(p);
    for (const h of [tip, beginTip]) {
      if (!h) continue;
      const a = el(ctx.doc, 'path', { class: 'mw-arrow', d: h.d, 'stroke-width': inc.lineWidth, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
      paint(a, 'stroke', style.lineColor);
      paint(a, 'fill', h.filled ? style.lineColor : 'none');
      g.appendChild(a);
    }
    return g;
  }
  if (!c.marks) return p;
  // timeline stop: a dot on the axis and an arrow head pointing at the topic
  const g = el(ctx.doc, 'g', { class: 'mw-connector-marks', 'data-from-id': c.fromId, 'data-to-id': c.toId });
  g.appendChild(p);
  const a = points[0] as Point;
  const b = points[points.length - 1] as Point;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const r = Math.max(4, style.lineWidth * 2.2);
  const dot = el(ctx.doc, 'circle', { cx: a.x, cy: a.y, r });
  paint(dot, 'fill', style.lineColor);
  const s = r * 1.6;
  const head = el(ctx.doc, 'path', { d: `M${f2(b.x + ux * s)} ${f2(b.y + uy * s)}L${f2(b.x - uy * s * 0.7)} ${f2(b.y + ux * s * 0.7)}L${f2(b.x + uy * s * 0.7)} ${f2(b.y - ux * s * 0.7)}Z` });
  paint(head, 'fill', style.lineColor);
  if (c.dotOnly) g.append(dot);
  else g.append(dot, head);
  return g;
}

function textEl(ctx: DrawCtx, props: StyleProps, x: number, y: number, text: string, cls: string, halo = false): SVGTextElement {
  const size = toPx(pick([props], 'fo:font-size'), 13);
  const t = el(ctx.doc, 'text', {
    class: cls,
    x,
    y,
    'text-anchor': 'middle',
    'font-size': +size.toFixed(2),
    'font-family': pick([props], 'fo:font-family') ? `${pick([props], 'fo:font-family')}, ${ctx.env.baseFont}` : ctx.env.baseFont,
    'font-weight': pick([props], 'fo:font-weight'),
    'font-style': pick([props], 'fo:font-style') === 'italic' ? 'italic' : undefined,
  });
  const col = pick([props], 'fo:color');
  paint(t, 'fill', col ? normColor(col) : ctx.env.palette.text);
  if (halo) {
    paint(t, 'stroke', mapBackground(ctx.env));
    t.setAttribute('stroke-width', '4');
    t.setAttribute('paint-order', 'stroke');
    t.setAttribute('stroke-linejoin', 'round');
  }
  t.textContent = text;
  return t;
}

/** A zone: a rounded frame with a filled title bar above its top edge (XMind 27). */
function drawZone(ctx: DrawCtx, z: PlacedZone): SVGGElement {
  const { doc, env } = ctx;
  const props = resolveLineStyle(env, 'zone', z.style as StyleProps);
  const line = isSet(props['border-line-color']) ? normColor(props['border-line-color']) : env.palette.accent;
  const fill = isSet(props['svg:fill']) ? normColor(props['svg:fill']) : '#ffffff';
  const g = el(doc, 'g', { class: z.folded ? 'mw-zone mw-zone-folded' : 'mw-zone', 'data-zone-id': z.id });
  const r = z.rect;
  if (!z.folded) {
    // only the frame line and the title bar take the pointer: what lies inside the frame is for the topics and for panning
    const frame = el(doc, 'rect', { class: 'mw-zone-frame', x: r.x, y: r.y, width: r.width, height: r.height, rx: 16, 'pointer-events': 'stroke' });
    paint(frame, 'fill', fill);
    lineAttrs(frame, line, toWidth(props['border-line-width'], 2), patternOf(props['border-line-pattern']));
    g.appendChild(frame);
  }
  const size = toPx(props['fo:font-size'], 20);
  const font = `normal 400 ${size}px ${env.baseFont}`;
  const th = ZONE_TITLE_HEIGHT;
  // the bar is as wide as its text and the fold button; a folded zone sits right on its place, with no frame under it
  const want = Math.max(ctx.width(z.title || ' ', font) + 48 + 36, 76);
  const bw = z.folded ? want : Math.min(r.width, want);
  const top = z.folded ? r.y - th : r.y - th - ZONE_TITLE_GAP;
  const tab = el(doc, 'rect', { class: 'mw-zone-title', x: r.x, y: top, width: bw, height: th, rx: 6 });
  paint(tab, 'fill', line);
  g.appendChild(tab);
  if (z.title) {
    const t = textEl(ctx, { ...props, 'fo:color': isSet(props['fo:color']) ? props['fo:color'] : '#ffffff' }, r.x + (bw - 36) / 2, top + th / 2 + size * 0.35, z.title, 'mw-zone-text');
    t.setAttribute('font-size', String(+size.toFixed(2)));
    g.appendChild(t);
  }
  // the fold button: a minus while the zone is open, a plus while it is folded
  const cx = r.x + bw - 20;
  const cy = top + th / 2;
  const btn = el(doc, 'g', { class: 'mw-zone-fold', 'data-zone-fold': z.id });
  btn.appendChild(el(doc, 'circle', { cx, cy, r: 9, fill: 'transparent', stroke: '#ffffff', 'stroke-width': 1.6 }));
  btn.appendChild(el(doc, 'path', { d: z.folded ? `M${cx - 4} ${cy}H${cx + 4}M${cx} ${cy - 4}V${cy + 4}` : `M${cx - 4} ${cy}H${cx + 4}`, fill: 'none', stroke: '#ffffff', 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
  g.appendChild(btn);
  // the grip at the bottom right corner: shown while the zone is selected (see styles.css)
  if (!z.folded) {
    // hidden here so that an exported picture has no grip; the editor's stylesheet shows it on the selected zone
    const grip = el(doc, 'g', { class: 'mw-zone-grip', 'data-zone-grip': z.id, display: 'none' });
    const x = r.x + r.width;
    const y = r.y + r.height;
    grip.appendChild(el(doc, 'rect', { x: x - 14, y: y - 14, width: 22, height: 22, fill: 'transparent' }));
    grip.appendChild(el(doc, 'path', { d: `M${x - 10} ${y - 2}L${x - 2} ${y - 10}M${x - 6} ${y - 2}L${x - 2} ${y - 6}`, fill: 'none', stroke: line, 'stroke-width': 2, 'stroke-linecap': 'round' }));
    g.appendChild(grip);
  }
  return g;
}

function drawBoundary(ctx: DrawCtx, pb: LayoutResult['boundaries'][number]): SVGGElement {
  const { doc, env } = ctx;
  const owner = env.index.topics.get(pb.ownerId);
  const b = owner?.boundaries.find((x) => x.id === pb.id);
  const props = resolveLineStyle(env, 'boundary', b?.style?.properties);
  const color = isSet(props['line-color']) ? normColor(props['line-color']) : env.palette.accent;
  const fill = isSet(props['svg:fill']) ? normColor(props['svg:fill']) : color;
  const g = el(doc, 'g', { class: 'mw-boundary', 'data-boundary-id': pb.id, 'data-owner-id': pb.ownerId });
  const r = pb.rect;
  const kind = (props['shape-class'] ?? '').split('.').pop()?.toLowerCase() ?? '';
  const rect = el(doc, 'path', {
    class: 'mw-boundary-shape',
    d: boundaryPath(kind, r.width, r.height),
    transform: `translate(${r.x} ${r.y})`,
    'fill-opacity': isSet(props['svg:opacity']) ? Number(props['svg:opacity']) : 0.2,
  });
  paint(rect, 'fill', fill);
  lineAttrs(rect, color, toWidth(props['line-width'], 2), patternOf(props['line-pattern']));
  g.appendChild(rect);
  if (kind === 'cross') {
    // crop marks: the edges run on past the corners (XMind 27 screenshot)
    const o = 7;
    const marks = el(doc, 'path', {
      class: 'mw-boundary-marks',
      d: `M${r.x - o} ${r.y}H${r.x}M${r.x} ${r.y - o}V${r.y}M${r.x + r.width} ${r.y - o}V${r.y}M${r.x + r.width} ${r.y}H${r.x + r.width + o}M${r.x - o} ${r.y + r.height}H${r.x}M${r.x} ${r.y + r.height}V${r.y + r.height + o}M${r.x + r.width} ${r.y + r.height}H${r.x + r.width + o}M${r.x + r.width} ${r.y + r.height}V${r.y + r.height + o}`,
      fill: 'none',
    });
    lineAttrs(marks, color, toWidth(props['line-width'], 2), 'solid');
    g.appendChild(marks);
  }
  if (b?.title) {
    const size = toPx(props['fo:font-size'], 12);
    const title = applyTextTransform(b.title, props['fo:text-transform'] ?? 'manual');
    const font = `normal 400 ${size}px ${env.baseFont}`;
    // the tab is never wider than the boundary less 12px on each side: its text wraps, by word and then by letter (XMind 27)
    const lines = wrapTitle(title, Math.max(size, r.width - 24 - 12), (t) => ctx.width(t, font));
    const lineH = size * 1.25;
    const tw = Math.max(...lines.map((l) => ctx.width(l, font))) + 12;
    const th = lines.length * lineH + 6;
    const tab = el(doc, 'rect', { class: 'mw-boundary-tab', x: r.x + 12, y: r.y - th, width: tw, height: th, rx: 3 });
    paint(tab, 'fill', color);
    g.appendChild(tab);
    lines.forEach((line, i) => {
      const t = textEl(ctx, { ...props, 'fo:color': '#ffffff' }, r.x + 12 + tw / 2, r.y - th + 3 + lineH * i + lineH / 2 + size * 0.35, line, 'mw-boundary-title');
      t.setAttribute('font-size', String(+size.toFixed(2)));
      g.appendChild(t);
    });
  }
  return g;
}

/** Lines of a title no wider than `max`: words first, a word wider than `max` letter by letter. */
function wrapTitle(text: string, max: number, width: (t: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (width(next) <= max) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {
        if (line && width(line + ch) > max) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Outline of a boundary by its XMind shape, in a box of `w` x `h` at the origin. */
function boundaryPath(kind: string, w: number, h: number): string {
  switch (kind) {
    case 'rect':
    case 'cross':
    case 'polygon':
    case 'focus':
    case 'newboundary':
      return roundedRectPath(w, h, 0);
    case 'roundedpolygon':
      return roundedRectPath(w, h, 14);
    case 'scallops':
    case 'waves':
    case 'tension':
      return wavyRectPath(kind, w, h);
    default:
      return roundedRectPath(w, h, 6);
  }
}

/** A rectangle whose edges wave (sine), bulge in arcs (scallops) or zigzag (tension), about 16px per wave. */
function wavyRectPath(kind: string, w: number, h: number): string {
  const amp = 2.5;
  const corners = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  let d = '';
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4] as { x: number; y: number };
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / 16));
    // outward normal of this edge (the box is drawn clockwise)
    const nx = (b.y - a.y) / len;
    const ny = -(b.x - a.x) / len;
    const steps = n * 8;
    for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
      const t = k / steps;
      const phase = (t * n) % 1;
      const off = kind === 'waves' ? Math.sin(phase * 2 * Math.PI) * amp : kind === 'scallops' ? Math.sin(phase * Math.PI) * amp * 1.4 : (phase < 0.5 ? phase * 2 : 2 - phase * 2) * amp * 1.4;
      const x = a.x + (b.x - a.x) * t + nx * off;
      const y = a.y + (b.y - a.y) * t + ny * off;
      d += `${d ? 'L' : 'M'}${f2(x)} ${f2(y)}`;
    }
  });
  return `${d}Z`;
}

function drawSummary(ctx: DrawCtx, ps: LayoutResult['summaries'][number]): SVGElement | undefined {
  if (ps.bracket.length < 2) return undefined;
  const owner = ctx.env.index.topics.get(ps.ownerId);
  const s = owner?.summaries.find((x) => x.id === ps.id);
  const props = resolveLineStyle(ctx.env, 'summary', s?.style?.properties);
  const color = isSet(props['line-color']) ? normColor(props['line-color']) : ctx.env.palette.accent;
  const p = el(ctx.doc, 'path', { class: 'mw-summary', 'data-summary-id': ps.id, 'data-topic-id-ref': ps.topicId, d: summaryPath(ps.bracket, props['shape-class']), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  lineAttrs(p, color, toWidth(props['line-width'], 2), patternOf(props['line-pattern']));
  return p;
}

/**
 * The bracket of a summary by its shape (XMind 27 screenshots of Beziehungen-Test.xmind). `b` is [open start, spine
 * start, spine end, open end]: the spine runs beside the topics, the open ends point back at them.
 * XMind 27 draws `bracket`, `fold` and `sharp` broken (the summary topic covers the topics); they are drawn as `round`.
 */
export function summaryPath(b: readonly Point[], shapeClass: string | undefined): string {
  const kind = (shapeClass ?? '').split('.').pop()?.toLowerCase() ?? '';
  const [p0, p1, p2, p3] = b as [Point, Point, Point, Point];
  if (b.length !== 4) return polylinePath(b, 10);
  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const depth = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  const out = { x: (p1.x - p0.x) / depth, y: (p1.y - p0.y) / depth };
  switch (kind) {
    case 'square':
      return `${polylinePath(b, 0)}M${f2(mid.x)} ${f2(mid.y)}L${f2(mid.x + out.x * depth)} ${f2(mid.y + out.y * depth)}`;
    case 'angle':
      // a chevron: from both open ends to a point beyond the middle of the spine
      return polylinePath([p0, { x: mid.x + out.x * depth, y: mid.y + out.y * depth }, p3], 0);
    case 'straight':
      return `M${f2(p1.x)} ${f2(p1.y)}L${f2(p2.x)} ${f2(p2.y)}M${f2(mid.x)} ${f2(mid.y)}L${f2(mid.x + out.x * depth)} ${f2(mid.y + out.y * depth)}`;
    case 'curly': {
      // a curly brace "}" whose point faces the summary topic (horizontal ranges only; vertical ones keep the round bracket)
      if (Math.abs(out.y) > 0.5) break;
      const sx = (p0.x + p1.x) / 2;
      return bracePath({ x: sx + out.x * depth, y: mid.y }, { x: sx, y: p1.y }, { x: sx, y: p2.y });
    }
  }
  return polylinePath(b, 10);
}

interface RawPoint {
  x?: number;
  y?: number;
  amount?: number;
  angle?: number;
}

function controlOffset(cp: RawPoint | undefined): Point | undefined {
  if (!cp) return undefined;
  if (typeof cp.x === 'number' && typeof cp.y === 'number') return { x: cp.x, y: cp.y };
  if (typeof cp.amount === 'number' && typeof cp.angle === 'number') return { x: cp.amount * Math.cos(cp.angle), y: cp.amount * Math.sin(cp.angle) };
  return undefined;
}

/**
 * Route of an angled or zigzag relationship (XMind: Supply Chain Optimization.xmind): it leaves the first topic at
 * `lineEndPoints[0]`, turns at the first control point and enters the second topic at `lineEndPoints[1]`. Both end
 * points sit on a vertical edge (the line runs sideways, then up or down, then sideways) or on a horizontal edge.
 * Without the stored end points the route is undefined and the normal line is drawn.
 */
function squareRoute(rel: Sheet['relationships'][number], c1: Point, c2: Point): Point[] | undefined {
  const raw = rel.extra['lineEndPoints'] as Record<string, RawPoint> | undefined;
  const p0 = controlOffset(raw?.['0']);
  const p1 = controlOffset(raw?.['1']);
  // XMind stores the bend under key 0 or 1: it is the control point that shares a coordinate with the first exit point
  const keys = [controlOffset(rel.controlPoints?.['0']), controlOffset(rel.controlPoints?.['1'])];
  const k0 = keys.find((k) => k && (Math.abs(k.x - (p0?.x ?? NaN)) < 1 || Math.abs(k.y - (p0?.y ?? NaN)) < 1));
  if (!p0 || !p1 || !k0) return undefined;
  const s = { x: c1.x + p0.x, y: c1.y + p0.y };
  const e = { x: c2.x + p1.x, y: c2.y + p1.y };
  const bend = { x: c1.x + k0.x, y: c1.y + k0.y };
  // an exit point whose offset equals the bend's on one axis leaves along that axis, any other along the other one
  const sideways = Math.abs(p0.y - k0.y) < 1;
  const route = sideways
    ? [s, { x: bend.x, y: s.y }, { x: bend.x, y: e.y }, e]
    : [s, { x: s.x, y: bend.y }, { x: e.x, y: bend.y }, e];
  // zero-length segments (the bend lies on an end point) would give the arrow heads no direction
  const clean = route.filter((p, i) => i === 0 || Math.hypot(p.x - (route[i - 1] as Point).x, p.y - (route[i - 1] as Point).y) > 0.5);
  return clean.length >= 2 ? clean : undefined;
}

/**
 * Angled or zigzag relationship without stored end points (XMind 27, Beziehungen-Test.xmind): up from the middle of
 * the first topic's top edge to well above the higher topic, across, and down onto the middle of the second one's top.
 */
function defaultSquareRoute(a: Rect, b: Rect): Point[] {
  const ax = a.x + a.width / 2;
  const bx = b.x + b.width / 2;
  // measured: the top runs about 0.65 of the horizontal distance above the higher topic
  const top = Math.min(a.y, b.y) - Math.max(30, Math.abs(bx - ax) * 0.65);
  return [{ x: ax, y: a.y }, { x: ax, y: top }, { x: bx, y: top }, { x: bx, y: b.y }];
}

/** The point at fraction `t` of a polyline's length. */
function alongPolyline(pts: Point[], t: number): Point {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - (pts[i] as Point).x, p.y - (pts[i] as Point).y));
  let rest = lens.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < lens.length; i++) {
    const l = lens[i] as number;
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    if (rest <= l || i === lens.length - 1) return l ? { x: a.x + ((b.x - a.x) * rest) / l, y: a.y + ((b.y - a.y) * rest) / l } : a;
    rest -= l;
  }
  return pts[0] as Point;
}

function drawRelationship(ctx: DrawCtx, rel: Sheet['relationships'][number]): SVGGElement | undefined {
  const a = ctx.layout.topics.get(rel.end1Id);
  const b = ctx.layout.topics.get(rel.end2Id);
  if (!a || !b) return undefined; // an end is hidden by a fold
  const props = resolveLineStyle(ctx.env, 'relationship', rel.style?.properties);
  const color = isSet(props['line-color']) ? normColor(props['line-color']) : ctx.env.palette.accent;
  const width = toWidth(props['line-width'], 2);
  const c1 = { x: a.rect.x + a.rect.width / 2, y: a.rect.y + a.rect.height / 2 };
  const c2 = { x: b.rect.x + b.rect.width / 2, y: b.rect.y + b.rect.height / 2 };
  const d = { x: c2.x - c1.x, y: c2.y - c1.y };
  const len = Math.hypot(d.x, d.y) || 1;
  // XMind 27 bows a relationship without control points to the left of its direction (upwards for a line to the
  // right): each control point lies 0.4 of the distance from its end, turned 30 degrees off the straight line
  // (themes.xmind: a shallow arc under the central topic, not a wide loop)
  const u = { x: d.x / len, y: d.y / len };
  const bowCos = Math.cos(Math.PI / 6) * len * 0.4;
  const bowSin = Math.sin(Math.PI / 6) * len * 0.4;
  const n = { x: d.y / len, y: -d.x / len };
  const off0 = controlOffset(rel.controlPoints?.['0']);
  const off1 = controlOffset(rel.controlPoints?.['1']);
  const shapeClass = (props['shape-class'] ?? '').toLowerCase();
  const straight = shapeClass.includes('straight');
  const square = /angled|zigzag/.test(shapeClass);
  const cp0 = off0 ? { x: c1.x + off0.x, y: c1.y + off0.y } : straight ? c1 : { x: c1.x + u.x * bowCos + n.x * bowSin, y: c1.y + u.y * bowCos + n.y * bowSin };
  const cp1 = off1 ? { x: c2.x + off1.x, y: c2.y + off1.y } : straight ? c2 : { x: c2.x - u.x * bowCos + n.x * bowSin, y: c2.y - u.y * bowCos + n.y * bowSin };
  const ends = square ? squareRoute(rel, c1, c2) ?? defaultSquareRoute(a.rect, b.rect) : undefined;
  const start = ends?.[0] ?? rectEdgePoint(a.rect, straight ? c2 : cp0, 2);
  const end = ends?.[ends.length - 1] ?? rectEdgePoint(b.rect, straight ? c1 : cp1, 2);
  // a line may run beyond the topics: the picture grows to hold it (and its title)
  {
    const pts = ends ?? (straight ? [start, end] : Array.from({ length: 17 }, (_, i) => cubicAt(start, cp0, cp1, end, i / 16)));
    const pad = 20;
    const bb = ctx.layout.bounds;
    const x0 = Math.min(bb.x, ...pts.map((p) => p.x - pad));
    const y0 = Math.min(bb.y, ...pts.map((p) => p.y - pad));
    const x1 = Math.max(bb.x + bb.width, ...pts.map((p) => p.x + pad));
    const y1 = Math.max(bb.y + bb.height, ...pts.map((p) => p.y + pad));
    ctx.layout.bounds = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  const g = el(ctx.doc, 'g', { class: 'mw-relationship', 'data-rel-id': rel.id });
  const path = el(ctx.doc, 'path', {
    class: 'mw-rel-line',
    d: ends ? polylinePath(ends, 0) : straight ? `M${start.x} ${start.y}L${end.x} ${end.y}` : `M${start.x} ${start.y}C${cp0.x} ${cp0.y} ${cp1.x} ${cp1.y} ${end.x} ${end.y}`,
    fill: 'none',
    'stroke-linecap': 'round',
  });
  lineAttrs(path, color, width, patternOf(props['line-pattern']));
  g.appendChild(path);
  if (ctx.readOnly === false && !ctx.standalone) {
    const hit = el(ctx.doc, 'path', { class: 'mw-hit', d: path.getAttribute('d') ?? '', fill: 'none', stroke: '#000', 'stroke-opacity': 0, 'stroke-width': 12 });
    g.appendChild(hit);
  }
  const heads: Array<[string | undefined, Point, Point]> = [
    [props['arrow-end-class'], end, ends ? (ends[ends.length - 2] as Point) : straight ? start : cp1],
    [props['arrow-begin-class'], start, ends ? (ends[1] as Point) : straight ? end : cp0],
  ];
  for (const [kind, tip, from] of heads) {
    const ah = arrowHead(kind ?? '', tip, Math.atan2(tip.y - from.y, tip.x - from.x), 6 + width * 3);
    if (!ah) continue;
    const e = el(ctx.doc, 'path', { class: 'mw-arrow', d: ah.d, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    paint(e, 'stroke', color);
    paint(e, 'fill', ah.filled ? color : 'none');
    g.appendChild(e);
  }
  if (rel.title) {
    // an angled route carries its title in the middle of its longest (cross) segment, as XMind does
    const longest = ends ? ends.slice(1).reduce((best, p, i) => { const q = ends[i] as Point; const l = Math.hypot(p.x - q.x, p.y - q.y); return l > best.l ? { l, a: q, b: p } : best; }, { l: -1, a: start, b: end }) : undefined;
    const at = (t: number): Point => (longest ? { x: longest.a.x + (longest.b.x - longest.a.x) * t, y: longest.a.y + (longest.b.y - longest.a.y) * t } : ends ? alongPolyline(ends, t) : straight ? { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t } : cubicAt(start, cp0, cp1, end, t));
    // The title sits at the middle of the line. When that spot is covered by a topic (our topic sizes differ a
    // little from XMind's), slide it along the line to the nearest free spot instead of drawing over the topic.
    const size = toPx(pick([props], 'fo:font-size'), 13);
    const tw = ctx.width(rel.title, `normal 400 ${size}px ${ctx.env.baseFont}`) + 8;
    const covered = (p: Point): boolean => {
      for (const t of ctx.layout.topics.values()) {
        const r = t.rect;
        if (p.x + tw / 2 > r.x && p.x - tw / 2 < r.x + r.width && p.y + 4 > r.y && p.y - size < r.y + r.height) return true;
      }
      return false;
    };
    let mid = at(0.5);
    for (const t of [0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
      if (!covered(mid)) break;
      mid = at(t);
    }
    g.appendChild(textEl(ctx, props, mid.x, mid.y + 4, rel.title, 'mw-rel-title', true));
  }
  return g;
}

/** The legend box of a sheet: a title and one row per marker with its name (position is relative to the root's center). */
function drawLegend(ctx: DrawCtx): SVGGElement | undefined {
  const legend = legendOf(ctx.sheet);
  const rootPlaced = ctx.layout.topics.get(ctx.sheet.rootTopic.id);
  if (!legend || !rootPlaced) return undefined;
  const { doc, env } = ctx;
  const x = ctx.layout.legend?.x ?? rootPlaced.rect.x + rootPlaced.rect.width / 2 + (legend.position?.x ?? 0);
  const y = ctx.layout.legend?.y ?? rootPlaced.rect.y + rootPlaced.rect.height / 2 + (legend.position?.y ?? 0);
  const h = legendHeight(legend);
  const g = el(doc, 'g', { class: 'mw-legend', transform: `translate(${x} ${y})` });
  const box = el(doc, 'rect', { width: LEGEND_WIDTH, height: h, rx: 8, 'stroke-width': 1 });
  paint(box, 'fill', mapBackground(env));
  paint(box, 'stroke', env.palette.border);
  g.appendChild(box);
  const text = (tx: number, ty: number, s: string, anchor: 'start' | 'middle', size: number): SVGTextElement => {
    const t = el(doc, 'text', { x: tx, y: ty, 'text-anchor': anchor, 'font-size': size, 'font-family': env.baseFont });
    paint(t, 'fill', env.palette.text);
    t.textContent = s;
    return t;
  };
  const title = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de') ? 'Legende' : 'Legend';
  g.appendChild(text(LEGEND_WIDTH / 2, 22, title, 'middle', 13));
  const rule = el(doc, 'line', { x1: 10, x2: LEGEND_WIDTH - 10, y1: 30, y2: 30, 'stroke-width': 1 });
  paint(rule, 'stroke', env.palette.border);
  g.appendChild(rule);
  legend.entries.forEach((e, i) => {
    const ry = LEGEND_HEAD + i * LEGEND_ROW;
    g.appendChild(drawIcon(doc, markerIcon(e.markerId), 12, ry + 3, 16, 'mw-marker'));
    g.appendChild(text(38, ry + 16, e.name, 'start', 12));
  });
  return g;
}

/** Header row and grid lines of one table or grid, in the colours of the topic that owns it (its title). */
function drawGrid(ctx: DrawCtx, grid: PlacedGrid): SVGGElement {
  const { doc, env, layout } = ctx;
  const root = ctx.sheet.rootTopic;
  const owner = env.index.topics.get(grid.owner) ?? root;
  const isRoot = owner.id === root.id;
  const style = resolveStyle(env, owner, isRoot ? 'central' : (layout.topics.get(owner.id)?.role ?? 'main'));
  // header cells take the title's fill (white without one); a column name is set like a row head
  const head = style.fill ?? mapBackground(env);
  const firstRow = grid.rows[0] && env.index.topics.get(grid.rows[0].topicId);
  const headFont = firstRow ? resolveStyle(env, firstRow, layout.topics.get(firstRow.id)?.role ?? 'main').fontSize : 14;
  // a grid without a theme is outlined in the colour of its title (XMind 27 screenshot: indigo)
  const own = grid.kind === 'tree-table' ? style.borderColor ?? style.lineColor : grid.kind === 'grid' && !hasTopicTheme(env.theme) && style.fill ? style.fill : style.lineColor;
  // with a theme, a table inside another structure (a column of an org chart) is outlined in the colour of its own
  // branch; without one XMind 27 keeps black lines (tables.xmind: "Zeitplan" and "Liste" as branches of a map)
  const base = !isRoot && hasTopicTheme(env.theme) && style.fill ? style.fill : own;
  // a table inside another structure takes the hand-drawn look of its title
  const hand = !isRoot && style.handDrawn;
  const g = el(doc, 'g', { class: 'mw-layer mw-grid' });
  const cell = (r: Rect, fill: string | null, text?: string, stroke: string = base, drawnByHand = hand): void => {
    const rect = drawnByHand
      ? el(doc, 'path', { d: handDrawnRect(r), 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
      : el(doc, 'rect', { x: r.x, y: r.y, width: r.width, height: r.height, 'stroke-width': grid.lineWidth ?? 2 });
    paint(rect, 'fill', fill ?? 'none');
    paint(rect, 'stroke', stroke);
    const dash = grid.linePattern ? dashFor(parseLinePattern(grid.linePattern), grid.lineWidth ?? 2) : {};
    if (dash.dasharray) rect.setAttribute('stroke-dasharray', dash.dasharray);
    g.appendChild(rect);
    if (text === undefined) return;
    const t = el(doc, 'text', { x: r.x + r.width / 2, y: r.y + r.height / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': headFont, 'font-weight': 400, 'font-family': style.fontFamily });
    paint(t, 'fill', contrastOn(head) ?? '#ffffff');
    t.textContent = text;
    g.appendChild(t);
  };
  // a grid's title has no outline of its own
  if (grid.kind !== 'grid') cell(grid.title, null);
  // a header in the colour of its lines would melt into the title bar: XMind's default lines are black
  const headLine = base.toLowerCase() === head.toLowerCase() ? '#000000' : base;
  if (grid.corner) cell(grid.corner, head, undefined, headLine, false);
  if (grid.look === 'brainstorm') for (const r of grid.lines ?? []) cell(r, '#f2f2f2', undefined, '#e2e2e2', false);
  else for (const r of grid.lines ?? []) cell(r, null);
  for (const c of grid.columns) cell(c.rect, head, c.title, headLine, false);
  for (const r of grid.rows) cell(r.rect, null);
  return g;
}

const HAND_FILTER = 'mw-hand-drawn';

/** Makes lines and outlines wobble a little, as if drawn by hand (borders and branches whose pattern is `handdrawn-solid`). */
function handFilter(doc: Document): SVGElement {
  const defs = el(doc, 'defs', {});
  const filter = el(doc, 'filter', { id: HAND_FILTER, filterUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 });
  filter.appendChild(el(doc, 'feTurbulence', { type: 'fractalNoise', baseFrequency: 0.035, numOctaves: 2, seed: 7, result: 'noise' }));
  filter.appendChild(el(doc, 'feDisplacementMap', { in: 'SourceGraphic', in2: 'noise', scale: 3.5, xChannelSelector: 'R', yChannelSelector: 'G' }));
  defs.appendChild(filter);
  return defs;
}

function drawSheet(ctx: DrawCtx, svg: SVGSVGElement): void {
  const { doc, layout } = ctx;
  const root = el(doc, 'g', { class: 'mw-content' });
  root.appendChild(handFilter(doc));
  const layers = {
    zones: el(doc, 'g', { class: 'mw-layer mw-zones' }),
    boundaries: el(doc, 'g', { class: 'mw-layer mw-boundaries' }),
    connectors: el(doc, 'g', { class: 'mw-layer mw-connectors' }),
    summaries: el(doc, 'g', { class: 'mw-layer mw-summaries' }),
    topics: el(doc, 'g', { class: 'mw-layer mw-topics' }),
    relationships: el(doc, 'g', { class: 'mw-layer mw-relationships' }),
  };
  // floating topics (stickers) lie over the lines of a tree table, not under them
  const floaters = el(doc, 'g', { class: 'mw-layer mw-floaters' });
  // a spreadsheet's grid sits under its topics; the lines of a tree table and a grid are drawn over the cell fills
  const onTop = (grid: PlacedGrid): boolean => grid.kind === 'tree-table' || (grid.kind === 'grid' && grid.look !== 'brainstorm');
  const gridOnTop = layout.grids.some(onTop);
  for (const grid of layout.grids) if (!onTop(grid)) root.appendChild(drawGrid(ctx, grid));
  root.append(layers.zones, layers.boundaries, layers.connectors, layers.summaries, layers.topics, layers.relationships);
  for (const grid of layout.grids) {
    if (!onTop(grid)) continue;
    const gridLayer = drawGrid(ctx, grid);
    gridLayer.setAttribute('pointer-events', 'none');
    root.appendChild(gridLayer);
  }
  if (gridOnTop) root.appendChild(floaters);
  for (const z of layout.zones ?? []) layers.zones.appendChild(drawZone(ctx, z));
  for (const b of layout.boundaries) layers.boundaries.appendChild(drawBoundary(ctx, b));
  for (const c of layout.connectors) {
    const e = drawConnector(ctx, c);
    if (e) layers.connectors.appendChild(e);
  }
  for (const s of layout.summaries) {
    const e = drawSummary(ctx, s);
    if (e) layers.summaries.appendChild(e);
  }
  // shallow topics first so deeper ones paint on top
  const topics = [...layout.topics.values()].sort((x, y) => x.depth - y.depth);
  for (const t of topics) (gridOnTop && t.role === 'floating' ? floaters : layers.topics).appendChild(drawTopic(ctx, t));
  for (const r of ctx.sheet.relationships) {
    const e = drawRelationship(ctx, r);
    if (e) layers.relationships.appendChild(e);
  }
  const legend = drawLegend(ctx);
  if (legend) root.appendChild(legend);
  svg.replaceChildren(root);
  const b = layout.bounds;
  svg.setAttribute('data-mw-bounds', `${b.x} ${b.y} ${b.width} ${b.height}`);
}

// ---------------------------------------------------------------------------------------------
// renderer

function emptyIndex(): SheetIndex {
  return { topics: new Map(), parent: new Map(), branch: new Map(),
    depth: new Map(), styleDepth: new Map(), numbering: new Map(), map: {}, floatingAuto: new Map() };
}

function resolvePath(src: string): string {
  return src.replace(/^xap:/, '');
}

export function createSheetRenderer(doc: Document, rendererOptions: RendererOptions = {}): SheetRendererEx {
  const width: TextWidthFn = rendererOptions.measureText ?? createTextWidth(doc);
  let env: StyleEnv = { palette: livePalette(false), baseFont: FALLBACK_FONT, index: emptyIndex() };
  let resolveResource: RenderOptions['resolveResource'] = () => undefined;
  const blobUrls = new Map<string, string>();
  const sizes = new Map<string, Size>();

  const liveFont = (): string => {
    try {
      const v = doc.defaultView?.getComputedStyle(doc.body).getPropertyValue('--font-interface').trim();
      return v ? `${v}, ${FALLBACK_FONT}` : FALLBACK_FONT;
    } catch {
      return FALLBACK_FONT;
    }
  };

  const bytesFor = (src: string): Uint8Array | undefined => (/^[a-z]+:\/\//i.test(src) ? undefined : resolveResource(resolvePath(src)));

  const imageSizeOf = (topic: Topic): Size => {
    const img = topic.image;
    if (!img) return DEFAULT_IMAGE;
    let natural = sizes.get(img.src);
    if (!natural) {
      const bytes = bytesFor(img.src);
      natural = (bytes && imageSize(bytes, mimeOf(img.src, bytes))) || DEFAULT_IMAGE;
      if (bytes) sizes.set(img.src, natural);
    }
    return imageFit(natural, img);
  };

  const prepare = (_wb: Workbook, sheet: Sheet, options: Pick<RenderOptions, 'resolveResource' | 'dark'>): void => {
    resolveResource = options.resolveResource;
    sizes.clear();
    const index = buildSheetIndex(sheet);
    // The map is a sheet of paper: its colours follow the map background (white when the file has none, like XMind),
    // not the dark or light mode of the host. Only the selection colour comes from the host.
    const bg = isSet(index.map['svg:fill']) ? normColor(index.map['svg:fill']) : '#ffffff';
    const paper = staticPalette(isDarkColor(bg));
    env = { palette: { ...paper, accent: livePalette(false).accent, onAccent: livePalette(false).onAccent }, baseFont: liveFont(), theme: sheet.theme, index };
  };

  const measure: MeasureFn = (topic: Topic, role: TopicRole, opts?: MeasureOpts): Size & { below: number; underline: boolean } => {
    const style = resolveStyle(env, topic, role);
    const c = layoutContent({ topic, role, style, numbering: env.index.numbering.get(topic.id), imageSize: topic.image ? imageSizeOf(topic) : undefined, hiddenLabels: hiddenLabelsOf(env.index, topic), ...(opts?.textWidth !== undefined && { textWidth: opts.textWidth }) }, width);
    return { width: c.width, height: c.height, below: c.below, underline: style.shape === 'underline' || style.shape === 'doubleUnderline' };
  };

  const imageUrl = (src: string): string | undefined => {
    if (/^(https?:|data:|blob:)/i.test(src)) return src;
    const key = resolvePath(src);
    const hit = blobUrls.get(key);
    if (hit) return hit;
    const bytes = resolveResource(key);
    if (!bytes) return undefined;
    const mime = mimeOf(key, bytes);
    let url: string;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    else url = `data:${mime};base64,${bytesToBase64(bytes)}`;
    blobUrls.set(key, url);
    return url;
  };

  const revokeAll = (): void => {
    for (const u of blobUrls.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
    blobUrls.clear();
  };

  return {
    measure,
    prepare,
    render(svg, wb, sheet, layout, options) {
      // Resources may have changed between renders (paste, undo): urls are rebuilt lazily.
      revokeAll();
      prepare(wb, sheet, options);
      svg.classList.add('mw-svg');
      svg.classList.toggle('mw-readonly', options.readOnly);
      svg.classList.toggle('mw-dark', options.dark);
      // The sheet's own background (theme map fill); white without one, like XMind.
      const sheetBg = env.index.map['svg:fill'];
      svg.style.backgroundColor = isSet(sheetBg) ? normColor(sheetBg) : '#ffffff';
      const selected = new Set([...svg.querySelectorAll('.mw-topic.mw-selected')].map((e) => e.getAttribute('data-topic-id') ?? ''));
      drawSheet({ doc, env, sheet, layout, width, readOnly: options.readOnly, standalone: false, imageUrl, imageSizeOf }, svg);
      if (!svg.hasAttribute('viewBox')) {
        const b = layout.bounds;
        svg.setAttribute('viewBox', `${b.x - 40} ${b.y - 40} ${b.width + 80} ${b.height + 80}`);
      }
      if (selected.size && !options.readOnly) this.setSelection(svg, [...selected]);
    },
    setSelection(svg, topicIds) {
      const ids = new Set(topicIds);
      for (const g of Array.from(svg.querySelectorAll('.mw-topic'))) g.classList.toggle('mw-selected', ids.has(g.getAttribute('data-topic-id') ?? ''));
    },
    dispose() {
      revokeAll();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// export

export interface ExportOptions extends Partial<RenderOptions> {
  /** Document used to build the SVG. Defaults to the global `document`. */
  doc?: Document;
  /** Space around the map, px. Default 24. */
  padding?: number;
  /** CSS colour; "transparent" for none. Default: the palette background. */
  background?: string;
  measureText?: TextWidthFn;
  /** PNG only: pixel ratio. Default 2. */
  scale?: number;
}

function exportDoc(opts: ExportOptions): Document {
  const doc = opts.doc ?? (typeof activeDocument !== 'undefined' ? activeDocument : undefined);
  if (!doc) throw new Error('Map Weaver export needs a DOM Document (pass options.doc).');
  return doc;
}

interface Built {
  svg: SVGSVGElement;
  width: number;
  height: number;
}

function buildStandalone(wb: Workbook, sheet: Sheet, layout: LayoutResult, opts: ExportOptions): Built {
  const doc = exportDoc(opts);
  const dark = opts.dark ?? false;
  const resolve = opts.resolveResource ?? ((p: string) => wb.attachments.get(p));
  const palette: Palette = staticPalette(dark);
  const env: StyleEnv = { palette, baseFont: FALLBACK_FONT, theme: sheet.theme, index: buildSheetIndex(sheet) };
  const width = opts.measureText ?? createTextWidth(doc);
  const sizes = new Map<string, Size>();
  const imageSizeOf = (topic: Topic): Size => {
    const img = topic.image;
    if (!img) return DEFAULT_IMAGE;
    let nat = sizes.get(img.src);
    if (!nat) {
      const bytes = /^[a-z]+:\/\//i.test(img.src) ? undefined : resolve(resolvePath(img.src));
      nat = (bytes && imageSize(bytes, mimeOf(img.src, bytes))) || DEFAULT_IMAGE;
      sizes.set(img.src, nat);
    }
    return imageFit(nat, img);
  };
  const imageUrl = (src: string): string | undefined => {
    if (/^(https?:|data:)/i.test(src)) return src;
    const key = resolvePath(src);
    const bytes = resolve(key);
    return bytes ? `data:${mimeOf(key, bytes)};base64,${bytesToBase64(bytes)}` : undefined;
  };

  const svg = doc.createElementNS(SVG_NS, 'svg');
  drawSheet({ doc, env, sheet, layout, width, readOnly: true, standalone: true, imageUrl, imageSizeOf }, svg);

  const pad = opts.padding ?? 24;
  const b: Rect = layout.bounds;
  const w = Math.max(1, Math.ceil(b.width + pad * 2));
  const h = Math.max(1, Math.ceil(b.height + pad * 2));
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${w} ${h}`);
  svg.removeAttribute('data-mw-bounds');
  const sheetBg = env.index.map['svg:fill'];
  const bg = opts.background ?? (isSet(sheetBg) ? normColor(sheetBg) : palette.bg);
  if (bg !== 'transparent') svg.insertBefore(el(doc, 'rect', { class: 'mw-background', x: b.x - pad, y: b.y - pad, width: w, height: h, fill: bg }), svg.firstChild);
  return { svg, width: w, height: h };
}

/** Standalone SVG markup: all styles inline, images as data URLs, no CSS variables. */
export function exportSvg(wb: Workbook, sheet: Sheet, layout: LayoutResult, opts: ExportOptions = {}): string {
  return serialize(exportDoc(opts), buildStandalone(wb, sheet, layout, opts).svg);
}

function serialize(doc: Document, svg: SVGSVGElement): string {
  const Ser = (doc.defaultView)?.XMLSerializer ?? XMLSerializer;
  return new Ser().serializeToString(svg);
}

/** PNG of the sheet. Uses canvas, so it needs a browser-like environment. */
export async function exportPng(wb: Workbook, sheet: Sheet, layout: LayoutResult, opts: ExportOptions = {}): Promise<Blob> {
  const doc = exportDoc(opts);
  const { svg, width, height } = buildStandalone(wb, sheet, layout, opts);
  return svgToPng(serialize(doc, svg), width, height, opts.scale ?? 2);
}

/** PNG of a standalone SVG document (no external styles) of the given size. */
export async function svgToPng(markup: string, width: number, height: number, scale = 2): Promise<Blob> {
  const img = new Image();
  img.decoding = 'async';
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('PNG export: the browser could not decode the generated SVG'));
  });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await loaded;
  const canvas = createEl('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c2d = canvas.getContext('2d');
  if (!c2d) throw new Error('PNG export: no 2D canvas available');
  c2d.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export: canvas.toBlob returned null (image too large?)'))), 'image/png');
  });
}
