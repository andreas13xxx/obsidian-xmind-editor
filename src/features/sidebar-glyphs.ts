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
