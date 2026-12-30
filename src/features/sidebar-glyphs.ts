/**
 * Small drawings (viewBox 40x26) for the picker rows of the sidebar: shapes, line patterns, arrow heads and so on.
 * One table per kind, so a new choice only needs one more entry.
 */
export interface GlyphPart {
  d: string;
  /** Filled with the text colour (arrow heads, solid fills). */
  fill?: boolean;
  dash?: string;
  width?: number;
}
export type Glyph = ReadonlyArray<string | GlyphPart>;

const oval = (cx: number, cy: number, rx: number, ry: number): string => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;

export const SHAPE_GLYPHS: Record<string, Glyph> = {
  rect: ['M8 5h24v16H8z'],
  roundedRect: ['M12 5h16a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z'],
  ellipse: [oval(20, 13, 13, 8.5)],
  diamond: ['M20 3L34 13L20 23L6 13z'],
  underline: ['M8 20h24'],
  doubleUnderline: ['M8 17h24', 'M8 21h24'],
  circle: [oval(20, 13, 10, 10)],
  hexagon: ['M12 4h16l6 9l-6 9H12l-6-9z'],
  roundedhexagon: ['M14 4h12q3 0 4.5 2.5l3 5.5q1 1 0 2l-3 5.5Q29 22 26 22H14q-3 0-4.5-2.5l-3-5.5q-1-1 0-2l3-5.5Q11 4 14 4z'],
  parallelogram: ['M13 5h21l-7 16H6z'],
  cloud: ['M12 21a5 5 0 0 1-1-9.9a7 7 0 0 1 13-2a5.5 5.5 0 0 1 5 9a4 4 0 0 1-2 3z'],
  squareBracket: ['M13 5H9v16h4', 'M27 5h4v16h-4'],
  none: [{ d: 'M8 5h24v16H8z', dash: '2 3' }],
};

const LINE = (dash?: string): GlyphPart => ({ d: 'M5 13h30', width: 2.2, ...(dash ? { dash } : {}) });
export const PATTERN_GLYPHS: Record<string, Glyph> = {
  solid: [LINE()],
  dash: [LINE('6 4')],
  dot: [LINE('0.1 4.5')],
  'handdrawn-solid': [{ d: 'M5 13q3.3-3.5 6.6 0t6.6 0t6.6 0t6.6 0t4.6 0', width: 2.2 }],
};

export const FILL_GLYPHS: Record<string, Glyph> = {
  solid: [{ d: 'M8 5h24v16H8z', fill: true }],
  none: ['M8 5h24v16H8z'],
  'solid-hand-drawn': [{ d: 'M8 6l8-1.5l16 1.5l1 7l-1 8l-16 1l-9-1.5l1-8z', fill: true }],
};

/** Arrow head at the right end of a line; the begin of a line is drawn mirrored by the picker. */
export function arrowGlyph(value: string): Glyph {
  const parts: Array<string | GlyphPart> = [];
  switch (value) {
    case 'dot':
      parts.push({ d: 'M5 13h25', width: 2 }, { d: oval(33, 13, 3.2, 3.2), fill: true });
      break;
    case 'spearhead':
      parts.push({ d: 'M5 13h25', width: 2 }, { d: 'M36 13L25 7.5L28.5 13L25 18.5z', fill: true });
      break;
    case 'diamond':
      parts.push({ d: 'M5 13h20', width: 2 }, { d: 'M25 13L30.5 8.5L36 13L30.5 17.5z', fill: true });
      break;
    case 'square':
      parts.push({ d: 'M5 13h25', width: 2 }, { d: 'M30 9.5h6v7h-6z', fill: true });
      break;
    case 'attached':
      parts.push({ d: 'M5 13h30', width: 2 }, 'M27 6.5L35 13L27 19.5');
      break;
    default:
      parts.push({ d: 'M5 13h30', width: 2 });
  }
  return parts;
}

export const OBJECT_GLYPHS: Record<string, Glyph> = {
  roundedRect: [{ d: 'M12 5h16a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z', dash: '4 3' }],
  rect: [{ d: 'M8 5h24v16H8z', dash: '4 3' }],
  round: ['M24 4q-6 0-6 6v1.5q0 1.5-5 1.5q5 0 5 1.5V16q0 6 6 6', 'M13 13H6'],
  square: ['M26 4h-6v18h6', 'M20 13H8'],
  curved: ['M5 21C14 1 26 25 33 7', { d: 'M36 4L29 6L34 11z', fill: true }],
  straight: ['M5 21L33 7', { d: 'M36 5.5L29 6L32.5 11.5z', fill: true }],
};

// ---- structures: a small map of the kind, drawn from the id (the viewBox is 40x26)

const box = (x: number, y: number, w = 8, h = 4): string => `M${x} ${y}h${w}v${h}h${-w}z`;

const STRUCTURE_BASE: Record<string, Glyph> = {
  map: [box(16, 11, 8, 4), 'M16 13h-3 M13 13L10 7 M13 13L10 19 M24 13h3 M27 13l3-6 M27 13l3 6', box(2, 5, 8, 3), box(2, 18, 8, 3), box(30, 5, 8, 3), box(30, 18, 8, 3)],
  logic: [box(3, 11, 8, 4), 'M11 13h4 M15 6V20 M15 6h4 M15 13h4 M15 20h4', box(19, 4, 10, 4), box(19, 11, 10, 4), box(19, 18, 10, 4)],
  org: [box(14, 3, 12, 4), 'M20 7v4 M9 11h22 M9 11v3 M31 11v3', box(4, 14, 10, 4), box(26, 14, 10, 4), box(15, 14, 10, 4), 'M20 11v3'],
  tree: [box(4, 3, 12, 4), 'M7 7V22 M7 12h4 M7 18h4 M7 22h0', box(11, 10, 14, 4), box(11, 16, 14, 4), box(11, 22, 14, 3)],
  treeEdge: [box(4, 3, 12, 4), 'M4 7V22 M4 12h5 M4 18h5', box(9, 10, 14, 4), box(9, 16, 14, 4)],
  brace: [box(3, 11, 8, 4), 'M14 4q-3 0-3 4v3q0 2-2 2q2 0 2 2v3q0 4 3 4', box(19, 4, 12, 4), box(19, 11, 12, 4), box(19, 18, 12, 4)],
  fishbone: ['M3 13h28', box(31, 10, 6, 6), 'M9 4l5 9 M9 22l5-9 M18 4l5 9 M18 22l5-9'],
  timelineH: ['M2 13h36', 'M9 13v-4 M9 9h0', box(5, 3, 8, 4), 'M19 13v4', box(15, 19, 8, 4), 'M29 13v-4', box(25, 3, 8, 4)],
  timelineHAxis: ['M2 13h36', box(3, 11, 7, 4), box(16, 11, 7, 4), box(29, 11, 7, 4), 'M6 11V6 M19 15v5 M32 11V6'],
  timelineV: ['M20 2v22', box(4, 4, 11, 4), box(25, 11, 11, 4), box(4, 18, 11, 4), 'M15 6h5 M20 13h5 M15 20h5'],
  matrix: ['M4 3h32v20H4z', { d: 'M4 3h32v6H4z', fill: true }, 'M4 16h32 M14 9v14 M25 9v14'],
  grid: [box(3, 3, 10, 7), box(15, 3, 10, 7), box(27, 3, 10, 7), box(3, 14, 10, 7), box(15, 14, 10, 7), box(27, 14, 10, 7)],
  treeTable: [box(3, 3, 10, 4), 'M5 7v11', 'M5 12h3', 'M5 18h3', box(8, 10, 8, 4), box(8, 16, 8, 4), 'M20 3h16v20H20z', 'M20 9h16 M20 15h16 M28 3v20'],
};

/** The picture for a structureClass id, and whether it is drawn mirrored (left/right, upwards). */
export function structureGlyph(id: string): { glyph: Glyph; flipX: boolean; flipY: boolean } {
  const s = id.toLowerCase();
  let glyph: Glyph;
  if (/\.horizontal\.(up|down)$/.test(s)) glyph = STRUCTURE_BASE.map!;
  else if (s.includes('treetable')) glyph = STRUCTURE_BASE.treeTable!;
  else if (s.includes('spreadsheet')) glyph = STRUCTURE_BASE.matrix!;
  else if (s.includes('.grid')) glyph = STRUCTURE_BASE.grid!;
  else if (s.includes('fishbone')) glyph = STRUCTURE_BASE.fishbone!;
  else if (s.includes('timeline.horizontal') && !s.endsWith('.up') && !s.endsWith('.down')) glyph = STRUCTURE_BASE.timelineHAxis!;
  else if (s.includes('timeline') && s.includes('horizontal')) glyph = STRUCTURE_BASE.timelineH!;
  else if (s.includes('timeline')) glyph = STRUCTURE_BASE.timelineV!;
  else if (s.includes('brace')) glyph = STRUCTURE_BASE.brace!;
  else if (s.includes('org-chart')) glyph = STRUCTURE_BASE.org!;
  else if (s.includes('logic')) glyph = STRUCTURE_BASE.logic!;
  else if (s.includes('branch-aligned')) glyph = STRUCTURE_BASE.treeEdge!;
  else if (s.includes('.tree.')) glyph = STRUCTURE_BASE.tree!;
  else glyph = STRUCTURE_BASE.map!;
  const flipX = /\.left\b|leftheaded|\.rtl\b/.test(s) && !s.includes('branch-aligned.right') ? true : s.includes('branch-aligned.right');
  const flipY = /\.(up|btt)\b/.test(s) && !s.endsWith('.horizontal.up');
  return { glyph, flipX: s.includes('fishbone') ? false : flipX, flipY };
}

/** Small drawing (viewBox 40x26). Strings are outlines, objects can be filled or dashed; `flip` mirrors it left to right. */
export function glyphIcon(parent: HTMLElement, glyph: Glyph, flip = false, flipY = false): SVGElement {
  const svg = activeDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 40 26');
  svg.setAttribute('width', '40');
  svg.setAttribute('height', '26');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const g = activeDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
  if (flip || flipY) g.setAttribute('transform', `translate(${flip ? 40 : 0} ${flipY ? 26 : 0}) scale(${flip ? -1 : 1} ${flipY ? -1 : 1})`);
  for (const part of glyph) {
    const o = typeof part === 'string' ? { d: part } : part;
    const p = activeDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', o.d);
    if ('fill' in o && o.fill) p.setAttribute('fill', 'currentColor');
    if ('dash' in o && o.dash) p.setAttribute('stroke-dasharray', o.dash);
    if ('width' in o && o.width) p.setAttribute('stroke-width', String(o.width));
    g.appendChild(p);
  }
  svg.appendChild(g);
  parent.appendChild(svg);
  return svg;
}

