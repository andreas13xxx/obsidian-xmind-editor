import type { TopicRole } from '../layout/types';
import type { Sheet, StyleProps, Theme, Topic, Workbook } from '../model/types';
import { hasSkeleton, hasTopicTheme } from '../model/types';

/** Line patterns XMind 27 draws (`line-pattern`, `border-line-pattern`); hand-drawn variants map to their base pattern. */
export type LinePattern = 'solid' | 'dashed' | 'dotted' | 'dash-dot' | 'dash-dot-dot';

/** The one parser for XMind line pattern values: solid, dash, dot, dash-dot, dash-dot-dot (+ handdrawn-*). */
export function parseLinePattern(v: string | undefined): LinePattern {
  const p = (v ?? 'solid').toLowerCase();
  if (p.includes('dash-dot-dot')) return 'dash-dot-dot';
  if (p.includes('dash-dot')) return 'dash-dot';
  if (p.includes('dash')) return 'dashed';
  if (p.includes('dot')) return 'dotted';
  return 'solid';
}

/** Colours used when neither topic nor theme says anything. Live mode uses Obsidian CSS variables. */
export interface Palette {
  bg: string;
  bg2: string;
  text: string;
  muted: string;
  accent: string;
  /** Central topic fill, branch line colour and main topic border of a map without a theme (XMind: indigo, black, black). */
  central: string;
  line: string;
  onAccent: string;
  border: string;
}

export function livePalette(dark: boolean): Palette {
  return dark
    ? {
        bg: 'var(--background-primary, #1e1e1e)',
        bg2: 'var(--background-secondary, #262626)',
        text: 'var(--text-normal, #dadada)',
        muted: 'var(--text-muted, #a0a0a0)',
        accent: 'var(--interactive-accent, #7b6cd9)',
        central: 'var(--interactive-accent, #7b6cd9)',
        line: 'var(--interactive-accent, #7b6cd9)',
        onAccent: 'var(--text-on-accent, #ffffff)',
        border: 'var(--background-modifier-border, #3a3a3a)',
      }
    : {
        bg: 'var(--background-primary, #ffffff)',
        bg2: 'var(--background-secondary, #f5f6f8)',
        text: 'var(--text-normal, #222222)',
        muted: 'var(--text-muted, #6b7280)',
        accent: 'var(--interactive-accent, #705dcf)',
        central: '#3949ab',
        line: '#1f1f1f',
        onAccent: 'var(--text-on-accent, #ffffff)',
        border: 'var(--background-modifier-border, #d0d3da)',
      };
}

/** Concrete colours for standalone exports (no CSS variables available there). */
export function staticPalette(dark: boolean): Palette {
  return dark
    ? { bg: '#1e1e1e', bg2: '#262626', text: '#dadada', muted: '#a0a0a0', accent: '#7b6cd9', central: '#7b6cd9', line: '#7b6cd9', onAccent: '#ffffff', border: '#3a3a3a' }
    : { bg: '#ffffff', bg2: '#f5f6f8', text: '#222222', muted: '#6b7280', accent: '#705dcf', central: '#3949ab', line: '#1f1f1f', onAccent: '#ffffff', border: '#d0d3da' };
}

export type ShapeKind =
  | 'waterdrop'
  | 'shield'
  | 'star'
  | 'heart'
  | 'flag'
  | 'label'
  | 'bookmark'
  | 'card'
  | 'shadowCard'
  | 'cutDiamond'
  | 'trapezoid'
  | 'ellipticRect'
  | 'singleBreakAngle'
  | 'roundBracket'
  | 'curlyBracket'
  | 'squareQuote'
  | 'fatLeftArrow'
  | 'fatRightArrow'
  | 'database'
  | 'delay'
  | 'document'
  | 'multiDocument'
  | 'manualInput'
  | 'manualOperation'
  | 'offPageReference'
  | 'predefinedProcess'
  | 'roundedRect'
  | 'rect'
  | 'ellipse'
  | 'circle'
  | 'diamond'
  | 'underline'
  | 'doubleUnderline'
  | 'parallelogram'
  | 'hexagon'
  | 'roundedHexagon'
  | 'cloud'
  | 'stadium'
  /** Two stacked cards: a rectangle with a second outline behind it, offset down-right (XMind `stack`). */
  | 'stack'
  /** Brackets at both sides: < text > (XMind singleBookQuote / doubleBookQuote). */
  | 'singleBookQuote'
  | 'doubleBookQuote'
  /** Square brackets at both sides: [ text ] (XMind squareBracket, seen in Organisation.xmind). */
  | 'squareBracket'
  /** Quotation marks at both sides (XMind singleQuote / doubleQuote). */
  | 'singleQuote'
  | 'doubleQuote'
  | 'none';

export interface ResolvedStyle {
  /** Fill colour, null = no fill. */
  fill: string | null;
  textColor: string;
  /** Full CSS font-family list (theme family, then the Obsidian interface font). */
  fontFamily: string;
  /** Font size in px. */
  fontSize: number;
  fontWeight: string;
  fontStyle: string;
  /** "none" | "underline" | "line-through" | combinations. */
  textDecoration: string;
  textTransform: string;
  textAlign: 'left' | 'center' | 'right';
  borderColor: string | null;
  borderWidth: number;
  shape: ShapeKind;
  lineColor: string;
  lineWidth: number;
  linePattern: LinePattern;
  borderPattern: LinePattern;
  /** The topic's own line pattern is "none": its branch line is drawn with the parent's width and pattern. */
  patternNone: boolean;
  /** Lines and borders are drawn as if by hand (`handdrawn-solid`). */
  handDrawn: boolean;
  /** Explicit "line-class" (suffix, e.g. "roundedElbow"), undefined when the style does not set one. */
  lineClass: string | undefined;
  arrowBegin: string;
  arrowEnd: string;
  /** The topic (or its theme role) names an arrow end itself; otherwise the line takes the parent's. */
  arrowEndSet: boolean;
  tapered: boolean;
  /** Underline shapes that still show their fill block: a hand-drawn fill pattern ("crossing", "hachure"), or a fill set on the topic itself (XMind 27; a theme's fill on an underline topic shows no block). */
  filledUnderline: boolean;
  /** Colour of the bracket and quote shapes: an explicit border colour, else the theme fill (even when the pattern is none), else the branch line colour. */
  shapeColor: string;
  opacity: number;
}

export interface SheetIndex {
  topics: Map<string, Topic>;
  parent: Map<string, Topic | undefined>;
  /** Index of the main branch (child of the root) a topic belongs to; -1 for root/floating. */
  branch: Map<string, number>;
  /** Distance from the root topic (root 0, main topics 1). */
  depth: Map<string, number>;
  /** Level used to pick the theme's `levelN` style: like `depth`, but a floating topic counts as level 2 (XMind). */
  styleDepth: Map<string, number>;
  /** Numbering text such as "1.2." for numbered topics. */
  numbering: Map<string, string>;
  /** Plain `Theme.roles.map` properties. */
  map: StyleProps;
  /** Position of each floating topic of the root, when the sheet colours floating topics from the colour theme (`floatingTopicAutoColor`). */
  floatingAuto: Map<string, number>;
}

export interface StyleEnv {
  palette: Palette;
  /** Concrete font-family used when the theme gives none. */
  baseFont: string;
  theme?: Theme;
  index: SheetIndex;
}

const ROLE_KEY: Record<TopicRole, string> = {
  central: 'centralTopic',
  main: 'mainTopic',
  sub: 'subTopic',
  floating: 'floatingTopic',
  callout: 'calloutTopic',
  summary: 'summaryTopic',
};

export function isSet(v: string | undefined): v is string {
  return v !== undefined && v !== '' && v !== 'inherited';
}

/** First defined value for `key` over the layers (highest priority first). */
export function pick(layers: ReadonlyArray<StyleProps | undefined>, key: string): string | undefined {
  for (const l of layers) {
    const v = l?.[key];
    if (isSet(v)) return v;
  }
  return undefined;
}

/** "14pt" -> 18.67 px, "12px" -> 12, "12" -> 12. */
export function toPx(v: string | undefined, fallback: number): number {
  if (!v) return fallback;
  const m = /^\s*(-?[\d.]+)\s*(pt|px)?\s*$/.exec(v);
  if (!m) return fallback;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return fallback;
  // XMind draws "18pt" as 18 CSS px (measured on the thumbnail of Mediation.xmind), not as 24px.
  return n;
}

/** Line widths: XMind stores "2pt" or "2". Treated as px either way. */
export function toWidth(v: string | undefined, fallback: number): number {
  if (!v) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

export function parseColor(c: string): { r: number; g: number; b: number; a: number } | undefined {
  const m = /^#([0-9a-f]{3,8})$/i.exec(c.trim());
  if (m) {
    let h = m[1] as string;
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const r = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(c.trim());
  if (r) return { r: Number(r[1]), g: Number(r[2]), b: Number(r[3]), a: r[4] === undefined ? 1 : Number(r[4]) };
  return undefined;
}

/** #rrggbbaa is not understood everywhere (canvas image decoding), so turn it into rgba(). */
export function normColor(c: string): string {
  if (!/^#([0-9a-f]{4}|[0-9a-f]{8})$/i.test(c.trim())) return c.trim();
  const p = parseColor(c);
  if (!p) return c;
  return p.a >= 1 ? `rgb(${p.r},${p.g},${p.b})` : `rgba(${p.r},${p.g},${p.b},${+p.a.toFixed(3)})`;
}

/** `color` mixed into `bg` (default white) at `amount`, as #rrggbb. Falls back to `color` when it cannot be parsed. */
export function tint(color: string, amount: number, bg: string | undefined): string {
  const c = parseColor(color);
  const b = (bg && parseColor(normColor(bg))) || { r: 255, g: 255, b: 255 };
  if (!c) return color;
  const mix = (x: number, y: number): string => Math.round(y + (x - y) * amount).toString(16).padStart(2, '0');
  return `#${mix(c.r, b.r)}${mix(c.g, b.g)}${mix(c.b, b.b)}`;
}

/** True for a background that needs light text. Unknown colours count as light. */
export function isDarkColor(c: string): boolean {
  const p = parseColor(c);
  return !!p && (0.299 * p.r + 0.587 * p.g + 0.114 * p.b) / 255 < 0.5;
}

/** Readable text colour for a data-defined background; undefined when the background is not a literal colour. */
export function contrastOn(bg: string): string | undefined {
  const p = parseColor(bg);
  if (!p) return undefined;
  // relative luminance (WCAG). XMind 27 writes white on #E46D57 (.28), #F9423A (.24), #EB4758 (.23) and dark text on
  // #FF6B6B (.33), #00BC7B (.37), #FFC947 (.62): the line lies at .3 (Pruefungen-Test.xmind colour themes)
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin(p.r) + 0.7152 * lin(p.g) + 0.0722 * lin(p.b);
  return L > 0.3 ? '#1f1f1f' : '#ffffff';
}

/**
 * Text colour of a topic without fill and without its own colour in a single-colour theme: the last (darkest) entry of the
 * theme's colour list (Organisation.xmind: dark teal text on pale teal), when it stands out from the map background.
 */
function themeInk(map: StyleProps, role?: TopicRole): string | undefined {
  // a theme with branch colours keeps the host's text colour, except for floating topics (labels in the dark colour of the list: Supply Chain Optimization.xmind)
  if (branchColors(map) && role !== 'floating') return undefined;
  const list = (map['color-list'] ?? '').split(/\s+/).filter(Boolean);
  const last = list[list.length - 1];
  return last && standsOut(normColor(last), map['svg:fill']) ? normColor(last) : undefined;
}

/** True when colour `c` differs clearly in brightness from the background (a literal colour; false when either is unknown). */
function standsOut(c: string, bg: string | undefined): boolean {
  const a = parseColor(c);
  const b = bg ? parseColor(normColor(bg)) : undefined;
  if (!a || !b || a.a === 0) return false;
  const lum = (p: { r: number; g: number; b: number }): number => (0.299 * p.r + 0.587 * p.g + 0.114 * p.b) / 255;
  return Math.abs(lum(a) - lum(b)) >= 0.3;
}

/**
 * The other topic shapes of XMind 27 (ids lower-cased), checked against an XMind 27 screenshot of every shape
 * (Pruefungen-Test.xmind). XMind 27 draws several old ids as a plain rectangle: cloud, newcloud, leaf, callout,
 * noBorder, doubleroundedangle, singlebreakanglewithline, matrixMain and the hand-drawn ones.
 */
const SHAPE_ALIASES: Record<string, ShapeKind> = {
  waterdrop: 'waterdrop', shield: 'shield', star: 'star', heart: 'heart', flag: 'flag', label: 'label', bookmark: 'bookmark',
  card: 'card', shadowcard: 'shadowCard', cutdiamond: 'cutDiamond', trapezoid: 'trapezoid', ellipticrectangle: 'ellipticRect',
  singlebreakangle: 'singleBreakAngle', roundbracket: 'roundBracket', curlybracket: 'curlyBracket', squarequote: 'squareQuote',
  fatleftarrow: 'fatLeftArrow', fatrightarrow: 'fatRightArrow', database: 'database', delay: 'delay', document: 'document',
  multidocument: 'multiDocument', manualinput: 'manualInput', manualoperation: 'manualOperation', offpagereference: 'offPageReference',
  predefinedprocess: 'predefinedProcess', data: 'parallelogram', decision: 'diamond', onpagereference: 'circle', simplecloud: 'cloud',
  newcloud: 'rect', leaf: 'rect', callout: 'rect', noborder: 'rect', doubleroundedangle: 'rect', singlebreakanglewithline: 'rect',
  matrixmain: 'rect', handdrawnrect: 'rect', handdrawnroundedrect: 'rect', handdrawnellipse: 'rect', handdrawnunderline: 'rect',
};

export function shapeKind(id: string | undefined): ShapeKind | undefined {
  if (!id) return undefined;
  const k = (id.split('.').pop() ?? '').toLowerCase();
  switch (k) {
    case 'roundedrect':
    case 'roundrect':
      return 'roundedRect';
    case 'rect':
    case 'rectangle':
      return 'rect';
    case 'ellipse':
      return 'ellipse';
    case 'ellipserect':
      return 'stadium'; // XMind draws it as a pill: a rectangle with fully rounded ends (Weekly Schedule.xmind)
    case 'circle':
      return 'circle';
    case 'diamond':
      return 'diamond';
    case 'underline':
      return 'underline';
    case 'doubleunderline':
      return 'doubleUnderline';
    case 'parallelogram':
      return 'parallelogram';
    case 'hexagon':
      return 'hexagon';
    case 'roundedhexagon':
      return 'roundedHexagon';
    case 'cloud':
      return 'rect'; // XMind 27 draws the old cloud id as a rectangle; `simpleCloud` is its cloud
    case 'stadium':
    case 'capsule':
      return 'stadium';
    case 'stack':
      return 'stack';
    case 'singlebookquote':
      return 'singleBookQuote';
    case 'doublebookquote':
      return 'doubleBookQuote';
    case 'squarebracket':
      return 'squareBracket';
    case 'singlequote':
      return 'singleQuote';
    case 'doublequote':
      return 'doubleQuote';
    case 'none':
      return 'none';
    default:
      return SHAPE_ALIASES[k];
  }
}

export function buildSheetIndex(sheet: Sheet): SheetIndex {
  const idx: SheetIndex = {
    topics: new Map(),
    parent: new Map(),
    branch: new Map(),
    depth: new Map(),
    styleDepth: new Map(),
    numbering: new Map(),
    map: { ...(sheet.theme?.roles.map?.properties ?? {}), ...(sheet.style?.properties ?? {}) },
    floatingAuto: new Map(),
  };
  if (sheet.extra['floatingTopicAutoColor'] === 'follow-color-theme') sheet.rootTopic.children.detached.forEach((f, i) => idx.floatingAuto.set(f.id, i));
  // `label` is the number WITHOUT suffix ("1.2"); the suffix is appended once, at the end.
  const walk = (t: Topic, parent: Topic | undefined, branch: number, active: { n: NonNullable<Topic['numbering']>; label: string } | null, label?: string): void => {
    idx.topics.set(t.id, t);
    idx.parent.set(t.id, parent);
    idx.branch.set(t.id, branch);
    idx.depth.set(t.id, parent ? (idx.depth.get(parent.id) ?? 0) + 1 : 0);
    // a branch with a structure of its own below a main topic starts one level deeper (GRAP.xmind: "Ziele" is level 3, its note level 4)
    const ownStructure = t.structureClass && parent && idx.parent.get(parent.id) ? 1 : 0;
    idx.styleDepth.set(t.id, !parent ? 0 : parent.children.detached.includes(t) ? 2 : (idx.styleDepth.get(parent.id) ?? 0) + 1 + ownStructure);
    if (label !== undefined) idx.numbering.set(t.id, `${label}${numberingSuffix(active?.n ?? t.numbering)}`);
    let childActive = active;
    if (t.numbering && t.numbering.tiered === undefined) {
      childActive = numberKind(t.numbering.format) ? { n: t.numbering, label: label ?? '' } : null;
    }
    t.children.attached.forEach((c, i) => {
      const b = parent === undefined ? i : branch;
      let text: string | undefined;
      let next: typeof childActive;
      if (c.numbering?.tiered !== undefined) {
        // XMind 27: numbering is set on the topic itself (extension org.xmind.ui.numbering);
        // a pattern numbers this topic, `tiered` prefixes the parent's number ("1.2").
        const own = numberKind(c.numbering.format) ? numberText(c.numbering, '', i + 1) : undefined;
        text = own !== undefined && c.numbering.tiered && label ? `${label}.${own}` : own;
        next = null;
      } else {
        text = childActive ? numberText(childActive.n, childActive.label, i + 1) : undefined;
        next = childActive ? { n: childActive.n, label: text ?? '' } : null;
      }
      walk(c, t, b, next, text);
    });
    const others = [...t.children.detached, ...t.children.callout, ...t.children.summary, ...Object.values(t.children.other).flat()];
    for (const c of others) walk(c, t, parent === undefined ? -1 : branch, null);
  };
  walk(sheet.rootTopic, undefined, -1, null);
  return idx;
}

/**
 * The numbering styles XMind 27 knows (`pattern` of org.xmind.ui.numbering, taken from its app) and the XMind 8 ids that
 * it converts on opening. Any other value is not numbered by XMind either.
 */
const NUMBER_KINDS: Readonly<Record<string, 'arabic' | 'roman' | 'upperAlpha' | 'lowerAlpha'>> = {
  'numeral-arabic': 'arabic',
  'numeral-roman': 'roman',
  'alphabet-uppercase': 'upperAlpha',
  'alphabet-lowercase': 'lowerAlpha',
  'org.xmind.numbering.arabic': 'arabic',
  'org.xmind.numbering.roman': 'roman',
  'org.xmind.numbering.uppercase': 'upperAlpha',
  'org.xmind.numbering.lowercase': 'lowerAlpha',
};

function numberKind(format: string | undefined): (typeof NUMBER_KINDS)[string] | undefined {
  return format ? NUMBER_KINDS[format] : undefined;
}

function numberText(n: NonNullable<Topic['numbering']>, parentLabel: string, i: number): string {
  const kind = numberKind(n.format);
  const s = kind === 'lowerAlpha' ? alpha(i, false) : kind === 'upperAlpha' ? alpha(i, true) : kind === 'roman' ? roman(i) : String(i);
  const own = `${n.prefix ?? ''}${s}`;
  return parentLabel ? `${parentLabel}.${own}` : own;
}

/**
 * XMind shows "1." for pattern numeral-arabic: the suffix defaults to "." and, for tiered numbers,
 * is appended once at the end ("1.2."). assumption: tiered numbers end in the suffix as well
 * (not verified against XMind, the sample files only contain one-level numbers).
 */
function numberingSuffix(n: Topic['numbering']): string {
  return n?.suffix ?? '.';
}

function alpha(i: number, upper: boolean): string {
  let s = '';
  let n = i;
  while (n > 0) {
    n -= 1;
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return upper ? s.toUpperCase() : s;
}

function roman(i: number): string {
  const t: Array<[number, string]> = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  let n = i;
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Colour list for per-branch line colours; undefined when the theme disables it. */
export function branchColors(map: StyleProps): string[] | undefined {
  const v = map['multi-line-colors'];
  if (!isSet(v) || v === 'none') return undefined;
  const list = v.split(/\s+/).filter(Boolean);
  return list.length ? list : undefined;
}


/** XMind 2020+ marks a topic with `class: "importantTopic" | "minorTopic" | "expiredTopic"`; the theme says how those look. */
function classOverride(env: StyleEnv, topic: Topic): StyleProps | undefined {
  const cls = topic.extra['class'];
  if (cls !== 'importantTopic' && cls !== 'minorTopic' && cls !== 'expiredTopic') return undefined;
  return env.theme?.roles[cls]?.properties;
}

function expired(topic: Topic): boolean {
  const due = topic.task?.due;
  if (!due || (topic.task?.progress ?? 0) >= 1) return false;
  const t = Date.parse(due);
  return Number.isFinite(t) && t < Date.now();
}

/** A callout writes in the size of the topic it belongs to unless the theme says otherwise (BCG-Matrix: 8pt bubbles on 8pt dots). */
function parentFontSize(env: StyleEnv, topic: Topic): string | undefined {
  const p = env.index.parent.get(topic.id);
  const v = p?.style?.properties['fo:font-size'];
  return isSet(v) ? v : undefined;
}

/** True when the topic lies below a floating (detached) topic. */
function floatingAncestor(env: StyleEnv, topic: Topic): boolean {
  let t: Topic = topic;
  for (let guard = 0; guard < 50; guard++) {
    const p = env.index.parent.get(t.id);
    if (!p) return false;
    if (p.children.detached.includes(t)) return true;
    t = p;
  }
  return false;
}

function rootOf(env: StyleEnv, topic: Topic): Topic | undefined {
  let t: Topic | undefined = topic;
  for (let guard = 0; t && guard < 50; guard++) {
    const p = env.index.parent.get(t.id);
    if (!p) return t;
    t = p;
  }
  return t;
}

/** Value of `key` on the nearest ancestor that sets it to something other than "inherited". */
function inheritedProp(env: StyleEnv, topic: Topic, key: string): string | undefined {
  let p = env.index.parent.get(topic.id);
  for (let guard = 0; p && guard < 20; guard++) {
    const d = env.index.depth.get(p.id) ?? 0;
    const role: TopicRole = d === 0 ? 'central' : d === 1 ? 'main' : 'sub';
    const v = pick([p.style?.properties, env.theme?.roles[ROLE_KEY[role]]?.properties], key);
    if (v !== undefined && v !== 'inherited') return v;
    p = env.index.parent.get(p.id);
  }
  return undefined;
}

/**
 * Line properties a topic sets itself that describe the lines BELOW it, not the one leading to it (XMind 27, "Zweiglinien
 * Breite und Muster"): a topic with `line-width: 5pt` gets a 5pt border and 5pt lines to its sub-topics and theirs, while the
 * line from its parent stays as it was. Colour is different: `line-color` colours the line to the topic as well.
 */
const SUBTREE_LINE_KEYS = ['line-width', 'line-pattern', 'line-tapered', 'arrow-begin-class', 'arrow-end-class'] as const;

/** The value of `key` on the nearest ancestor below the central topic that sets it in its own style. */
function inheritedOwn(env: StyleEnv, topic: Topic, key: string): string | undefined {
  let p = env.index.parent.get(topic.id);
  for (let guard = 0; p && guard < 20; guard++) {
    if ((env.index.depth.get(p.id) ?? 0) < 1) return undefined;
    const v = p.style?.properties[key];
    if (v !== undefined && v !== 'inherited') return v;
    p = env.index.parent.get(p.id);
  }
  return undefined;
}

/** The topic as the line leading to it sees it: without the line properties that belong to the lines below it. */
export function withoutSubtreeLine(topic: Topic): Topic {
  const props = topic.style?.properties;
  if (!props || !SUBTREE_LINE_KEYS.some((k) => k in props && props[k] !== 'inherited')) return topic;
  const rest: StyleProps = { ...props };
  // an "inherited" marker stays: the line to the topic still follows its parent then
  for (const k of SUBTREE_LINE_KEYS) if (rest[k] !== 'inherited') delete rest[k];
  return { ...topic, style: { ...topic.style, properties: rest } } as Topic;
}

export function resolveStyle(env: StyleEnv, topic: Topic, role: TopicRole): ResolvedStyle {
  const p = env.palette;
  // topics three or more levels down use the theme's levelN style when it has one (VS.xmind: level3 / level4)
  // in a tree table the first sub column already counts as level 3 (Koordination.xmind: 18pt middle column, 14pt cells)
  const tableShift = role === 'sub' && rootOf(env, topic)?.structureClass?.includes('treetable') ? 1 : 0;
  const lvl = role === 'sub' ? (env.index.styleDepth.get(topic.id) ?? 0) + tableShift : 0;
  const themeRole = (lvl >= 3 ? env.theme?.roles[`level${lvl}`]?.properties : undefined) ?? env.theme?.roles[ROLE_KEY[role]]?.properties;
  const layers: Array<StyleProps | undefined> = [topic.style?.properties];
  if (expired(topic)) layers.push(env.theme?.roles.expiredTopic?.properties);
  // importantTopic / minorTopic apply through the topic's `class` only; markers such as priority-1 do not trigger them (XMind)
  layers.push(classOverride(env, topic), themeRole);
  // "inherited" means: take the value of the parent topic (Einkaufsliste: main and sub topics inherit the central topic's 5pt line)
  const get = (k: string): string | undefined => {
    // an ancestor's own value reaches a topic only when neither the topic, its class nor its theme role says anything
    if ((SUBTREE_LINE_KEYS as readonly string[]).includes(k) && pick(layers, k) === undefined) {
      const up = inheritedOwn(env, topic, k);
      if (up !== undefined) return up;
    }
    const v = pick(layers, k);
    return v === undefined && layers.some((l) => l?.[k] === 'inherited') ? inheritedProp(env, topic, k) : v;
  };

  // ---- fill
  // a multi-colour theme whose main and sub topics say "inherited" colours them by branch, not like the central topic
  const fillInherits = (role === 'main' || role === 'sub') && branchColors(env.index.map) !== undefined && !isSet(pick(layers, 'svg:fill')) && layers.some((l) => l?.['svg:fill'] === 'inherited');
  // XMind 8 themes write "$none$" for no fill (ProjectTemplatex.xmind)
  const fillGot = fillInherits ? undefined : get('svg:fill');
  const fillRaw = fillGot === '$none$' ? 'none' : fillGot;
  const noFill = get('fill-pattern') === 'none' || fillRaw === 'none';
  let fill: string | null;
  let dataFill = false;
  // floating topics of a sheet that follows the colour theme take the branch colours in turn (seen in Schulstundenplan.xmind),
  // unless the topic or the theme's floating style brings a fill of its own
  const ownFill = topic.style?.properties['svg:fill'];
  const autoFloat = role === 'floating' && env.index.floatingAuto.has(topic.id) && !ownFill && !noFill && branchColors(env.index.map) !== undefined;
  const inTable = rootOf(env, topic)?.structureClass?.includes('treetable') === true;
  const tinted = !autoFloat && !inTable && !(fillInherits && toWidth(get('border-line-width'), 0) > 0) && role === 'sub' && noFill && !fillRaw && (env.index.depth.get(topic.id) ?? 0) === 2 && branchColors(env.index.map) !== undefined && (env.index.branch.get(topic.id) ?? -1) >= 0 && !topic.style?.properties['fill-pattern'];
  // a colour theme without a skeleton tints every level below the main topics (XMind 27 screenshots)
  const plainSkeleton = !hasSkeleton(env.theme);
  const subDepth = env.index.depth.get(topic.id) ?? 0;
  const tintedInherited = !autoFloat && !inTable && role === 'sub' && fillInherits && !noFill && (subDepth === 2 || (plainSkeleton && subDepth > 2)) && (env.index.branch.get(topic.id) ?? -1) >= 0;
  if (tinted || tintedInherited) {
    // "multi line colours": the topics right below a main topic carry a light tint of the branch colour (seen in XMind)
    const colors = branchColors(env.index.map) as string[];
    fill = tint(normColor(colors[(env.index.branch.get(topic.id) as number) % colors.length] as string), 0.18, env.index.map['svg:fill']);
    dataFill = true;
  } else if (autoFloat) {
    const colors = branchColors(env.index.map) as string[];
    fill = normColor(colors[(env.index.floatingAuto.get(topic.id) as number) % colors.length] as string);
    dataFill = true;
  } else if (noFill) fill = null;
  else if (fillRaw) {
    fill = normColor(fillRaw);
    dataFill = true;
  } else if (role === 'main' && branchColors(env.index.map) && (env.index.branch.get(topic.id) ?? -1) >= 0) {
    // theme colour mode "multi line colours": a main topic with an inherited fill takes the colour of its branch
    const colors = branchColors(env.index.map) as string[];
    fill = normColor(colors[(env.index.branch.get(topic.id) as number) % colors.length] as string);
    dataFill = true;
  } else if (role === 'central') fill = p.central;
  else if ((role === 'summary' || role === 'floating' || role === 'callout') && !themeRole) {
    // XMind without a theme: summary, floating and callout topics are teal boxes with white text and a darker teal border
    fill = XMIND_TEAL;
    dataFill = true;
  }
  else if (role === 'sub' && get('fill-pattern') === 'solid' && isSet(get('border-line-color')) && toWidth(get('border-line-width'), 0) > 3) {
    // a solid sub topic with a thick border and no fill of its own is filled in the border colour (Steps of Problem solving.xmind: white boxes)
    fill = normColor(get('border-line-color') as string);
    dataFill = true;
  } else if (role === 'sub') fill = null;
  else fill = p.bg2;

  // a fully transparent fill (#00000000) is no fill: the text colour follows the map background then
  if (fill && (parseColor(fill)?.a ?? 1) === 0) {
    fill = null;
    dataFill = false;
  }

  // ---- text
  const fontSizeDefault = role === 'central' ? 30 : role === 'main' ? 18 : 14;
  const colorRaw = get('fo:color');
  let textColor: string;
  if (colorRaw) textColor = normColor(colorRaw);
  // main topics coloured by branch write in the map background colour when that stands out (Raumschiff: navy on lime, orange, pink)
  else if (fillInherits && role === 'main' && fill && !plainSkeleton && layers.some((l) => l?.['fo:color'] === 'inherited') && standsOut(env.index.map['svg:fill'] ?? '', fill)) textColor = normColor(env.index.map['svg:fill'] as string);
  // a theme with fill-pattern "none" and a fill colour writes its text in that colour (Einkaufsliste: cream text on blue-grey)
  // (only when that colour stands out from the map background: Notizen has a pale grey fill on a pale background and dark text)
  else if (get('fill-pattern') === 'none' && isSet(fillRaw) && fillRaw !== 'none' && standsOut(normColor(fillRaw), env.index.map['svg:fill'])) textColor = normColor(fillRaw);
  else if (fill && dataFill) textColor = contrastOn(fill) ?? p.text;
  else if (fill === p.central) textColor = p.onAccent;
  else textColor = (fill === null ? themeInk(env.index.map, role) ?? contrastOn(env.index.map['svg:fill'] ?? '') : undefined) ?? p.text;
  const family = get('fo:font-family');
  const alignRaw = get('fo:text-align');
  const textAlign = alignRaw === 'center' || alignRaw === 'right' || alignRaw === 'left' ? alignRaw : role === 'central' ? 'center' : 'left';

  // ---- line
  const colors = branchColors(env.index.map);
  const branch = env.index.branch.get(topic.id) ?? -1;
  let lineColorRaw = pick(layers, 'line-color'); // "inherited" falls through to the branch colours or the central topic's line below
  if (!lineColorRaw) {
    if (colors && branch >= 0) lineColorRaw = colors[branch % colors.length];
    else {
      // the branches under a floating topic take the floating topic's own line colour (Weekly Schedule.xmind)
      const floatLine = floatingAncestor(env, topic) ? env.theme?.roles[ROLE_KEY.floating]?.properties['line-color'] : undefined;
      lineColorRaw = floatLine && floatLine !== 'inherited' ? floatLine : themeRole === undefined ? undefined : env.theme?.roles[ROLE_KEY.central]?.properties['line-color'];
    }
  }
  const lineColor = lineColorRaw && lineColorRaw !== 'inherited' ? normColor(lineColorRaw) : p.line;
  const patternRaw = (get('line-pattern') ?? 'solid').toLowerCase();
  const handDrawn = /hand/i.test(get('border-line-pattern') ?? '') || /hand/i.test(patternRaw) || /hand/i.test(get('fill-pattern') ?? '');
  const linePattern = parseLinePattern(patternRaw);

  // ---- shape and border
  // grids: the sub-topics of a cell are plain text on an underline (XMind 27 screenshots); in the brainstorming grid only below the shadow cards
  const headClass = role === 'sub' ? rootOf(env, topic)?.structureClass : undefined;
  const depthOf = env.index.depth.get(topic.id) ?? 0;
  const inBrainstorm = (headClass === 'org.xmind.ui.grid.brainstorming.root' && depthOf >= 3) || (headClass === 'org.xmind.ui.grid' && depthOf >= 2) || (!!headClass && /\.timeline\.(sided\.)?horizontal(\.rtl)?$/.test(headClass) && depthOf >= 2);
  // XMind 27 without a theme draws sub-topics as text on an underline (every screenshot of the test files)
  const themelessSub = role === 'sub' && plainSkeleton;
  const shape = shapeKind(get('shape-class')) ?? (inBrainstorm || themelessSub ? 'underline' : 'roundedRect');
  const underlined = shape === 'underline' || shape === 'doubleUnderline';
  const bwRaw = get('border-line-width');
  const bcRaw = get('border-line-color');
  const lineWidth = toWidth(get('line-width'), role === 'central' ? 3 : 2);
  let borderWidth = toWidth(bwRaw, NaN);
  if (underlined) {
    // XMind draws underline shapes in the branch line colour and width. A border width of 0 set on purpose hides the
    // underline (themes.xmind: the lines end at the topic's edge, nothing runs under the text); one that is not set does not.
    if (!Number.isFinite(borderWidth)) borderWidth = lineWidth;
  } else if (!Number.isFinite(borderWidth) && role === 'sub' && topic.style?.properties['shape-class'] && shape !== 'roundedRect') {
    // a sub topic the author gave its own closed shape is outlined in the branch colour and width (Weekly Schedule.xmind circles)
    borderWidth = lineWidth;
  } else if (!Number.isFinite(borderWidth) && role !== 'central' && lineWidth > 0 && isSet(topic.style?.properties['line-width'])) {
    // the topic's own line width is also the width of its border (XMind 27, "Zweiglinien Breite und Muster": a 5pt topic has a 5pt frame)
    borderWidth = lineWidth;
  } else if (!Number.isFinite(borderWidth)) {
    // XMind's default skeleton under a colour theme: main topics coloured by branch have no border
    const branchFilled = role === 'main' && fillInherits && plainSkeleton && hasTopicTheme(env.theme);
    // without a theme XMind 27 outlines the central topic too, in the dark line colour (screenshots of the suite files)
    const plainCentral = role === 'central' && !hasTopicTheme(env.theme);
    borderWidth = !branchFilled && (role === 'main' || role === 'floating' || role === 'callout' || role === 'summary' || plainCentral) ? 1.5 : 0;
  }
  // a main topic of a multi-colour theme takes its branch colour for the border (Fisch.xmind timeline, XMind screenshot)
  const bcInherits = layers.some((l) => l?.['border-line-color'] === 'inherited');
  const branchBorder = (role === 'main' || (role === 'sub' && bcInherits)) && colors !== undefined && branch >= 0;
  const ownShapeBorder = role === 'sub' && !bwRaw && !underlined && borderWidth > 0;
  // an underline of XMind's default skeleton takes the branch colour, whatever the central topic's border says
  const borderColor = borderWidth > 0 ? (underlined && plainSkeleton && hasTopicTheme(env.theme) ? lineColor : bcRaw ? normColor(bcRaw) : (role === 'summary' || role === 'floating' || role === 'callout') && !themeRole ? '#0a4f48' : underlined || branchBorder || ownShapeBorder ? lineColor : role === 'main' || role === 'central' ? p.line : p.border) : null;

  const lc = get('line-class');

  return {
    fill,
    textColor,
    fontFamily: family ? `${family}, ${env.baseFont}` : env.baseFont,
    fontSize: toPx(get('fo:font-size') ?? (role === 'callout' ? parentFontSize(env, topic) : undefined), fontSizeDefault),
    // XMind's default skeleton writes the central topic bold (screenshots with and without a colour theme)
    fontWeight: normWeight(get('fo:font-weight') ?? (role === 'central' && plainSkeleton ? 'bold' : undefined)),
    fontStyle: get('fo:font-style') === 'italic' ? 'italic' : 'normal',
    textDecoration: normDecoration(get('fo:text-decoration')),
    textTransform: get('fo:text-transform') ?? 'manual',
    textAlign,
    borderColor,
    borderWidth,
    shape,
    lineColor,
    lineWidth,
    linePattern,
    borderPattern: parseLinePattern(get('border-line-pattern') ?? (isSet(topic.style?.properties['line-pattern']) ? patternRaw : undefined)),
    patternNone: patternRaw === 'none',
    handDrawn,
    // a map without any theme is drawn like XMind's default look: curves from the central topic, rounded elbows below it
    lineClass: lc ? (lc.split('.').pop() ?? lc) : plainSkeleton && (role === 'central' || role === 'main' || role === 'sub') ? (role === 'central' ? 'curve' : 'roundedElbow') : undefined,
    arrowBegin: get('arrow-begin-class') ?? 'none',
    arrowEnd: get('arrow-end-class') ?? inheritedProp(env, topic, 'arrow-end-class') ?? 'none',
    arrowEndSet: get('arrow-end-class') !== undefined,
    tapered: (env.index.map['line-tapered'] ?? 'none') === 'tapered' || get('line-tapered') === 'tapered',
    // an explicit border colour wins (XMind 27, Pruefungen-Test.xmind: blue brackets on a pale fill); else the theme fill, else the line
    shapeColor: isSet(bcRaw) ? normColor(bcRaw) : fillRaw && fillRaw !== 'none' && (parseColor(fillRaw)?.a ?? 1) > 0 ? normColor(fillRaw) : lineColor,
    filledUnderline: underlined && fill !== null && (['crossing', 'hachure'].includes(get('fill-pattern') ?? '') || ((tinted || tintedInherited) && plainSkeleton) || (isSet(ownFill) && ownFill !== 'none' && topic.style?.properties['fill-pattern'] !== 'none')),
    opacity: Number(get('svg:opacity') ?? 1) || 1,
  };
}

function normWeight(v: string | undefined): string {
  if (!v) return 'normal';
  if (v === 'bold' || v === 'normal') return v;
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : 'normal';
}

function normDecoration(v: string | undefined): string {
  if (!v || v === 'none') return 'none';
  return v;
}

export function applyTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') return text.replace(/(^|\s)(\S)/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return text;
}

/**
 * Public entry: style of a topic as the renderer would draw it, using Obsidian CSS variables
 * for everything the file does not define. Order: topic style > theme role > fallback palette.
 */
export function resolveTopicStyle(_wb: Workbook, sheet: Sheet, topic: Topic, role: TopicRole, dark: boolean): ResolvedStyle {
  const env: StyleEnv = { palette: livePalette(dark), baseFont: 'sans-serif', theme: sheet.theme, index: buildSheetIndex(sheet) };
  return resolveStyle(env, topic, role);
}

/** Style for relationship / boundary / summary lines (theme role < object style). */
export function resolveLineStyle(env: StyleEnv, themeKey: 'relationship' | 'boundary' | 'summary' | 'zone', own: StyleProps | undefined): StyleProps {
  const themed = env.theme?.roles[themeKey]?.properties;
  return { ...(themed ? {} : OBJECT_DEFAULTS[themeKey]), ...(themed ?? {}), ...Object.fromEntries(Object.entries(own ?? {}).filter(([, v]) => isSet(v))) };
}

/** XMind's default teal for relationships, boundaries and summaries on a map without a theme (XMind 27 screenshots). */
export const XMIND_TEAL = '#00897b';

/** How XMind 27 draws relationships, boundaries and summaries when the theme says nothing about them (Beziehungen-Test.xmind). */
const OBJECT_DEFAULTS: Record<'relationship' | 'boundary' | 'summary' | 'zone', StyleProps> = {
  zone: { 'svg:fill': '#ffffff', 'border-line-color': XMIND_TEAL, 'border-line-width': '2pt', 'fo:color': '#ffffff' },
  relationship: { 'line-color': XMIND_TEAL, 'line-pattern': 'dash', 'line-width': '2pt', 'arrow-end-class': 'org.xmind.arrowShape.triangle', 'shape-class': 'org.xmind.relationshipShape.curved' },
  boundary: { 'line-color': XMIND_TEAL, 'line-pattern': 'dash', 'line-width': '1.5pt', 'svg:fill': XMIND_TEAL, 'svg:opacity': '0.2', 'shape-class': 'org.xmind.boundaryShape.roundedRect' },
  summary: { 'line-color': XMIND_TEAL, 'line-width': '1.5pt', 'shape-class': 'org.xmind.summaryShape.round' },
};
