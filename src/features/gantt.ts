import { Modal, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { getLang, t } from '../i18n';
import { ganttRows } from '../model/task';
import type { GanttRow } from '../model/task';
import type { Topic } from '../model/types';
import { makeMovableResizable } from './modal-frame';

const SVG = 'http://www.w3.org/2000/svg';
const DAY = 86400000;
const ROW = 28;
const HEAD = 56;
const NAME_W = 300;

/** What the chart asks of the editor it belongs to; every call changes the model, the chart redraws after it. */
export interface GanttHost {
  /** Moves a task (a summary with its sub-tasks) by whole days. */
  shift(id: string, days: number): void;
  /** A new start (ms, local midnight) and/or length in days. */
  resize(id: string, patch: { start?: number; days?: number }): void;
  /** `pred` finishes before `succ` starts. */
  link(pred: string, succ: string): void;
  /** Opens the task window; `done` runs once it is closed. */
  openTask(id: string, done: () => void): void;
  saveImage?(markup: string, width: number, height: number): void;
}

/**
 * Gantt chart of a sheet's planned tasks, drawn like XMind 27's (screenshot of tasks.xmind): a table of
 * name, start and duration on the left, one column per day on the right, summary bars in violet and task bars in
 * orange with the done part darker, and elbow arrows for the dependencies.
 */
export class GanttModal extends Modal {
  /** Width of a day column; the zoom buttons change it (XMind: a slider). */
  private col = 52;
  private readonly collapsed = new Set<string>();

  constructor(app: App, private readonly root: Topic, private readonly host: GanttHost) {
    super(app);
  }

  override onOpen(): void {
    // hosts that scope plugin styles to [data-plugin-id] (Slatebase) need the id on the modal, which is not inside our view
    this.modalEl.setAttribute('data-plugin-id', 'map-weaver');
    this.modalEl.addClass('mw-gantt-modal');
    this.titleEl.setText(t('gantt.title'));
    makeMovableResizable(this.modalEl, this.titleEl);
    this.render();
  }

  private render(): void {
    // folding and zooming redraw the chart in place: keep where the user scrolled to
    const old = this.contentEl.querySelector<HTMLElement>('.mw-gantt');
    const keep = old ? { left: old.scrollLeft, top: old.scrollTop } : undefined;
    this.contentEl.empty();
    const rows = ganttRows(this.root);
    if (!rows.length) {
      this.contentEl.createDiv({ cls: 'mw-gantt-empty', text: t('gantt.empty') });
      return;
    }
    const bar = this.contentEl.createDiv({ cls: 'mw-gantt-toolbar' });
    const zoom = (f: number): void => {
      this.col = Math.max(14, Math.min(120, Math.round(this.col * f)));
      this.render();
    };
    for (const [icon, label, f] of [['zoom-out', t('cmd.zoomOut'), 0.8], ['zoom-in', t('cmd.zoomIn'), 1.25]] as const) {
      const b = bar.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': label, title: label } });
      setIcon(b, icon);
      b.addEventListener('click', () => zoom(f));
    }
    if (this.host.saveImage) {
      const save = bar.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': t('gantt.saveImage'), title: t('gantt.saveImage') } });
      setIcon(save, 'image-down');
      save.addEventListener('click', () => this.saveImage(rows));
    }
    const wrap = this.contentEl.createDiv({ cls: 'mw-gantt' });
    const svg = drawGantt(this.contentEl.ownerDocument, rows, { col: this.col, collapsed: this.collapsed, editable: true });
    this.attachEditing(svg);
    // a click on the triangle of a summary row folds its sub-tasks, as in XMind
    svg.addEventListener('click', (e) => {
      const id = (e.target as Element | null)?.closest('[data-fold-id]')?.getAttribute('data-fold-id');
      if (!id) return;
      if (this.collapsed.has(id)) this.collapsed.delete(id);
      else this.collapsed.add(id);
      this.render();
    });
    wrap.appendChild(svg);
    if (keep) {
      wrap.scrollLeft = keep.left;
      wrap.scrollTop = keep.top;
    }
  }

  /**
   * Bars move by dragging, their ends resize them, the dot at the right end links a task to the one it is dropped on,
   * a double click opens the task window. Changes snap to whole days; a ghost bar shows where a drag ends.
   */
  private attachEditing(svg: SVGSVGElement): void {
    const doc = svg.ownerDocument;
    const win = doc.defaultView ?? window;
    const done = (): void => this.render();
    svg.addEventListener('dblclick', (e) => {
      const id = (e.target as Element | null)?.closest('[data-task-id],[data-row-id]');
      const key = id?.getAttribute('data-task-id') ?? id?.getAttribute('data-row-id');
      if (key) this.host.openTask(key, done);
    });
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as Element | null;
      const bar = target?.closest('g.mw-gantt-bar');
      const taskId = bar?.getAttribute('data-task-id');
      if (!bar || !taskId) return;
      const mode = target?.closest('[data-resize]')?.getAttribute('data-resize') ?? (target?.closest('[data-link]') ? 'link' : 'move');
      const bg = bar.querySelector('.mw-gantt-bar-bg');
      if (!bg) return;
      e.preventDefault();
      const x0 = Number(bg.getAttribute('x'));
      const w0 = Number(bg.getAttribute('width'));
      const y0 = Number(bg.getAttribute('y'));
      const h0 = Number(bg.getAttribute('height'));
      const ratio = svg.getBoundingClientRect().width / Number(svg.getAttribute('width') || 1) || 1;
      const ghost = el(doc, 'rect', { class: 'mw-gantt-ghost', x: x0, y: y0, width: w0, height: h0, rx: h0 / 2 });
      const line = el(doc, 'line', { class: 'mw-gantt-ghost-line', x1: x0 + w0, y1: y0 + h0 / 2, x2: x0 + w0, y2: y0 + h0 / 2 });
      let moved = false;
      const dayDelta = (ev: PointerEvent): number => Math.round((ev.clientX - e.clientX) / ratio / this.col);
      const move = (ev: PointerEvent): void => {
        if (!moved && Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) < 4) return;
        if (!moved) svg.append(mode === 'link' ? line : ghost);
        moved = true;
        const d = dayDelta(ev);
        if (mode === 'move') ghost.setAttribute('x', String(x0 + d * this.col));
        else if (mode === 'end') ghost.setAttribute('width', String(Math.max(this.col - 2, w0 + d * this.col)));
        else if (mode === 'start') {
          const dd = Math.min(d, Math.round((w0 + 2) / this.col) - 1);
          ghost.setAttribute('x', String(x0 + dd * this.col));
          ghost.setAttribute('width', String(w0 - dd * this.col));
        } else {
          const box = svg.getBoundingClientRect();
          line.setAttribute('x2', String((ev.clientX - box.left) / ratio));
          line.setAttribute('y2', String((ev.clientY - box.top) / ratio));
        }
      };
      const end = (ev: PointerEvent): void => {
        win.removeEventListener('pointermove', move);
        win.removeEventListener('pointerup', end);
        win.removeEventListener('pointercancel', end);
        ghost.remove();
        line.remove();
        if (!moved || ev.type === 'pointercancel') return;
        const row = ganttRows(this.root).find((r) => r.id === taskId);
        if (!row) return;
        const d = dayDelta(ev);
        const span = Math.round((row.last - row.first) / DAY) + 1;
        if (mode === 'move' && d) this.host.shift(taskId, d);
        else if (mode === 'end' && d) this.host.resize(taskId, { days: Math.max(1, span + d) });
        else if (mode === 'start' && d) {
          const dd = Math.min(d, span - 1);
          // `row.first` is a UTC midnight of the calendar day: read it as that day, then count local days from it
          const first = new Date(row.first);
          if (dd) this.host.resize(taskId, { start: new Date(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate() + dd).getTime(), days: span - dd });
        } else if (mode === 'link') {
          const under = doc.elementFromPoint(ev.clientX, ev.clientY)?.closest('g.mw-gantt-bar')?.getAttribute('data-task-id');
          if (under && under !== taskId) this.host.link(taskId, under);
        }
        this.render();
      };
      win.addEventListener('pointermove', move);
      win.addEventListener('pointerup', end);
      win.addEventListener('pointercancel', end);
    });
  }

  /** The whole chart (not only the scrolled part) as a standalone SVG with the theme's colours written in. */
  private saveImage(rows: GanttRow[]): void {
    const doc = this.contentEl.ownerDocument;
    const svg = drawGantt(doc, rows, { col: this.col, collapsed: this.collapsed });
    const cs = getComputedStyle(this.modalEl);
    const v = (name: string, fallback: string): string => cs.getPropertyValue(name).trim() || fallback;
    const style = el(doc, 'style', {}, ganttImageCss({
      bg: v('--background-primary', '#ffffff'),
      head: v('--background-secondary', '#f5f5f5'),
      hover: v('--background-modifier-hover', '#eeeeee'),
      border: v('--background-modifier-border', '#dddddd'),
      borderHover: v('--background-modifier-border-hover', '#cccccc'),
      text: v('--text-normal', '#222222'),
      muted: v('--text-muted', '#666666'),
      font: v('--font-interface', 'sans-serif'),
    }));
    svg.setAttribute('xmlns', SVG);
    svg.prepend(style);
    const w = Number(svg.getAttribute('width'));
    const h = Number(svg.getAttribute('height'));
    svg.insertBefore(el(doc, 'rect', { x: 0, y: 0, width: w, height: h, fill: v('--background-primary', '#ffffff') }), style.nextSibling);
    const Ser = doc.defaultView?.XMLSerializer ?? XMLSerializer;
    this.host.saveImage?.(new Ser().serializeToString(svg), w, h);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

/** A title cut to `max` characters with an ellipsis, as XMind's chart does ("Anforderung…"). */
function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s;
}

function el<K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const e = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The chart as one SVG: the table, the day grid with its month header, the bars and the dependency arrows. */
export function drawGantt(doc: Document, all: GanttRow[], opts: { col?: number; collapsed?: ReadonlySet<string>; editable?: boolean } = {}): SVGSVGElement {
  const COL = opts.col ?? 52;
  const collapsed = opts.collapsed ?? new Set<string>();
  // rows below a folded summary are hidden
  const rows: GanttRow[] = [];
  let hideBelow = Infinity;
  for (const r of all) {
    if (r.depth > hideBelow) continue;
    hideBelow = r.summary && collapsed.has(r.id) ? r.depth : Infinity;
    rows.push(r);
  }
  const lang = getLang() === 'de' ? 'de-DE' : 'en-US';
  // three days of room before the first task and after the last one, as XMind shows
  const from = Math.min(...rows.map((r) => r.first)) - 3 * DAY;
  const to = Math.max(...rows.map((r) => r.last)) + 4 * DAY;
  const days = Math.round((to - from) / DAY) + 1;
  const W = NAME_W + days * COL;
  const H = HEAD + rows.length * ROW + ROW;
  const svg = el(doc, 'svg', { class: 'mw-gantt-svg', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  const x = (ms: number): number => NAME_W + ((ms - from) / DAY) * COL;
  const yOf = new Map(rows.map((r, i) => [r.id, HEAD + i * ROW] as const));

  // header and grid
  const fmtMonth = new Intl.DateTimeFormat(lang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmtDate = new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  svg.append(el(doc, 'rect', { class: 'mw-gantt-head', x: 0, y: 0, width: W, height: HEAD }));
  svg.append(el(doc, 'text', { class: 'mw-gantt-th', x: 12, y: HEAD - 14 }, t('gantt.name')));
  svg.append(el(doc, 'text', { class: 'mw-gantt-th', x: 200, y: HEAD - 14, 'text-anchor': 'middle' }, t('gantt.start')));
  svg.append(el(doc, 'text', { class: 'mw-gantt-th', x: 270, y: HEAD - 14, 'text-anchor': 'middle' }, t('gantt.duration')));
  let month = '';
  for (let i = 0; i < days; i++) {
    const d = from + i * DAY;
    const cx = NAME_W + i * COL;
    svg.append(el(doc, 'line', { class: 'mw-gantt-grid', x1: cx, y1: HEAD / 2, x2: cx, y2: H }));
    const step = COL >= 26 ? 1 : COL >= 18 ? 2 : 7;
    if (i % step === 0) svg.append(el(doc, 'text', { class: 'mw-gantt-day', x: cx + COL / 2, y: HEAD - 14, 'text-anchor': 'middle' }, String(new Date(d).getUTCDate())));
    const m = fmtMonth.format(d);
    if (m !== month) {
      month = m;
      svg.append(el(doc, 'text', { class: 'mw-gantt-month', x: cx + 6, y: 20 }, m));
    }
  }
  svg.append(el(doc, 'line', { class: 'mw-gantt-grid', x1: 0, y1: HEAD, x2: W, y2: HEAD }));
  svg.append(el(doc, 'line', { class: 'mw-gantt-split', x1: NAME_W, y1: 0, x2: NAME_W, y2: H }));

  // rows: table cells and bars
  rows.forEach((r, i) => {
    const y = HEAD + i * ROW;
    if (r.summary) svg.append(el(doc, 'rect', { class: 'mw-gantt-summary-row', x: 0, y, width: W, height: ROW }));
    if (opts.editable) svg.append(el(doc, 'rect', { class: 'mw-gantt-rowhit', x: 0, y, width: W, height: ROW, 'data-row-id': r.id }));
    svg.append(el(doc, 'line', { class: 'mw-gantt-grid', x1: 0, y1: y + ROW, x2: NAME_W, y2: y + ROW }));
    if (r.summary) {
      const fold = el(doc, 'text', { class: 'mw-gantt-fold', x: 12 + r.depth * 16, y: y + ROW / 2 + 4, 'data-fold-id': r.id, role: 'button' }, collapsed.has(r.id) ? '▸' : '▾');
      svg.append(fold);
    }
    const name = el(doc, 'text', { class: `mw-gantt-td${r.summary ? ' is-summary' : ''}`, x: 26 + r.depth * 16, y: y + ROW / 2 + 4, ...(opts.editable ? { 'data-row-id': r.id } : {}) }, clip(r.title, Math.floor((140 - r.depth * 16) / 7)));
    name.append(el(doc, 'title', {}, r.title));
    svg.append(name);
    svg.append(el(doc, 'text', { class: 'mw-gantt-td is-dim', x: 200, y: y + ROW / 2 + 4, 'text-anchor': 'middle', ...(opts.editable ? { 'data-row-id': r.id } : {}) }, fmtDate.format(r.first)));
    svg.append(el(doc, 'text', { class: 'mw-gantt-td is-dim', x: 270, y: y + ROW / 2 + 4, 'text-anchor': 'middle', ...(opts.editable ? { 'data-row-id': r.id } : {}) }, String(r.days)));
    const bx = x(r.first) + 1;
    // the bar covers the calendar days from the first to the last one; the table column shows the stored duration
    const bw = (Math.round((r.last - r.first) / DAY) + 1) * COL - 2;
    const bh = ROW - 6;
    const g = el(doc, 'g', { class: `mw-gantt-bar${r.summary ? ' is-summary' : ''}`, 'data-task-id': r.id });
    g.append(el(doc, 'rect', { class: 'mw-gantt-bar-bg', x: bx, y: y + 3, width: bw, height: bh, rx: bh / 2 }));
    if (r.progress > 0) {
      const clip = `mw-gantt-clip-${i}`;
      const cp = el(doc, 'clipPath', { id: clip });
      cp.append(el(doc, 'rect', { x: bx, y: y + 3, width: bw, height: bh, rx: bh / 2 }));
      g.append(cp);
      g.append(el(doc, 'rect', { class: 'mw-gantt-bar-done', x: bx, y: y + 3, width: bw * r.progress, height: bh, 'clip-path': `url(#${clip})` }));
    }
    const label = el(doc, 'text', { class: 'mw-gantt-bar-text', x: bx + bw / 2, y: y + ROW / 2 + 4, 'text-anchor': 'middle' }, bw > 90 ? clip(r.title, Math.floor((bw - 16) / 7)) : r.title.slice(0, 1));
    g.append(label);
    if (opts.editable) {
      // the ends resize a task (not a summary, whose length comes from its sub-tasks); the dot links it to another
      if (!r.summary) {
        g.append(el(doc, 'rect', { class: 'mw-gantt-handle', 'data-resize': 'start', x: bx, y: y + 3, width: 7, height: bh }));
        g.append(el(doc, 'rect', { class: 'mw-gantt-handle', 'data-resize': 'end', x: bx + bw - 7, y: y + 3, width: 7, height: bh }));
      }
      g.append(el(doc, 'rect', { class: 'mw-gantt-link-bridge', 'data-link': '1', x: bx + bw, y: y + 3, width: 16, height: bh }));
      g.append(el(doc, 'circle', { class: 'mw-gantt-link-handle', 'data-link': '1', cx: bx + bw + 9, cy: y + ROW / 2, r: 5 }));
    }
    svg.append(g);
  });

  // dependency arrows: from the end (F) or start (S) of the predecessor to the start or end of the task
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  for (const r of rows) {
    for (const d of r.dependencies) {
      const p = byId.get(d.id);
      if (!p) continue;
      const fromEnd = d.type[0] === 'F';
      const toStart = d.type[1] === 'S';
      const x1 = fromEnd ? x(p.last) + COL : x(p.first);
      const y1 = (yOf.get(p.id) ?? 0) + ROW / 2;
      const x2 = toStart ? x(r.first) : x(r.last) + COL;
      const y2 = (yOf.get(r.id) ?? 0) + ROW / 2;
      const out = fromEnd ? 8 : -8;
      const into = toStart ? -8 : 8;
      const mid = y1 + (y2 > y1 ? ROW / 2 : -ROW / 2);
      const pts = [[x1, y1], [x1 + out, y1], [x1 + out, mid], [x2 + into, mid], [x2 + into, y2], [x2, y2]];
      svg.append(el(doc, 'path', { class: 'mw-gantt-dep', d: `M${pts.map((q) => q.join(' ')).join('L')}`, 'marker-end': 'url(#mw-gantt-arrow)' }));
    }
  }
  const defs = el(doc, 'defs', {});
  const m = el(doc, 'marker', { id: 'mw-gantt-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto' });
  m.append(el(doc, 'path', { d: 'M0 0L8 4L0 8Z', class: 'mw-gantt-dep-head' }));
  defs.append(m);
  svg.prepend(defs);
  return svg;
}

/** The chart's styles with the theme colours already resolved: an exported image has no stylesheet and no CSS variables. */
export function ganttImageCss(c: { bg: string; head: string; hover: string; border: string; borderHover: string; text: string; muted: string; font: string }): string {
  return [
    `.mw-gantt-svg{font-family:${c.font};font-size:12px}`,
    `.mw-gantt-head{fill:${c.head}}`,
    `.mw-gantt-summary-row{fill:${c.hover}}`,
    `.mw-gantt-grid{stroke:${c.border};stroke-width:1}`,
    `.mw-gantt-split{stroke:${c.borderHover};stroke-width:2}`,
    `.mw-gantt-th,.mw-gantt-month{fill:${c.text};font-weight:600}`,
    `.mw-gantt-day{fill:${c.muted};font-size:11px}`,
    `.mw-gantt-td{fill:${c.text}}`,
    '.mw-gantt-td.is-summary{font-weight:600}',
    `.mw-gantt-td.is-dim{fill:${c.muted}}`,
    '.mw-gantt-bar-bg{fill:#f8bd88}',
    '.mw-gantt-bar-done{fill:#f5923c}',
    '.mw-gantt-bar.is-summary .mw-gantt-bar-bg{fill:#a9aef5;stroke:#6f6cf0;stroke-width:1}',
    '.mw-gantt-bar.is-summary .mw-gantt-bar-done{fill:#6f6cf0}',
    '.mw-gantt-bar-text{fill:#5a3412;font-size:11px}',
    '.mw-gantt-bar.is-summary .mw-gantt-bar-text{fill:#2f1fa0}',
    `.mw-gantt-dep{fill:none;stroke:${c.muted};stroke-width:1.2}`,
    `.mw-gantt-dep-head{fill:${c.muted}}`,
    '.mw-gantt-fold{display:none}',
  ].join('');
}
