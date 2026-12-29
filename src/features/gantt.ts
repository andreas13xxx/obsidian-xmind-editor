import { Modal, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { getLang, t } from '../i18n';
import { ganttRows } from '../model/task';
import type { GanttRow } from '../model/task';
import type { Topic } from '../model/types';

const SVG = 'http://www.w3.org/2000/svg';
const DAY = 86400000;
const ROW = 28;
const HEAD = 56;
const NAME_W = 300;

/**
 * Read-only Gantt chart of a sheet's planned tasks, drawn like XMind 27's (screenshot of tasks.xmind): a table of
 * name, start and duration on the left, one column per day on the right, summary bars in violet and task bars in
 * orange with the done part darker, and elbow arrows for the dependencies.
 */
export class GanttModal extends Modal {
  /** Width of a day column; the zoom buttons change it (XMind: a slider). */
  private col = 52;
  private readonly collapsed = new Set<string>();

  constructor(app: App, private readonly root: Topic) {
    super(app);
  }

  override onOpen(): void {
    // hosts that scope plugin styles to [data-plugin-id] (Slatebase) need the id on the modal, which is not inside our view
    this.modalEl.setAttribute('data-plugin-id', 'map-weaver');
    this.modalEl.addClass('mw-gantt-modal');
    this.titleEl.setText(t('gantt.title'));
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
    const wrap = this.contentEl.createDiv({ cls: 'mw-gantt' });
    const svg = drawGantt(this.contentEl.ownerDocument, rows, { col: this.col, collapsed: this.collapsed });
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
export function drawGantt(doc: Document, all: GanttRow[], opts: { col?: number; collapsed?: ReadonlySet<string> } = {}): SVGSVGElement {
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
    svg.append(el(doc, 'line', { class: 'mw-gantt-grid', x1: 0, y1: y + ROW, x2: NAME_W, y2: y + ROW }));
    if (r.summary) {
      const fold = el(doc, 'text', { class: 'mw-gantt-fold', x: 12 + r.depth * 16, y: y + ROW / 2 + 4, 'data-fold-id': r.id, role: 'button' }, collapsed.has(r.id) ? '▸' : '▾');
      svg.append(fold);
    }
    const name = el(doc, 'text', { class: `mw-gantt-td${r.summary ? ' is-summary' : ''}`, x: 26 + r.depth * 16, y: y + ROW / 2 + 4 }, clip(r.title, Math.floor((140 - r.depth * 16) / 7)));
    name.append(el(doc, 'title', {}, r.title));
    svg.append(name);
    svg.append(el(doc, 'text', { class: 'mw-gantt-td is-dim', x: 200, y: y + ROW / 2 + 4, 'text-anchor': 'middle' }, fmtDate.format(r.first)));
    svg.append(el(doc, 'text', { class: 'mw-gantt-td is-dim', x: 270, y: y + ROW / 2 + 4, 'text-anchor': 'middle' }, String(r.days)));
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
