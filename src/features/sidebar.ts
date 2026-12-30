import { setIcon } from 'obsidian';
import { t } from '../i18n';
import type { StringKey } from '../i18n';
import type { StylePatch } from './style-menu';
import { makeDraggable, openPopover, reposition } from './dom';
import { pickerStructure, structureName, variantName } from '../i18n/structures';
import { openTypeList, openVariantList, structureGroups, structurePickOption, structureTypeOf } from './structure-picker';
import { arrowGlyph, FILL_GLYPHS, OBJECT_GLYPHS, PATTERN_GLYPHS, SHAPE_GLYPHS, glyphIcon } from './sidebar-glyphs';
import type { Glyph } from './sidebar-glyphs';


/** What the sidebar shows for the selected topic. Colours are #rrggbb, widths and sizes in pt. */
export interface SidebarModel {
  /** Names of the selected topic, empty when nothing is selected. */
  title: string;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  underline: boolean;
  /** left, center or right */
  textAlign: string;
  /** manual, uppercase, lowercase or capitalize */
  textTransform: string;
  fillPattern: string;
  borderPattern: string;
  linePattern: string;
  /** suffix of org.xmind.arrowShape.* */
  arrowEnd: string;
  arrowBegin: string;
  tapered: boolean;
  textColor: string;
  fill: string | null;
  shape: string;
  borderColor: string | null;
  borderWidthPt: number;
  lineColor: string;
  lineWidthPt: number;
  lineClass: string;
  /** structureClass set on the topic itself, undefined when inherited. */
  structure: string | undefined;
  /** structureClass the topic is drawn with (own, inherited or the sheet's default). */
  effectiveStructure: string;
  /** Fixed width in px, undefined when the text decides. */
  width: number | undefined;
  opacityPct: number;
  /** Only for the central topic: all topics of a level are equally wide. */
  alignByLevel: boolean | undefined;
  /** Numbering pattern of the topic itself ('none' when it is not numbered). */
  numberingFormat: string;
  numberingTiered: boolean;
  /** Whether a change of the numbering is applied to the sibling topics as well. */
  numberingSiblings: boolean;
  /** Columns of a grid; undefined when the topic is not drawn as a grid. */
  gridColumns: number | undefined;
}

export interface SidebarHandlers {
  apply(patch: StylePatch): void;
  setStructure(id: string | undefined): void;
  setWidth(px: number | undefined): void;
  setGridColumns(n: number): void;
  close(): void;
}

const SHAPES: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'rect', label: 'style.shape.rect' },
  { value: 'roundedRect', label: 'style.shape.roundedRect' },
  { value: 'ellipse', label: 'style.shape.ellipse' },
  { value: 'diamond', label: 'style.shape.diamond' },
  { value: 'underline', label: 'style.shape.underline' },
  { value: 'doubleUnderline', label: 'style.shape.doubleUnderline' },
  { value: 'circle', label: 'style.shape.circle' },
  { value: 'hexagon', label: 'style.shape.hexagon' },
  { value: 'roundedhexagon', label: 'style.shape.roundedhexagon' },
  { value: 'parallelogram', label: 'style.shape.parallelogram' },
  { value: 'cloud', label: 'style.shape.cloud' },
  { value: 'squareBracket', label: 'style.shape.squareBracket' },
  { value: 'none', label: 'style.shape.none' },
];

const CASES: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'manual', label: 'sidebar.case.manual' },
  { value: 'uppercase', label: 'sidebar.case.uppercase' },
  { value: 'lowercase', label: 'sidebar.case.lowercase' },
  { value: 'capitalize', label: 'sidebar.case.capitalize' },
];

const FILL_PATTERNS: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'solid', label: 'sidebar.pattern.solid' },
  { value: 'none', label: 'sidebar.pattern.none' },
  { value: 'solid-hand-drawn', label: 'sidebar.pattern.hand' },
];

const LINE_PATTERNS: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'solid', label: 'sidebar.line.pattern.solid' },
  { value: 'dash', label: 'sidebar.line.pattern.dash' },
  { value: 'dot', label: 'sidebar.line.pattern.dot' },
  { value: 'handdrawn-solid', label: 'sidebar.line.pattern.hand' },
];

const ARROWS: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'none', label: 'sidebar.arrow.none' },
  { value: 'dot', label: 'sidebar.arrow.dot' },
  { value: 'spearhead', label: 'sidebar.arrow.spearhead' },
  { value: 'diamond', label: 'sidebar.arrow.diamond' },
  { value: 'square', label: 'sidebar.arrow.square' },
  { value: 'attached', label: 'sidebar.arrow.attached' },
];

/** The seven branch forms of XMind (value = suffix of org.xmind.branchConnection.*). */
export const BRANCH_FORMS: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'roundedfold', label: 'sidebar.line.roundedfold' },
  { value: 'fold', label: 'sidebar.line.fold' },
  { value: 'straight', label: 'sidebar.line.straight' },
  { value: 'arc', label: 'sidebar.line.arc' },
  { value: 'roundedElbow', label: 'sidebar.line.roundedElbow' },
  { value: 'elbow', label: 'sidebar.line.elbow' },
  { value: 'curve', label: 'sidebar.line.curve' },
];

/** One entry of a picker: the drawing and the name (shown as tooltip). */
interface PickOption {
  value: string;
  label: StringKey;
  glyph: Glyph;
  flip?: boolean;
  flipY?: boolean;
  /** Shown as it is (a name that has no translation, such as a structure of the file). */
  text?: string;
}

const pickOptions = (values: ReadonlyArray<{ value: string; label: StringKey }>, glyphs: Record<string, Glyph>, flip = false): PickOption[] =>
  values.map((v) => ({ ...v, glyph: glyphs[v.value] ?? [], flip }));

/** Fonts offered next to the one from the file. */
const FONT_CANDIDATES = [
  'NeverMind', 'Arial', 'Arial Black', 'Arial Narrow', 'Avenir', 'Avenir Next', 'Baskerville', 'Bradley Hand', 'Calibri', 'Cambria', 'Candara', 'Century Gothic',
  'Comic Sans MS', 'Consolas', 'Constantia', 'Copperplate', 'Courier', 'Courier New', 'Didot', 'Futura', 'Garamond', 'Geneva', 'Georgia', 'Gill Sans', 'Helvetica',
  'Helvetica Neue', 'Hoefler Text', 'Impact', 'Inter', 'Lucida Grande', 'Lucida Sans', 'Menlo', 'Monaco', 'Noto Sans', 'Noto Serif', 'Open Sans', 'Optima', 'Palatino',
  'Papyrus', 'Roboto', 'Rockwell', 'SF Pro', 'Segoe UI', 'Source Sans Pro', 'Tahoma', 'Times', 'Times New Roman', 'Trebuchet MS', 'Ubuntu', 'Verdana', 'Zapfino',
  'Songti SC', 'PingFang SC', 'Hiragino Sans', 'Microsoft YaHei', 'SimSun', 'Meiryo',
];
const GENERIC_FONTS = ['sans-serif', 'serif', 'monospace', 'cursive'];
let installedFonts: string[] | undefined;

/** The fonts of the candidate list that this computer has (a font that is missing draws like the fallback, which gives it away). */
function availableFonts(): string[] {
  if (installedFonts) return installedFonts;
  const ctx = activeDocument.createElement('canvas').getContext('2d');
  if (!ctx) return (installedFonts = [...GENERIC_FONTS]);
  const sample = 'mmmmmmmmmmlli1WwQqjg あ字';
  const width = (font: string): number => {
    ctx.font = `72px ${font}`;
    return ctx.measureText(sample).width;
  };
  const base = ['monospace', 'sans-serif', 'serif'].map((b) => [b, width(b)] as const);
  const has = (f: string): boolean => base.some(([b, w]) => width(`"${f}", ${b}`) !== w);
  installedFonts = [...FONT_CANDIDATES.filter((f) => f === 'NeverMind' || has(f)).sort((a, b) => a.localeCompare(b)), ...GENERIC_FONTS];
  return installedFonts;
}

/**
 * Format sidebar (like the one of XMind). Rebuilt as a whole on every change of selection or model: it has few
 * controls, and a rebuild keeps them in sync with the file without extra bookkeeping.
 */
/** What a selected boundary, summary or relationship offers. */
export interface ObjectModel {
  kind: 'boundary' | 'summary' | 'relationship';
  lineColor: string;
  lineWidthPt: number;
  linePattern: string;
  shape: string;
  fill: string;
  opacityPct: number;
  hasFill: boolean;
}

export interface SidebarExtras {
  object: ObjectModel | undefined;
  applyObject(patch: StylePatch): void;
  theme: { current: string; options: ReadonlyArray<{ id: string; label: string }>; set(id: string): void };
  setNumbering(format: string | undefined, tiered: boolean, siblings: boolean): void;
  setNumberingSiblings(on: boolean): void;
  /** Settings of the whole map, shown when nothing is selected. */
  map: {
    background: string | undefined;
    setBackground(color: string | undefined): void;
    dots: boolean;
    setDots(on: boolean): void;
    rainbow: boolean;
    setRainbow(on: boolean): void;
    tapered: boolean;
    setTapered(on: boolean): void;
    alignByLevel: boolean;
    setAlignByLevel(on: boolean): void;
    /** Columns of the grid the central topic lays out; undefined when the map is not a grid. */
    gridColumns: number | undefined;
    setGridColumns(n: number): void;
    legend: boolean;
    setLegend(on: boolean): void;
  };
}

const NUMBER_FORMATS: ReadonlyArray<{ value: string; label: StringKey }> = [
  { value: 'none', label: 'sidebar.numbering.none' },
  { value: 'numeral-arabic', label: 'sidebar.numbering.arabic' },
  { value: 'alphabet-lowercase', label: 'sidebar.numbering.lowerAlpha' },
  { value: 'alphabet-uppercase', label: 'sidebar.numbering.upperAlpha' },
  { value: 'numeral-roman', label: 'sidebar.numbering.upperRoman' },
];

const OBJECT_SHAPES: Record<ObjectModel['kind'], ReadonlyArray<{ value: string; prefix: string; label: StringKey }>> = {
  boundary: [
    { value: 'roundedRect', prefix: 'org.xmind.boundaryShape.', label: 'style.shape.roundedRect' },
    { value: 'rect', prefix: 'org.xmind.boundaryShape.', label: 'style.shape.rect' },
  ],
  summary: [
    { value: 'round', prefix: 'org.xmind.summaryShape.', label: 'sidebar.summary.round' },
    { value: 'square', prefix: 'org.xmind.summaryShape.', label: 'sidebar.summary.square' },
  ],
  relationship: [
    { value: 'curved', prefix: 'org.xmind.relationshipShape.', label: 'sidebar.rel.curved' },
    { value: 'straight', prefix: 'org.xmind.relationshipShape.', label: 'sidebar.rel.straight' },
  ],
};

/** Sections the user folded; kept across redraws of the sidebar. */
const collapsedSections = new Set<StringKey>();

export function renderSidebar(host: HTMLElement, m: SidebarModel | undefined, structures: ReadonlyArray<{ id: string; label: string }>, h: SidebarHandlers, branchPaths: (form: string) => string[], x2: SidebarExtras): void {
  host.empty();
  const head = host.createDiv({ cls: 'mw-sidebar-head' });
  makeDraggable(host, head);
  head.createSpan({ text: t('sidebar.title'), cls: 'mw-sidebar-title' });
  const closeBtn = head.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('sidebar.toggle'), title: t('sidebar.toggle') } });
  setIcon(closeBtn, 'x');
  closeBtn.addEventListener('click', () => h.close());
  let applyFn = (patch: StylePatch): void => h.apply(patch);
  const section = (label: StringKey): HTMLElement => {
    const s = host.createDiv({ cls: 'mw-sidebar-section' });
    const head = s.createDiv({ cls: 'mw-sidebar-label', attr: { role: 'button', tabindex: '0', 'aria-expanded': String(!collapsedSections.has(label)) } });
    setIcon(head.createSpan({ cls: 'mw-sidebar-chevron' }), 'chevron-down');
    head.createSpan({ text: t(label) });
    s.toggleClass('is-collapsed', collapsedSections.has(label));
    const toggle = (): void => {
      if (collapsedSections.has(label)) collapsedSections.delete(label);
      else collapsedSections.add(label);
      s.toggleClass('is-collapsed', collapsedSections.has(label));
      head.setAttribute('aria-expanded', String(!collapsedSections.has(label)));
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
    return s;
  };
  const gridColumnsRow = (parent: HTMLElement, value: number, set: (n: number) => void): void => {
    const cols = row(parent, 'sidebar.gridColumns').createEl('input', { attr: { type: 'number', min: '1', max: '64', step: '1', value: String(value) } });
    cols.addEventListener('change', () => {
      const n = Math.round(Number(cols.value));
      if (Number.isFinite(n) && n >= 1 && n <= 64) set(n);
    });
  };
  const row = (parent: HTMLElement, label: StringKey): HTMLElement => {
    const r = parent.createDiv({ cls: 'mw-sidebar-row' });
    r.createSpan({ text: t(label), cls: 'mw-sidebar-key' });
    return r;
  };
  const color = (parent: HTMLElement, value: string, prop: string, allowNone = false): void => {
    const input = parent.createEl('input', { attr: { type: 'color', value } });
    // A fill colour only shows when the fill pattern is solid, so setting one switches the pattern on.
    input.addEventListener('change', () => applyFn(prop === 'svg:fill' ? { [prop]: input.value, 'fill-pattern': 'solid' } : { [prop]: input.value }));
    if (allowNone) {
      const none = parent.createEl('button', { text: '×', attr: { type: 'button', 'aria-label': t('style.reset'), title: t('style.reset') } });
      none.addEventListener('click', () => applyFn(prop === 'svg:fill' ? { [prop]: null, 'fill-pattern': null } : { [prop]: null }));
    }
  };
  const number = (parent: HTMLElement, value: number, prop: string, min: number, max: number, step: number): void => {
    const input = parent.createEl('input', { attr: { type: 'number', min: String(min), max: String(max), step: String(step), value: String(+value.toFixed(1)) } });
    input.addEventListener('change', () => {
      const n = Number(input.value);
      if (Number.isFinite(n) && n >= min && n <= max) applyFn({ [prop]: `${n}pt` });
    });
  };

  const choice = (parent: HTMLElement, label: StringKey, options: ReadonlyArray<{ value: string; label: StringKey }>, value: string, prop: string, valueFor: (v: string) => string | null = (v) => v): void => {
    const select = row(parent, label).createEl('select');
    for (const o of options) select.createEl('option', { text: t(o.label), attr: { value: o.value } });
    select.value = options.some((o) => o.value === value) ? value : (options[0] as { value: string }).value;
    select.addEventListener('change', () => applyFn({ [prop]: valueFor(select.value) }));
  };

  /** A row with a button showing the current drawing; it opens a grid of drawings to choose from. */
  const pickRow = (parent: HTMLElement, label: StringKey, options: ReadonlyArray<PickOption>, value: string, onPick: (value: string) => void): void => {
    const cols = options.length > 8 ? 4 : 2;
    const current = options.find((o) => o.value.toLowerCase() === value.toLowerCase()) ?? options[0]!;
    const pick = row(parent, label).createEl('button', { cls: 'mw-branch-pick', attr: { type: 'button', 'aria-haspopup': 'true', title: current.text ?? t(current.label) } });
    glyphIcon(pick, current.glyph, current.flip, current.flipY);
    setIcon(pick.createSpan({ cls: 'mw-branch-chevron' }), 'chevron-down');
    pick.addEventListener('click', () => {
      const { el, close } = openPopover(pick, `mw-branch-menu${cols > 2 ? ' mw-pick-wide' : ''}`);
      for (const o of options) {
        const b = el.createEl('button', { cls: 'mw-branch-option', attr: { type: 'button', 'aria-label': o.text ?? t(o.label), title: o.text ?? t(o.label), 'aria-pressed': String(o === current) } });
        b.toggleClass('is-active', o === current);
        glyphIcon(b, o.glyph, o.flip, o.flipY);
        b.addEventListener('click', () => {
          onPick(o.value);
          close();
        });
      }
      reposition(el, pick);
    });
  };
  const pickChoice = (parent: HTMLElement, label: StringKey, options: ReadonlyArray<PickOption>, value: string, prop: string, valueFor: (v: string) => string | null = (v) => v): void =>
    pickRow(parent, label, options, value, (v) => applyFn({ [prop]: valueFor(v) }));

  const themeSection = (): void => {
    const th = section('sidebar.theme');
    const sel = row(th, 'sidebar.theme').createEl('select');
    for (const o of x2.theme.options) sel.createEl('option', { text: o.label, attr: { value: o.id } });
    sel.value = x2.theme.options.some((o) => o.id === x2.theme.current) ? x2.theme.current : '';
    sel.addEventListener('change', () => x2.theme.set(sel.value));
  };
  if (x2.object) {
    const o = x2.object;
    applyFn = (patch: StylePatch): void => x2.applyObject(patch);
    const sec = section(o.kind === 'boundary' ? 'sidebar.boundary' : o.kind === 'summary' ? 'sidebar.summary' : 'sidebar.relationship');
    const shapes = OBJECT_SHAPES[o.kind];
    pickRow(sec, 'style.shape', pickOptions(shapes, OBJECT_GLYPHS), o.shape, (v) => {
      const sh = shapes.find((x) => x.value === v);
      if (sh) applyFn({ 'shape-class': `${sh.prefix}${sh.value}` });
    });
    color(row(sec, 'style.lineColor'), o.lineColor, 'line-color', true);
    number(row(sec, 'sidebar.lineWidth'), o.lineWidthPt, 'line-width', 0.5, 20, 0.5);
    pickChoice(sec, 'sidebar.linePattern', pickOptions(LINE_PATTERNS, PATTERN_GLYPHS), o.linePattern, 'line-pattern');
    if (o.kind === 'boundary') {
      color(row(sec, 'style.fillColor'), o.fill, 'svg:fill', true);
      const opIn = row(sec, 'sidebar.opacity').createEl('input', { attr: { type: 'number', min: '0', max: '100', step: '5', value: String(o.opacityPct) } });
      opIn.addEventListener('change', () => {
        const n = Number(opIn.value);
        if (Number.isFinite(n) && n >= 0 && n <= 100) applyFn({ 'svg:opacity': String(n / 100) });
      });
    }
    themeSection();
    return;
  }
  if (!m) {
    host.createDiv({ cls: 'mw-sidebar-empty', text: t('sidebar.noSelection') });
    const map = section('sidebar.map');
    const bg = row(map, 'sidebar.map.background');
    const bgInput = bg.createEl('input', { attr: { type: 'color', value: x2.map.background ?? '#ffffff' } });
    bgInput.addEventListener('change', () => x2.map.setBackground(bgInput.value));
    const bgReset = bg.createEl('button', { text: '×', attr: { type: 'button', 'aria-label': t('style.reset'), title: t('style.reset') } });
    bgReset.addEventListener('click', () => x2.map.setBackground(undefined));
    const check = (label: StringKey, on: boolean, set: (v: boolean) => void): void => {
      const box = row(map, label).createEl('input', { attr: { type: 'checkbox' } });
      box.checked = on;
      box.addEventListener('change', () => set(box.checked));
    };
    check('sidebar.map.rainbow', x2.map.rainbow, (v) => x2.map.setRainbow(v));
    check('sidebar.map.tapered', x2.map.tapered, (v) => x2.map.setTapered(v));
    check('sidebar.alignByLevel', x2.map.alignByLevel, (v) => x2.map.setAlignByLevel(v));
    if (x2.map.gridColumns !== undefined) gridColumnsRow(map, x2.map.gridColumns, (n) => x2.map.setGridColumns(n));
    check('sidebar.map.legend', x2.map.legend, (v) => x2.map.setLegend(v));
    check('sidebar.map.dots', x2.map.dots, (v) => x2.map.setDots(v));
    map.createDiv({ cls: 'mw-sidebar-note', text: t('sidebar.map.dotsNote') });
    themeSection();
    return;
  }
  if (m.title) host.createDiv({ cls: 'mw-sidebar-topic', text: m.title });


  // ---- text
  const text = section('sidebar.text');
  const fam = row(text, 'sidebar.font');
  // a list that shows every font (a text field with a datalist only offers the ones that match what is typed)
  const fonts = [...new Set([m.fontFamily, ...availableFonts()])];
  const famSel = fam.createEl('select');
  for (const f of fonts) {
    const o = famSel.createEl('option', { text: f, attr: { value: f } });
    o.style.setProperty('font-family', f);
  }
  const OWN = '\u0000own';
  famSel.createEl('option', { text: t('sidebar.fontOther'), attr: { value: OWN } });
  famSel.value = m.fontFamily;
  famSel.addEventListener('change', () => {
    if (famSel.value !== OWN) {
      applyFn({ 'fo:font-family': famSel.value || null });
      return;
    }
    // any other font name, or a list such as "Inter, sans-serif"
    const own = fam.createEl('input', { attr: { type: 'text', value: m.fontFamily, spellcheck: 'false' } });
    famSel.replaceWith(own);
    own.focus();
    own.select();
    own.addEventListener('change', () => applyFn({ 'fo:font-family': own.value.trim() || null }));
  });
  text.createDiv({ cls: 'mw-sidebar-note', text: t('sidebar.fontNote') });
  number(row(text, 'sidebar.fontSize'), m.fontSizePt, 'fo:font-size', 4, 200, 1);
  const styleRow = text.createDiv({ cls: 'mw-sidebar-row mw-sidebar-toggles' });
  const toggle = (label: StringKey, icon: string, on: boolean, prop: string, value: string): void => {
    const b = styleRow.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-pressed': String(on), 'aria-label': t(label), title: t(label) } });
    setIcon(b, icon);
    b.toggleClass('is-active', on);
    b.addEventListener('click', () => {
      if (prop !== 'fo:text-decoration') return applyFn({ [prop]: on ? null : value });
      // underline and strike-through share one property: keep the other one
      const flags = new Set([m.underline ? 'underline' : '', m.strike ? 'line-through' : ''].filter(Boolean));
      if (on) flags.delete(value);
      else flags.add(value);
      applyFn({ [prop]: flags.size ? [...flags].join(' ') : null });
    });
  };
  toggle('style.bold', 'bold', m.bold, 'fo:font-weight', 'bold');
  toggle('style.italic', 'italic', m.italic, 'fo:font-style', 'italic');
  toggle('style.strike', 'strikethrough', m.strike, 'fo:text-decoration', 'line-through');
  toggle('style.underline', 'underline', m.underline, 'fo:text-decoration', 'underline');
  const alignRow = text.createDiv({ cls: 'mw-sidebar-row mw-sidebar-toggles' });
  for (const [value, icon, label] of [['left', 'align-left', 'style.alignLeft'], ['center', 'align-center', 'style.alignCenter'], ['right', 'align-right', 'style.alignRight']] as const) {
    const b = alignRow.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-pressed': String(m.textAlign === value), 'aria-label': t(label), title: t(label) } });
    setIcon(b, icon);
    b.toggleClass('is-active', m.textAlign === value);
    b.addEventListener('click', () => applyFn({ 'fo:text-align': value }));
  }
  choice(text, 'sidebar.textTransform', CASES, m.textTransform, 'fo:text-transform');
  color(row(text, 'style.textColor'), m.textColor, 'fo:color', true);

  // ---- shape and fill
  const shape = section('sidebar.shapeFill');
  pickChoice(shape, 'style.shape', pickOptions(SHAPES, SHAPE_GLYPHS), m.shape, 'shape-class', (v) => `org.xmind.topicShape.${v}`);
  pickChoice(shape, 'sidebar.fillPattern', pickOptions(FILL_PATTERNS, FILL_GLYPHS), m.fillPattern, 'fill-pattern');
  const fillRow = row(shape, 'style.fillColor');
  color(fillRow, m.fill ?? '#ffffff', 'svg:fill', true);
  const noFill = fillRow.createEl('button', { cls: 'mw-nofill', text: t('sidebar.noFill'), attr: { type: 'button', 'aria-pressed': String(m.fill === null) } });
  noFill.toggleClass('is-active', m.fill === null);
  noFill.addEventListener('click', () => applyFn({ 'fill-pattern': m.fill === null ? null : 'none' }));
  color(row(shape, 'sidebar.border'), m.borderColor ?? '#000000', 'border-line-color', true);
  number(row(shape, 'sidebar.borderWidth'), m.borderWidthPt, 'border-line-width', 0, 20, 0.5);
  pickChoice(shape, 'sidebar.borderPattern', pickOptions(LINE_PATTERNS, PATTERN_GLYPHS), m.borderPattern, 'border-line-pattern');

  const wRow = row(shape, 'sidebar.width');
  const wIn = wRow.createEl('input', { attr: { type: 'number', min: '20', max: '2000', step: '10', value: m.width === undefined ? '' : String(m.width), placeholder: t('sidebar.widthAuto') } });
  wIn.addEventListener('change', () => {
    const n = Number(wIn.value);
    h.setWidth(wIn.value.trim() !== '' && Number.isFinite(n) && n >= 20 ? n : undefined);
  });
  const opRow = row(shape, 'sidebar.opacity');
  const opIn = opRow.createEl('input', { attr: { type: 'number', min: '0', max: '100', step: '5', value: String(m.opacityPct) } });
  opIn.addEventListener('change', () => {
    const n = Number(opIn.value);
    if (Number.isFinite(n) && n >= 0 && n <= 100) applyFn({ 'svg:opacity': n >= 100 ? null : String(n / 100) });
  });
  if (m.alignByLevel !== undefined) {
    const al = row(shape, 'sidebar.alignByLevel').createEl('input', { attr: { type: 'checkbox' } });
    al.checked = m.alignByLevel;
    al.addEventListener('change', () => applyFn({ 'alignment-by-level': al.checked ? 'actived' : 'inactived' }));
  }

  // ---- branch
  const line = section('sidebar.branch');
  color(row(line, 'style.lineColor'), m.lineColor, 'line-color', true);
  number(row(line, 'sidebar.lineWidth'), m.lineWidthPt, 'line-width', 0.5, 20, 0.5);
  pickChoice(line, 'sidebar.linePattern', pickOptions(LINE_PATTERNS, PATTERN_GLYPHS), m.linePattern, 'line-pattern');
  const arrowGlyphs: Record<string, Glyph> = Object.fromEntries(ARROWS.map((a) => [a.value, arrowGlyph(a.value)]));
  pickChoice(line, 'sidebar.arrowBegin', pickOptions(ARROWS, arrowGlyphs, true), m.arrowBegin, 'arrow-begin-class', (v) => `org.xmind.arrowShape.${v}`);
  pickChoice(line, 'sidebar.arrowEnd', pickOptions(ARROWS, arrowGlyphs), m.arrowEnd, 'arrow-end-class', (v) => `org.xmind.arrowShape.${v}`);
  const tp = row(line, 'sidebar.tapered').createEl('input', { attr: { type: 'checkbox' } });
  tp.checked = m.tapered;
  tp.addEventListener('change', () => applyFn({ 'line-tapered': tp.checked ? 'tapered' : 'none' }));
  const branchGlyphs: Record<string, Glyph> = Object.fromEntries(BRANCH_FORMS.map((f) => [f.value, branchPaths(f.value)]));
  pickRow(line, 'sidebar.lineStyle', pickOptions(BRANCH_FORMS, branchGlyphs), BRANCH_FORMS.find((c) => c.value.toLowerCase() === m.lineClass.toLowerCase())?.value ?? 'curve', (v) => applyFn({ 'line-class': `org.xmind.branchConnection.${v}` }));

  // ---- structure
  const st = section('sidebar.structure');
  const shown = pickerStructure(m.structure ?? m.effectiveStructure);
  const groups = structureGroups(structures);
  const group = groups.find((g) => g.key === structureTypeOf(shown));
  const structureTitle = (id: string): string => structureName(id, structures.find((x) => x.id === id)?.label ?? id);
  // first the kind (the name shows as tooltip), then the variant of that kind
  const typePick = row(st, 'sidebar.structure').createEl('button', { cls: 'mw-branch-pick', attr: { type: 'button', 'aria-haspopup': 'true', title: group ? t(group.label) : structureTitle(shown) } });
  const tg = structurePickOption(group?.items[0]?.id ?? shown);
  glyphIcon(typePick, tg.glyph, tg.flip, tg.flipY);
  setIcon(typePick.createSpan({ cls: 'mw-branch-chevron' }), 'chevron-down');
  typePick.addEventListener('click', () =>
    openTypeList(typePick, groups, group?.key ?? '', (g) => {
      if (g.key !== group?.key) h.setStructure(g.items[0]!.id);
    }, false, { id: m.effectiveStructure, text: t('menu.inheritStructure'), active: m.structure === undefined, onPick: () => h.setStructure(undefined) }),
  );
  if (group && group.items.length > 1) {
    const variantPick = row(st, 'sidebar.structureVariant').createEl('button', { cls: 'mw-branch-pick', attr: { type: 'button', 'aria-haspopup': 'true', title: variantName(shown, structures.find((x) => x.id === shown)?.label ?? shown) } });
    const vg = structurePickOption(shown);
    glyphIcon(variantPick, vg.glyph, vg.flip, vg.flipY);
    setIcon(variantPick.createSpan({ cls: 'mw-branch-chevron' }), 'chevron-down');
    variantPick.addEventListener('click', () => openVariantList(variantPick, group, shown, (id) => h.setStructure(id)));
  }
  if (m.gridColumns !== undefined) gridColumnsRow(st, m.gridColumns, (n) => h.setGridColumns(n));

  // ---- numbering (of the selected topics, optionally with their siblings)
  const nu = section('sidebar.numbering');
  const nf = row(nu, 'sidebar.numbering.format').createEl('select');
  for (const f of NUMBER_FORMATS) nf.createEl('option', { text: t(f.label), attr: { value: f.value } });
  nf.value = NUMBER_FORMATS.some((f) => f.value === m.numberingFormat) ? m.numberingFormat : 'none';
  const nt = row(nu, 'sidebar.numbering.tiered').createEl('input', { attr: { type: 'checkbox' } });
  nt.checked = m.numberingTiered;
  const ns = row(nu, 'sidebar.numbering.siblings').createEl('input', { attr: { type: 'checkbox' } });
  ns.checked = m.numberingSiblings;
  const sendNumbering = (): void => x2.setNumbering(nf.value === 'none' ? undefined : nf.value, nt.checked, ns.checked);
  nf.addEventListener('change', sendNumbering);
  nt.addEventListener('change', sendNumbering);
  ns.addEventListener('change', () => {
    x2.setNumberingSiblings(ns.checked);
    // switching it on numbers the siblings like the selected topic right away
    if (ns.checked && nf.value !== 'none') sendNumbering();
  });

  themeSection();
}
