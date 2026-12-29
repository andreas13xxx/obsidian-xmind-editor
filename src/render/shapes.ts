import type { ConnectorShape, Rect } from '../layout/types';
import type { Point } from '../model/types';
import type { LinePattern, ShapeKind } from './style';

const f = (n: number): string => String(Math.round(n * 100) / 100);

/** Width of the side bars of `predefinedProcess`. */
export const PROCESS_BAR = 16;

/**
 * Size rules per shape, measured on an XMind 27 screenshot of every shape (Pruefungen-Test.xmind): `grow` widens and
 * heightens the text box; `aspect` fixes height / width; `room` is extra width beside the text; `open` shapes draw
 * strokes only (brackets, quotes) over a plain filled box.
 */
export const SHAPE_SIZE: Partial<Record<ShapeKind, { grow?: number; aspect?: number; room?: number; open?: boolean }>> = {
  waterdrop: { grow: 1.6, aspect: 1 },
  cloud: { grow: 1.5, aspect: 0.62 },
  shield: { grow: 1.2, aspect: 1.15 },
  star: { grow: 2.1, aspect: 0.95 },
  heart: { grow: 1.6, aspect: 0.9 },
  flag: { room: 14 },
  label: { room: 18 },
  bookmark: { room: 30 },
  cutDiamond: { grow: 2, aspect: 0.75 },
  fatLeftArrow: { grow: 1.7, aspect: 0.7 },
  fatRightArrow: { grow: 1.7, aspect: 0.7 },
  database: { room: 0, grow: 1.1 },
  delay: { room: 12 },
  offPageReference: { grow: 1.3 },
  predefinedProcess: { room: PROCESS_BAR * 2 },
  roundBracket: { room: 12, open: true },
  curlyBracket: { room: 14, open: true },
  squareQuote: { room: 10, open: true },
  squareBracket: { open: true },
  singleBookQuote: { open: true },
  doubleBookQuote: { open: true },
};

export function roundedRectPath(w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  return `M${f(rr)} 0H${f(w - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(w)} ${f(rr)}V${f(h - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(w - rr)} ${f(h)}H${f(rr)}A${f(rr)} ${f(rr)} 0 0 1 0 ${f(h - rr)}V${f(rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} 0Z`;
}

/** Path of a topic outline in local coordinates (0,0 = top-left of the box). */
export function shapePath(kind: ShapeKind, w: number, h: number, central = false, lineWidth = 2): string {
  switch (kind) {
    case 'rect':
      return `M0 0H${f(w)}V${f(h)}H0Z`;
    case 'roundedRect':
      return roundedRectPath(w, h, central ? 16 : 8);
    case 'stadium':
      return roundedRectPath(w, h, h / 2);
    case 'ellipse':
    case 'circle':
      return `M0 ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 ${f(w)} ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 1 0 ${f(h / 2)}Z`;
    case 'diamond':
      return `M${f(w / 2)} 0L${f(w)} ${f(h / 2)}L${f(w / 2)} ${f(h)}L0 ${f(h / 2)}Z`;
    case 'parallelogram': {
      const s = Math.min(h * 0.4, w / 4);
      return `M${f(s)} 0H${f(w)}L${f(w - s)} ${f(h)}H0Z`;
    }
    case 'hexagon': {
      const s = Math.min(h / 2, w / 4);
      return `M${f(s)} 0H${f(w - s)}L${f(w)} ${f(h / 2)}L${f(w - s)} ${f(h)}H${f(s)}L0 ${f(h / 2)}Z`;
    }
    case 'roundedHexagon': {
      // pointed top and bottom, upright sides (Steps of Problem solving.xmind)
      const s = h * 0.17;
      return `M${f(w / 2)} 0L${f(w)} ${f(s)}V${f(h - s)}L${f(w / 2)} ${f(h)}L0 ${f(h - s)}V${f(s)}Z`;
    }
    case 'cloud': {
      // Approximation: ellipse-ish outline with scallops (arcs bulging outwards).
      const n = Math.max(6, Math.round((w + h) / 28));
      const cx = w / 2;
      const cy = h / 2;
      const rx = w / 2 - 3;
      const ry = h / 2 - 3;
      let d = '';
      let prev: Point | undefined;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const p = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
        if (!prev) d = `M${f(p.x)} ${f(p.y)}`;
        else {
          const r = Math.hypot(p.x - prev.x, p.y - prev.y) * 0.62;
          d += `A${f(r)} ${f(r)} 0 0 1 ${f(p.x)} ${f(p.y)}`;
        }
        prev = p;
      }
      return `${d}Z`;
    }
    case 'stack': {
      const o = STACK_OFFSET;
      return `M0 0H${f(w - o)}V${f(h - o)}H0ZM${f(o)} ${f(h - o)}V${f(h)}H${f(w)}V${f(o)}H${f(w - o)}`;
    }
    case 'singleBookQuote':
    case 'doubleBookQuote': {
      const c = Math.min(QUOTE_W, w / 4);
      const chev = (x: number, dir: 1 | -1): string => `M${f(x + dir * c)} 0L${f(x)} ${f(h / 2)}L${f(x + dir * c)} ${f(h)}`;
      const dbl = kind === 'doubleBookQuote' ? c * 0.6 : 0;
      return chev(0, 1) + chev(w, -1) + (dbl ? chev(dbl, 1) + chev(w - dbl, -1) : '');
    }
    case 'squareBracket': {
      const c = Math.min(QUOTE_W, w / 4);
      return `M${f(c)} 0H0V${f(h)}H${f(c)}M${f(w - c)} 0H${f(w)}V${f(h)}H${f(w - c)}`;
    }
    case 'singleQuote':
    case 'doubleQuote': {
      const n = kind === 'doubleQuote' ? 2 : 1;
      let d = '';
      // opening marks (66) at the upper left, closing marks (99) at the upper right
      for (let i = 0; i < n; i++) {
        d += quoteMark(4 + i * 13, h * 0.14, false) + quoteMark(w - 4 - i * 13 - 11, h * 0.14, true);
      }
      return d;
    }
    case 'waterdrop':
      return `M${f(w / 2)} 0H${f(w)}V${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 0 1 ${f(w / 2)} ${f(h)}A${f(w / 2)} ${f(h / 2)} 0 0 1 0 ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 0 1 ${f(w / 2)} 0Z`;
    case 'shield':
      return `M0 ${f(h * 0.12)}Q${f(w * 0.3)} ${f(h * 0.12)} ${f(w / 2)} 0Q${f(w * 0.7)} ${f(h * 0.12)} ${f(w)} ${f(h * 0.12)}V${f(h * 0.55)}Q${f(w)} ${f(h * 0.85)} ${f(w / 2)} ${f(h)}Q0 ${f(h * 0.85)} 0 ${f(h * 0.55)}Z`;
    case 'star': {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 1 : 0.45;
        pts.push(`${f(w / 2 + (w / 2) * r * Math.cos(a))} ${f(h * 0.55 + (h * 0.55) * r * Math.sin(a))}`);
      }
      return `M${pts.join('L')}Z`;
    }
    case 'heart':
      return `M${f(w / 2)} ${f(h)}C${f(w * 0.2)} ${f(h * 0.72)} 0 ${f(h * 0.5)} 0 ${f(h * 0.28)}C0 ${f(h * 0.08)} ${f(w * 0.18)} 0 ${f(w * 0.3)} 0C${f(w * 0.42)} 0 ${f(w / 2)} ${f(h * 0.12)} ${f(w / 2)} ${f(h * 0.12)}C${f(w / 2)} ${f(h * 0.12)} ${f(w * 0.58)} 0 ${f(w * 0.7)} 0C${f(w * 0.82)} 0 ${f(w)} ${f(h * 0.08)} ${f(w)} ${f(h * 0.28)}C${f(w)} ${f(h * 0.5)} ${f(w * 0.8)} ${f(h * 0.72)} ${f(w / 2)} ${f(h)}Z`;
    case 'flag': {
      const s = h * 0.3;
      return `M${f(s)} 0H${f(w)}V${f(h)}H${f(s)}L0 ${f(h / 2)}Z`;
    }
    case 'label': {
      const s = h * 0.45;
      return `M0 0H${f(w - s)}L${f(w)} ${f(h / 2)}L${f(w - s)} ${f(h)}H0Z`;
    }
    case 'bookmark': {
      const s = h * 0.6;
      return `M0 0H${f(w)}V${f(h)}H0L${f(s)} ${f(h / 2)}Z`;
    }
    case 'card':
      // a thicker edge on the left
      return `${roundedRectPath(w, h, 6)}M${f(lineWidth * 1.2)} 4V${f(h - 4)}`;
    case 'shadowCard':
      // a thicker edge along the bottom
      return `${roundedRectPath(w, h, 6)}M4 ${f(h - lineWidth * 1.2)}H${f(w - 4)}`;
    case 'cutDiamond':
      return `M${f(w * 0.14)} 0H${f(w * 0.86)}L${f(w)} ${f(h * 0.3)}L${f(w / 2)} ${f(h)}L0 ${f(h * 0.3)}Z`;
    case 'trapezoid': {
      const s = h * 0.25;
      return `M0 0H${f(w - s)}L${f(w)} ${f(h)}H0Z`;
    }
    case 'ellipticRect': {
      const s = Math.min(h * 0.12, 8);
      return `M0 ${f(s)}Q${f(w / 2)} ${f(-s)} ${f(w)} ${f(s)}V${f(h - s)}Q${f(w / 2)} ${f(h + s)} 0 ${f(h - s)}Z`;
    }
    case 'singleBreakAngle': {
      const c = 8;
      return `M0 0H${f(w - c)}L${f(w)} ${f(c)}V${f(h)}H0ZM${f(w - c)} 0V${f(c)}H${f(w)}`;
    }
    case 'roundBracket': {
      const c = Math.min(QUOTE_W * 0.7, w / 4);
      return `M${f(c)} 0Q0 ${f(h / 2)} ${f(c)} ${f(h)}M${f(w - c)} 0Q${f(w)} ${f(h / 2)} ${f(w - c)} ${f(h)}`;
    }
    case 'curlyBracket': {
      const c = Math.min(QUOTE_W * 0.7, w / 4);
      const side = (x: number, dir: 1 | -1): string =>
        `M${f(x + dir * c)} 0Q${f(x + (dir * c) / 2)} 0 ${f(x + (dir * c) / 2)} ${f(h * 0.2)}V${f(h * 0.4)}Q${f(x + (dir * c) / 2)} ${f(h / 2)} ${f(x)} ${f(h / 2)}Q${f(x + (dir * c) / 2)} ${f(h / 2)} ${f(x + (dir * c) / 2)} ${f(h * 0.6)}V${f(h * 0.8)}Q${f(x + (dir * c) / 2)} ${f(h)} ${f(x + dir * c)} ${f(h)}`;
      return side(0, 1) + side(w, -1);
    }
    case 'squareQuote': {
      const c = Math.min(QUOTE_W, w / 4);
      return `M${f(c)} 0H0V${f(c)}M${f(w - c)} ${f(h)}H${f(w)}V${f(h - c)}`;
    }
    case 'fatLeftArrow':
    case 'fatRightArrow': {
      const hh = Math.min(w * 0.35, h * 0.8);
      const t = h * 0.2;
      const d = `M0 ${f(h / 2)}L${f(hh)} 0V${f(t)}H${f(w)}V${f(h - t)}H${f(hh)}V${f(h)}Z`;
      if (kind === 'fatLeftArrow') return d;
      return `M${f(w)} ${f(h / 2)}L${f(w - hh)} 0V${f(t)}H0V${f(h - t)}H${f(w - hh)}V${f(h)}Z`;
    }
    case 'database': {
      const e = Math.min(h * 0.14, 10);
      return `M0 ${f(e)}A${f(w / 2)} ${f(e)} 0 0 1 ${f(w)} ${f(e)}V${f(h - e)}A${f(w / 2)} ${f(e)} 0 0 1 0 ${f(h - e)}ZM0 ${f(e)}A${f(w / 2)} ${f(e)} 0 0 0 ${f(w)} ${f(e)}`;
    }
    case 'delay':
      return `M0 0H${f(w - h / 2)}A${f(h / 2)} ${f(h / 2)} 0 0 1 ${f(w - h / 2)} ${f(h)}H0Z`;
    case 'document':
    case 'multiDocument': {
      const o = kind === 'multiDocument' ? 6 : 0;
      const a = h * 0.1;
      const W = w - o;
      const H = h - o;
      const body = `M0 ${f(o)}H${f(W)}V${f(o + H - a)}C${f(W * 0.75)} ${f(o + H - 3 * a)} ${f(W * 0.25)} ${f(o + H + a)} 0 ${f(o + H - a)}Z`;
      return o ? `${body}M3 ${f(o)}V3H${f(W + 3)}V${f(o + H - a - 3)}M6 3V0H${f(w)}V${f(H - a - 6)}` : body;
    }
    case 'manualInput': {
      const s = h * 0.3;
      return `M0 ${f(s)}L${f(w)} 0V${f(h)}H0Z`;
    }
    case 'manualOperation': {
      const s = h * 0.25;
      return `M0 0H${f(w)}L${f(w - s)} ${f(h)}H${f(s)}Z`;
    }
    case 'offPageReference':
      return `M0 0H${f(w)}V${f(h * 0.6)}L${f(w / 2)} ${f(h)}L0 ${f(h * 0.6)}Z`;
    case 'predefinedProcess': {
      const c = PROCESS_BAR;
      return `M0 0H${f(w)}V${f(h)}H0ZM${f(c)} 0V${f(h)}M${f(w - c)} 0V${f(h)}`;
    }
    case 'underline':
    case 'none':
      return `M0 ${f(h)}H${f(w)}`;
    case 'doubleUnderline':
      // two lines, one stroke width apart (XMind: lines about as thick as the gap between them)
      return `M0 ${f(h)}H${f(w)}M0 ${f(h - lineWidth * 2)}H${f(w)}`;
  }
}

/**
 * A rectangle drawn as if by hand: each side is a slightly wavy line, drawn twice with a small offset. The wobble comes
 * from the rectangle's own numbers, so the same cell looks the same every time it is drawn.
 */
export function handDrawnRect(r: { x: number; y: number; width: number; height: number }): string {
  let seed = (Math.round(r.x * 7) ^ Math.round(r.y * 13) ^ Math.round(r.width * 31) ^ Math.round(r.height * 17)) >>> 0 || 1;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  const side = (x1: number, y1: number, x2: number, y2: number): string => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(2, Math.round(len / 40));
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    let d = '';
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const j = rnd() * 2.4;
      d += `${i === 0 ? 'M' : 'L'}${f(x1 + (x2 - x1) * t + nx * j)} ${f(y1 + (y2 - y1) * t + ny * j)}`;
    }
    return d;
  };
  const { x, y, width: w, height: h } = r;
  const pass = (): string => side(x, y, x + w, y) + side(x + w, y, x + w, y + h).replace(/^M/, 'L') + side(x + w, y + h, x, y + h).replace(/^M/, 'L') + side(x, y + h, x, y).replace(/^M/, 'L');
  return pass() + pass();
}

/** How far the back card of a `stack` shape peeks out, px. */
export const STACK_OFFSET = 7;

/** Width of the bracket shapes, px. */
const QUOTE_W = 12;

/** One filled quotation mark (a dot with a tail), 11px wide; `closing` = the 99 form. */
function quoteMark(x: number, y: number, closing: boolean): string {
  const r = 5;
  const cx = x + r;
  const cy = y + r;
  if (closing) return `M${f(cx - r)} ${f(cy)}A${r} ${r} 0 1 1 ${f(cx + r)} ${f(cy)}C${f(cx + r)} ${f(cy + 7)} ${f(cx)} ${f(cy + 11)} ${f(cx - 6)} ${f(cy + 12)}C${f(cx - 2)} ${f(cy + 8)} ${f(cx - r)} ${f(cy + 5)} ${f(cx - r)} ${f(cy)}Z`;
  return `M${f(cx + r)} ${f(cy)}A${r} ${r} 0 1 0 ${f(cx - r)} ${f(cy)}C${f(cx - r)} ${f(cy + 7)} ${f(cx)} ${f(cy + 11)} ${f(cx + 6)} ${f(cy + 12)}C${f(cx + 2)} ${f(cy + 8)} ${f(cx + r)} ${f(cy + 5)} ${f(cx + r)} ${f(cy)}Z`;
}

export function dashFor(pattern: LinePattern, width: number): { dasharray?: string; linecap?: 'round' } {
  const w = Math.max(width, 1);
  if (pattern === 'dashed') return { dasharray: `${f(w * 3.5)} ${f(w * 2)}` };
  if (pattern === 'dotted') return { dasharray: `0.1 ${f(w * 2)}`, linecap: 'round' };
  if (pattern === 'dash-dot') return { dasharray: `${f(w * 3.5)} ${f(w * 2)} 0.1 ${f(w * 2)}`, linecap: 'round' };
  if (pattern === 'dash-dot-dot') return { dasharray: `${f(w * 3.5)} ${f(w * 2)} 0.1 ${f(w * 2)} 0.1 ${f(w * 2)}`, linecap: 'round' };
  return {};
}

/** Polyline through `pts` with rounded corners of radius `r` (r=0: sharp). */
export function polylinePath(pts: readonly Point[], r = 0): string {
  const first = pts[0];
  if (!first) return '';
  if (pts.length === 1) return `M${f(first.x)} ${f(first.y)}`;
  let d = `M${f(first.x)} ${f(first.y)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i] as Point;
    const prev = pts[i - 1] as Point;
    const next = pts[i + 1];
    if (r <= 0 || !next) {
      d += `L${f(p.x)} ${f(p.y)}`;
      continue;
    }
    const l1 = Math.hypot(p.x - prev.x, p.y - prev.y);
    const l2 = Math.hypot(next.x - p.x, next.y - p.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.5) {
      d += `L${f(p.x)} ${f(p.y)}`;
      continue;
    }
    const a = { x: p.x + ((prev.x - p.x) / l1) * rr, y: p.y + ((prev.y - p.y) / l1) * rr };
    const b = { x: p.x + ((next.x - p.x) / l2) * rr, y: p.y + ((next.y - p.y) / l2) * rr };
    d += `L${f(a.x)} ${f(a.y)}Q${f(p.x)} ${f(p.y)} ${f(b.x)} ${f(b.y)}`;
  }
  return d;
}

/** Cubic bezier segments (as control point triples) of a Catmull-Rom spline through pts. */
function splineSegments(pts: readonly Point[]): Array<[Point, Point, Point, Point]> {
  const out: Array<[Point, Point, Point, Point]> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)] as Point;
    const p1 = pts[i] as Point;
    const p2 = pts[i + 1] as Point;
    const p3 = pts[Math.min(pts.length - 1, i + 2)] as Point;
    out.push([
      p1,
      { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p2,
    ]);
  }
  return out;
}

/** Two-point curve control points: leaves/enters horizontally, or vertically when mostly vertical. */
function curveSegment(a: Point, b: Point, axis?: Axis): [Point, Point, Point, Point] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (axis === 'h' || (axis === undefined && Math.abs(dx) >= Math.abs(dy))) // XMind's curve is a quadratic arc with its corner at (a.x, b.y): it leaves the parent steeply and flattens into the child
    return [a, { x: a.x, y: a.y + (dy * 2) / 3 }, { x: b.x - (dx * 2) / 3, y: b.y }, b];
  return [a, { x: a.x, y: a.y + dy / 2 }, { x: b.x, y: b.y - dy / 2 }, b];
}

/** Direction a branch runs in: 'h' leaves the parent sideways (maps, logic charts, trees), 'v' up or down (org charts). */
export type Axis = 'h' | 'v';

/** Right-angle path a -> trunk -> b. `ratio` is where the trunk stands between the two (0.5: in the middle). */
function elbowPoints(a: Point, b: Point, ratio = 0.5, axis?: Axis): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (axis === 'h' || (axis === undefined && Math.abs(dx) >= Math.abs(dy))) return [a, { x: a.x + dx * ratio, y: a.y }, { x: a.x + dx * ratio, y: b.y }, b];
  return [a, { x: a.x, y: a.y + dy * ratio }, { x: b.x, y: a.y + dy * ratio }, b];
}

/** Curve that leaves `a` in direction `t` and enters `b` horizontally. */
function curveFrom(a: Point, b: Point, t: Point): [Point, Point, Point, Point] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // fan from the side of a topic: XMind draws a quadratic arc with its corner at (a.x, b.y), so the line leaves the border
  // steeply and flattens into the child (not an S-curve)
  if (t.x !== 0 && t.y === 0 && dx * t.x > 0) return [a, { x: a.x, y: a.y + (dy * 2) / 3 }, { x: b.x - (dx * 2) / 3, y: b.y }, b];
  const k1 = t.x !== 0 ? Math.abs(dx) / 2 : Math.max(24, Math.abs(dy) * 0.6);
  const k2 = Math.max(24, Math.abs(dx) / 2);
  return [a, { x: a.x + t.x * k1, y: a.y + t.y * k1 }, { x: b.x - Math.sign(dx || 1) * k2, y: b.y }, b];
}

/** Effective polyline/curve points for a connector. Two-point elbows are expanded to right angles. */
export function connectorGeometry(points: readonly Point[], shape: ConnectorShape, opts: { tangent?: Point; axis?: Axis } = {}): { segments?: Array<[Point, Point, Point, Point]>; poly?: Point[]; radius: number } {
  const { tangent, axis } = opts;
  const a = points[0];
  const b = points[points.length - 1];
  if (!a || !b) return { poly: [], radius: 0 };
  switch (shape) {
    case 'curve':
      if (points.length <= 2 && tangent) return { segments: [curveFrom(a, b, tangent)], radius: 0 };
      return { segments: points.length <= 2 ? [curveSegment(a, b, axis)] : splineSegments(points), radius: 0 };
    case 'elbow':
      return { poly: points.length <= 2 ? elbowPoints(a, b, 0.5, axis) : [...points], radius: 0 };
    case 'rounded-elbow':
      return { poly: points.length <= 2 ? elbowPoints(a, b, 0.5, axis) : [...points], radius: 8 };
    case 'fold':
      return { poly: points.length <= 2 ? elbowPoints(a, b, 0.3, axis) : [...points], radius: 0 };
    case 'rounded-fold':
      return { poly: points.length <= 2 ? elbowPoints(a, b, 0.3, axis) : [...points], radius: 8 };
    case 'arc':
      return { poly: points.length <= 2 ? elbowPoints(a, b, 0.5, axis) : [...points], radius: 1000 };
    case 'bracket':
      return { poly: [...points], radius: 6 };
    case 'straight':
    case 'fishbone-bone':
      return { poly: points.length > 2 ? [...points] : [a, b], radius: 0 };
  }
}

/**
 * Curly brace `{` through three points [tip, top, bottom]: the tip points at the parent, top and
 * bottom lie on the spine; the ends turn towards the children. Mirrors for left-hand braces.
 */
export function bracePath(tip: Point, top: Point, bottom: Point): string {
  const dir = top.x >= tip.x ? 1 : -1;
  const x = top.x;
  const span = bottom.y - top.y;
  const r = Math.max(0, Math.min(12, span / 4));
  const ym = tip.y;
  const ex = x + dir * r;
  return [
    `M${f(ex)} ${f(top.y)}`,
    `Q${f(x)} ${f(top.y)} ${f(x)} ${f(top.y + r)}`,
    `V${f(ym - r)}`,
    `Q${f(x)} ${f(ym)} ${f(tip.x)} ${f(ym)}`,
    `Q${f(x)} ${f(ym)} ${f(x)} ${f(ym + r)}`,
    `V${f(bottom.y - r)}`,
    `Q${f(x)} ${f(bottom.y)} ${f(ex)} ${f(bottom.y)}`,
  ].join('');
}

export function connectorPath(points: readonly Point[], shape: ConnectorShape, opts: { tangent?: Point; axis?: Axis } = {}): string {
  if (shape === 'bracket' && points.length === 3) return bracePath(points[0] as Point, points[1] as Point, points[2] as Point);
  const g = connectorGeometry(points, shape, opts);
  if (g.segments) {
    const first = g.segments[0];
    if (!first) return '';
    let d = `M${f(first[0].x)} ${f(first[0].y)}`;
    for (const [, c1, c2, p] of g.segments) d += `C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(p.x)} ${f(p.y)}`;
    return d;
  }
  return polylinePath(g.poly ?? [], g.radius);
}

export function cubicAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Closed polygon path for a tapered branch: `w0` thick at the parent, ~1px at the child. */
export function taperedPath(points: readonly Point[], shape: ConnectorShape, w0: number, opts: { tangent?: Point; axis?: Axis } = {}): string {
  const g = connectorGeometry(points, shape, opts);
  const samples: Point[] = [];
  if (g.segments) {
    g.segments.forEach(([a, b, c, d], si) => {
      for (let i = si === 0 ? 0 : 1; i <= 12; i++) samples.push(cubicAt(a, b, c, d, i / 12));
    });
  } else samples.push(...(g.poly ?? []));
  if (samples.length < 2) return '';
  const left: Point[] = [];
  const right: Point[] = [];
  samples.forEach((p, i) => {
    const a = samples[Math.max(0, i - 1)] as Point;
    const b = samples[Math.min(samples.length - 1, i + 1)] as Point;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const half = (w0 / 2) * (1 - i / (samples.length - 1)) + 0.5;
    left.push({ x: p.x + nx * half, y: p.y + ny * half });
    right.push({ x: p.x - nx * half, y: p.y - ny * half });
  });
  return `${polylinePath([...left, ...right.reverse()])}Z`;
}

/** Point where the ray from the rect centre towards `target` leaves the rect (plus `pad`). */
export function rectEdgePoint(r: Rect, target: Point, pad = 0): Point {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const sx = dx === 0 ? Infinity : (r.width / 2 + pad) / Math.abs(dx);
  const sy = dy === 0 ? Infinity : (r.height / 2 + pad) / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

/** Arrow head polygon/shape path at `tip`, pointing along `angle` (radians). */
export function arrowHead(kind: string, tip: Point, angle: number, size: number): { d: string; filled: boolean } | undefined {
  const k = (kind.split('.').pop() ?? '').toLowerCase();
  if (!k || k === 'none') return undefined;
  const rot = (x: number, y: number): string => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return `${f(tip.x + x * c - y * s)} ${f(tip.y + x * s + y * c)}`;
  };
  switch (k) {
    case 'triangle':
      return { d: `M${rot(0, 0)}L${rot(-size, -size / 2)}L${rot(-size, size / 2)}Z`, filled: true };
    case 'antitriangle':
      // points back at the line
      return { d: `M${rot(-size, 0)}L${rot(0, -size / 2)}L${rot(0, size / 2)}Z`, filled: true };
    case 'spearhead':
      return { d: `M${rot(0, 0)}L${rot(-size, -size / 2)}L${rot(-size * 0.7, 0)}L${rot(-size, size / 2)}Z`, filled: true };
    case 'dot':
      return { d: `M${rot(0, 0)}A${f(size / 3)} ${f(size / 3)} 0 1 1 ${rot(-size * 0.66, 0)}A${f(size / 3)} ${f(size / 3)} 0 1 1 ${rot(0, 0)}Z`, filled: true };
    case 'diamond':
      return { d: `M${rot(0, 0)}L${rot(-size / 2, -size / 3)}L${rot(-size, 0)}L${rot(-size / 2, size / 3)}Z`, filled: true };
    case 'square':
      return { d: `M${rot(0, -size / 3)}L${rot(-size * 0.66, -size / 3)}L${rot(-size * 0.66, size / 3)}L${rot(0, size / 3)}Z`, filled: true };
    case 'attached':
      // a short bar across the line end (XMind 27 screenshot)
      return { d: `M${rot(0, -size / 2)}L${rot(0, size / 2)}`, filled: false };
    case 'herringbone': {
      // three open chevrons pointing back at the line (XMind 27 screenshot with a 4pt line)
      const c = (x: number): string => `M${rot(x, -size / 3)}L${rot(x - size * 0.3, 0)}L${rot(x, size / 3)}`;
      return { d: c(0) + c(-size * 0.3) + c(-size * 0.6), filled: false };
    }
    case 'doublearrow':
      // two triangles one behind the other
      return { d: `M${rot(0, 0)}L${rot(-size * 0.55, -size / 3)}L${rot(-size * 0.55, size / 3)}ZM${rot(-size * 0.45, 0)}L${rot(-size, -size / 3)}L${rot(-size, size / 3)}Z`, filled: true };
    case 'hook':
      // one barb on one side
      return { d: `M${rot(0, 0)}L${rot(-size, -size / 2)}L${rot(-size * 0.7, 0)}Z`, filled: true };
    case 'arrow':
      return { d: `M${rot(-size, -size / 2)}L${rot(0, 0)}L${rot(-size, size / 2)}`, filled: false };
    default:
      // XMind 27 draws no head for the other names it lists (normal, ring, squarering, eye)
      return undefined;
  }
}

