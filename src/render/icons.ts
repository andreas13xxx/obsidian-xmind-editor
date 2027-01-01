import { el, titleEl } from './svg';

/**
 * Built-in icon set, drawn on a 16x16 grid. Colours here are XMind marker data (a red flag
 * stays red), not UI chrome, so they are literal.
 */
type Attr = Record<string, string | number>;
export interface IconShape {
  t: 'circle' | 'rect' | 'path' | 'text' | 'polygon';
  a: Attr;
  text?: string;
}
export interface Icon {
  shapes: IconShape[];
  title: string;
}

const COLORS: Record<string, string> = {
  red: '#e5484d',
  orange: '#f08c00',
  yellow: '#f5c400',
  green: '#2f9e44',
  'light-green': '#74c365',
  blue: '#1c7ed6',
  'light-blue': '#4dabf7',
  purple: '#7048e8',
  navy: '#1b3a8a',
  gray: '#868e96',
  grey: '#868e96',
  'dark-gray': '#495057',
  'dark-grey': '#495057',
  pink: '#e64980',
  brown: '#8d6e63',
  black: '#212529',
  white: '#ffffff',
};

/**
 * Colours of the round markers (priority, flag, tag, task), read off XMind 27 screenshots. XMind puts every one of these
 * in a circle.
 */
const XM = {
  red: '#ff4d4f', orange: '#ff9f45', yellow: '#f2c200', green: '#1fbf84', blue: '#5b7cfa', 'dark-blue': '#2b7de9', purple: '#6a4fc9', 'dark-purple': '#6a4fc9',
  gray: '#9a9a9a', grey: '#9a9a9a', 'dark-gray': '#5f6b86', 'dark-green': '#1f9d8a', slate: '#86aab0', 'slate-light': '#86b0ae',
} as const;
const PRIORITY: string[] = [XM.red, XM.orange, XM.yellow, XM.green, XM.blue, XM.purple, XM.gray, XM.slate, XM['slate-light']];
/** Longest key first, so "dark-blue" is not read as "blue". */
function xmColor(id: string, fallback: string = colorOf(id)): string {
  const hit = Object.keys(XM).sort((a, b) => b.length - a.length).find((k) => id.includes(k));
  return hit ? XM[hit as keyof typeof XM] : fallback;
}
const WHITE = '#ffffff';

function colorOf(rest: string, fallback = '#868e96'): string {
  const hit = Object.keys(COLORS)
    .sort((a, b) => b.length - a.length)
    .find((k) => rest.includes(k));
  return hit ? (COLORS[hit] as string) : fallback;
}

const circle = (cx: number, cy: number, r: number, a: Attr = {}): IconShape => ({ t: 'circle', a: { cx, cy, r, ...a } });
const path = (d: string, a: Attr = {}): IconShape => ({ t: 'path', a: { d, ...a } });
const text = (s: string, a: Attr = {}): IconShape => ({
  t: 'text',
  a: { x: 8, y: 11.4, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, 'font-family': 'sans-serif', ...a },
  text: s,
});

function pie(fraction: number, start = false): IconShape[] {
  const green = XM.green;
  if (fraction >= 1) {
    return [
      circle(8, 8, 7, { fill: green }),
      path('M4.6 8.2l2.4 2.4 4.4-4.8', { fill: 'none', stroke: WHITE, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    ];
  }
  const out: IconShape[] = [circle(8, 8, 6.6, { fill: WHITE, stroke: green, 'stroke-width': 1.2 })];
  if (start) out.push(path('M6.3 5.2L11 8l-4.7 2.8z', { fill: green, stroke: green, 'stroke-width': 0.8, 'stroke-linejoin': 'round' }));
  else if (fraction > 0) {
    const ang = fraction * Math.PI * 2 - Math.PI / 2;
    const x = 8 + 4.6 * Math.cos(ang);
    const y = 8 + 4.6 * Math.sin(ang);
    out.push(path(`M8 8V3.4A4.6 4.6 0 ${fraction > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}z`, { fill: green }));
  }
  return out;
}

const TASK: Record<string, number> = {
  'task-start': 0,
  'task-oct': 1 / 8,
  'task-quarter': 0.25,
  'task-3oct': 3 / 8,
  'task-half': 0.5,
  'task-5oct': 5 / 8,
  'task-3quar': 0.75,
  'task-7oct': 7 / 8,
  'task-done': 1,
};

/** Icon for a task progress fraction 0..1 (planned-task progress). */
export function progressIcon(progress: number): Icon {
  const steps = [0, 1 / 8, 0.25, 3 / 8, 0.5, 5 / 8, 0.75, 7 / 8, 1];
  const f = steps.reduce((best, s) => (Math.abs(s - progress) < Math.abs(best - progress) ? s : best), 0);
  return { shapes: pie(f), title: `${Math.round(progress * 100)}%` };
}

function smiley(kind: string): IconShape[] {
  const base: IconShape[] = [circle(8, 8, 6.8, { fill: kind.includes('angry') ? '#ff8787' : '#ffd43b', stroke: '#b8860b', 'stroke-width': 0.8 })];
  const eyes = [circle(5.7, 6.4, 0.95, { fill: '#333' }), circle(10.3, 6.4, 0.95, { fill: '#333' })];
  const line: Attr = { fill: 'none', stroke: '#333', 'stroke-width': 1.2, 'stroke-linecap': 'round' };
  if (kind.includes('laugh') || kind.includes('grin')) return [...base, ...eyes, path('M4.4 9H11.6A3.6 3.6 0 0 1 4.4 9z', { fill: '#333' })];
  if (kind.includes('angry'))
    return [...base, path('M4.3 4.6L7 5.9M11.7 4.6L9 5.9', line), circle(5.7, 7, 0.9, { fill: '#333' }), circle(10.3, 7, 0.9, { fill: '#333' }), path('M5 11.6Q8 9.4 11 11.6', line)];
  if (kind.includes('cry') || kind.includes('sad')) return [...base, ...eyes, path('M5 11.6Q8 9.4 11 11.6', line), path('M5.7 7.7v2.4', { ...line, stroke: '#1c7ed6' })];
  if (kind.includes('surprise') || kind.includes('shock')) return [...base, ...eyes, circle(8, 10.6, 1.5, { fill: '#333' })];
  if (kind.includes('boring') || kind.includes('neutral')) return [...base, ...eyes, path('M5.2 10.4H10.8', line)];
  if (kind.includes('embarrass')) return [...base, ...eyes, path('M5 10.4Q6.5 9.2 8 10.4T11 10.4', line)];
  return [...base, ...eyes, path('M4.8 9.4Q8 12.6 11.2 9.4', line)];
}

/** A round badge with a star in it (XMind 27); the two dark tones are pale badges with a coloured star. */
function star(color: string, pale: boolean): IconShape[] {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 4.6 : 2;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(8 + r * Math.cos(a)).toFixed(2)},${(8.4 + r * Math.sin(a)).toFixed(2)}`);
  }
  const ink = pale ? color : WHITE;
  return [
    circle(8, 8, 7.2, { fill: pale ? '#e6e9f0' : color }),
    { t: 'polygon', a: { points: pts.join(' '), fill: ink, stroke: ink, 'stroke-linejoin': 'round', 'stroke-width': 0.6 } },
  ];
}

const GLYPH_COLOR: Record<string, string> = { plus: '#2f9e44', minus: '#e5484d', question: '#1c7ed6', exclam: '#e5484d', attention: XM.orange, info: XM.slate, wrong: '#e5484d', right: '#2f9e44', pause: '#868e96' };

function symbol(name: string): IconShape[] | undefined {
  const key = Object.keys(GLYPH_COLOR).find((k) => name.includes(k));
  if (!key) return undefined;
  const g: Attr = { fill: 'none', stroke: WHITE, 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const out: IconShape[] = [circle(8, 8, 7, { fill: GLYPH_COLOR[key] as string })];
  switch (key) {
    case 'plus':
      out.push(path('M8 4.5v7M4.5 8h7', g));
      break;
    case 'minus':
      out.push(path('M4.5 8h7', g));
      break;
    case 'question':
      out.push(text('?'));
      break;
    case 'exclam':
    case 'attention':
      out.push(text('!'));
      break;
    case 'info':
      out.push(text('i'));
      break;
    case 'wrong':
      out.push(path('M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6', g));
      break;
    case 'right':
      out.push(path('M4.6 8.2l2.4 2.4 4.4-4.8', g));
      break;
    case 'pause':
      out.push(path('M6 5v6M10 5v6', g));
      break;
  }
  return out;
}

const ARROW_ANGLE: Record<string, number> = { right: 0, 'down-right': 45, down: 90, 'down-left': 135, left: 180, 'up-left': 225, up: 270, 'up-right': 315 };

function arrow(name: string): IconShape[] | undefined {
  const key = Object.keys(ARROW_ANGLE)
    .sort((a, b) => b.length - a.length)
    .find((k) => name.includes(k));
  if (key === undefined) {
    if (name.includes('refresh') || name.includes('cycle'))
      return [
        circle(8, 8, 7, { fill: '#1c7ed6' }),
        path('M11.2 6.2A3.6 3.6 0 1 0 11.6 9', { fill: 'none', stroke: WHITE, 'stroke-width': 1.5, 'stroke-linecap': 'round' }),
        path('M12 3.6v3h-3', { fill: 'none', stroke: WHITE, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      ];
    return undefined;
  }
  return [
    circle(8, 8, 7, { fill: '#1c7ed6' }),
    path('M4 8h7.2M8.4 4.8L11.6 8l-3.2 3.2', { fill: 'none', stroke: WHITE, 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `rotate(${ARROW_ANGLE[key]} 8 8)` }),
  ];
}

/**
 * Markers that XMind draws as a small picture. We draw them with an emoji (own artwork is not available, and XMind's
 * pictures are not ours to copy). Keys are the marker ids without the "c_" prefix, with "_" as "-" and "simbol" fixed.
 */
const EMOJI: Record<string, string> = {
  'symbol-heart': '❤️', 'symbol-broken-heart': '💔', 'symbol-like': '👍', 'symbol-dislike': '👎', 'symbol-contact': '👤',
  'symbol-drink': '🍹', 'symbol-exercise': '🏋️', 'symbol-flight': '✈️', 'symbol-hourglass': '⏳', 'symbol-lock': '🔒',
  'symbol-unlock': '🔓', 'symbol-medals': '🏅', 'symbol-money': '💰', 'symbol-music': '🎵', 'symbol-pen': '✏️',
  'symbol-pie-chart': '🥧', 'symbol-line-graph': '📈', 'symbol-bar-chart': '📊', 'symbol-shopping-cart': '🛒',
  'symbol-telephone': '☎️', 'symbol-thermometer': '🌡️', 'symbol-trophy': '🏆', 'symbol-quote': '❝', 'symbol-apostrophe': '❞',
  'symbol-100': '💯', 'symbol-diamond': '💎', 'symbol-entertainment': '🎬', 'symbol-idea': '💡', 'symbol-lightning': '⚡',
  'symbol-pin': '📌', 'symbol-run': '🏃', 'symbol-notice': '🔔', 'symbol-rss': '📡', 'symbol-share': '🔗',
  'symbol-no-entry': '⛔', 'symbol-image': '🖼️', 'symbol-forward': '➡️', 'symbol-comment': '💬', 'symbol-attention': '❗',
  'symbol-about': 'ℹ️', 'symbol-code': '</>', 'symbol-divide': '÷', 'symbol-equality': '=', 'symbol-not-equality': '≠',
  'celebration-100': '💯', 'celebration-birthday': '🎂', 'celebration-boom': '💥', 'celebration-cheers': '🥂', 'celebration-clap': '👏',
  'celebration-five': '✋', 'celebration-king': '👑', 'celebration-kiss': '💋', 'celebration-ribbon': '🎀',
};

const GLYPH_ALIAS: Record<string, string> = { 'other-yes': 'right', 'other-no': 'wrong', 'other-question': 'question', 'other-exclam': 'exclam' };

function normalizeId(id: string): string {
  return id.replace(/^c_/, '').replace('simbol', 'symbol').replace(/_/g, '-');
}

function emojiIcon(glyph: string): IconShape[] {
  const wide = glyph.length > 2 && !/[\u{1F300}-\u{1FAFF}]/u.test(glyph);
  return [text(glyph, { y: 12.4, 'font-size': wide ? 7 : 12.5, 'font-weight': 400, fill: '#333', 'font-family': 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif' })];
}

/** Icon for an XMind marker id. Unknown ids get a labelled grey badge, never nothing. */
export function markerIcon(markerId: string): Icon {
  const id = markerId.toLowerCase();
  let shapes: IconShape[] | undefined;
  const pm = /^priority-(\d)$/.exec(id);
  if (pm) {
    const n = Number(pm[1]);
    shapes = [circle(8, 8, 7.2, { fill: PRIORITY[n - 1] ?? XM.gray }), text(String(n), { y: 11.6, 'font-size': 10.5 })];
  } else if (id in TASK) shapes = pie(TASK[id] as number, id === 'task-start');
  else if (id.startsWith('smiley')) shapes = smiley(id);
  else if (id.startsWith('flag')) {
    // a round badge with a flag in it; the two dark tones are pale badges with a coloured flag
    const c = xmColor(id);
    const pale = id.includes('dark-gray') || id.includes('dark-green');
    const flag = 'M5.4 3.6V12.6M5.4 4H11.2L9.4 6.2 11.2 8.4H5.4';
    shapes = [
      circle(8, 8, 7.2, { fill: pale ? (id.includes('dark-gray') ? '#e6e9f0' : '#e3f3ef') : c }),
      path(flag, { fill: pale ? c : WHITE, stroke: pale ? c : WHITE, 'stroke-width': 1.3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    ];
  } else if (id.startsWith('star')) shapes = star(colorOf(id, '#f5c400'), id.includes('dark-gray') || id.includes('dark-green'));
  else if (id.startsWith('people') || id.startsWith('man') || id.startsWith('woman')) {
    const c = colorOf(id);
    shapes = [circle(8, 4.8, 3, { fill: c }), path('M2.2 15a5.8 5.8 0 0 1 11.6 0z', { fill: c })];
  } else if (id.startsWith('arrow')) shapes = arrow(id);
  else if (id.startsWith('tag-')) shapes = [circle(8, 8, 6.6, { fill: xmColor(id), stroke: '#ffffff', 'stroke-opacity': 0.7, 'stroke-width': 1 })];
  else if (id in GLYPH_ALIAS || /(^|_|-)simbol-/.test(id) || /^symbol-(plus|minus|question|exclam|attention|info|wrong|right|pause)$/.test(normalizeId(id))) {
    shapes = symbol(GLYPH_ALIAS[id] ?? normalizeId(id));
  } else if (normalizeId(id) in EMOJI) shapes = emojiIcon(EMOJI[normalizeId(id)] as string);
  else if (id.includes('symbol')) shapes = symbol(id);
  else if (id.startsWith('month') || id.startsWith('week') || id.startsWith('day')) {
    const n = id.replace(/\D+/g, '') || (id.split('-')[1] ?? '').slice(0, 3).replace(/^./, (c) => c.toUpperCase());
    shapes = [
      { t: 'rect', a: { x: 1.5, y: 2.5, width: 13, height: 12, rx: 2, fill: WHITE, stroke: '#868e96', 'stroke-width': 1.2 } },
      path('M1.5 6h13', { stroke: '#e5484d', 'stroke-width': 2.4 }),
      text(n.slice(0, 3) || '·', { y: 13, 'font-size': n.length > 2 ? 5.2 : 6.5, fill: '#333' }),
    ];
  }
  if (!shapes) {
    const initial = (id.split(/[-_]/).filter(Boolean).pop() ?? '?').slice(0, 1).toUpperCase();
    shapes = [{ t: 'rect', a: { x: 1, y: 1, width: 14, height: 14, rx: 3, fill: '#868e96' } }, text(initial)];
  }
  return { shapes, title: markerId };
}

const stroke = (color: string, w = 1.3): Attr => ({ fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

export type IndicatorKind = 'note' | 'link' | 'attachment' | 'topic-link' | 'audio';

/** Indicator glyphs; `color` is a literal colour or `var(...)` (applied via style on the group). */
export function indicatorIcon(kind: IndicatorKind): Icon {
  const c = 'currentColor';
  switch (kind) {
    case 'note':
      return { title: 'Note', shapes: [{ t: 'rect', a: { x: 2.5, y: 1.8, width: 11, height: 12.4, rx: 1.8, ...stroke(c) } }, path('M5 5.6h6M5 8.2h6M5 10.8h3.4', stroke(c, 1.1))] };
    case 'link':
      return { title: 'Link', shapes: [path('M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.4-2.4a2.6 2.6 0 0 0-3.7-3.7l-.8.8', stroke(c)), path('M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.1 9.2a2.6 2.6 0 0 0 3.7 3.7l.8-.8', stroke(c))] };
    case 'topic-link':
      return { title: 'Topic link', shapes: [path('M3 8h9M8.6 4.6L12 8l-3.4 3.4', stroke(c, 1.5))] };
    case 'audio':
      return { title: 'Audio note', shapes: [{ t: 'rect', a: { x: 5.8, y: 1.8, width: 4.4, height: 7.4, rx: 2.2, ...stroke(c) } }, path('M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.2', stroke(c))] };
    case 'attachment':
      return { title: 'Attachment', shapes: [path('M11.6 7.2L7.2 11.6a2.5 2.5 0 0 1-3.6-3.6l5-5a1.7 1.7 0 0 1 2.4 2.4L6.2 10.4a.8.8 0 0 1-1.2-1.2l4-4', stroke(c))] };
  }
}

/** Builds the <g> for an icon at (x,y) with the given pixel size. Optional `color` drives `currentColor`. */
export function drawIcon(doc: Document, icon: Icon, x: number, y: number, size: number, cls: string, color?: string): SVGGElement {
  const g = el(doc, 'g', { class: cls, transform: `translate(${x} ${y}) scale(${size / 16})` });
  if (color) {
    if (color.includes('var(')) g.setAttribute('style', `color:${color};`);
    else g.setAttribute('color', color);
  }
  for (const s of icon.shapes) {
    const e = el(doc, s.t, s.a);
    if (s.t === 'text') {
      if (!e.getAttribute('fill')) e.setAttribute('fill', WHITE);
      e.textContent = s.text ?? '';
    }
    g.appendChild(e);
  }
  g.appendChild(titleEl(doc, icon.title));
  return g;
}
