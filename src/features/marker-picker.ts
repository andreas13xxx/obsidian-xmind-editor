import { markerIcon } from '../obsidian/deps';
import type { Icon } from '../obsidian/deps';
import { t } from '../i18n';
import { openPopover, reposition } from './dom';

export interface MarkerGroup {
  id: string;
  ids: string[];
}

const nums = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

/** XMind marker ids offered in the picker (the first two groups are exclusive: one value per topic). */
export const MARKER_GROUPS: readonly MarkerGroup[] = [
  { id: 'priority', ids: nums('priority-', 7) },
  { id: 'task', ids: ['task-start', 'task-oct', 'task-quarter', 'task-3oct', 'task-half', 'task-5oct', 'task-3quar', 'task-7oct', 'task-done'] },
  { id: 'smiley', ids: ['smiley-smile', 'smiley-laugh', 'smiley-angry', 'smiley-cry', 'smiley-surprise', 'smiley-boring'] },
  { id: 'flag', ids: ['flag-red', 'flag-orange', 'flag-yellow', 'flag-green', 'flag-blue', 'flag-purple', 'flag-gray'] },
  { id: 'star', ids: ['star-red', 'star-orange', 'star-yellow', 'star-green', 'star-blue', 'star-purple', 'star-gray'] },
  { id: 'symbol', ids: ['symbol-plus', 'symbol-minus', 'symbol-question', 'symbol-exclam', 'symbol-info', 'symbol-wrong', 'symbol-right'] },
];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 16x16 marker icon as a standalone <svg> (render layer only exposes the icon data). */
export function iconSvg(doc: Document, icon: Icon, size = 20): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  for (const s of icon.shapes) {
    const e = doc.createElementNS(SVG_NS, s.t);
    for (const [k, v] of Object.entries(s.a)) e.setAttribute(k, String(v));
    if (s.t === 'text') {
      if (!e.getAttribute('fill')) e.setAttribute('fill', '#fff');
      e.textContent = s.text ?? '';
    }
    svg.appendChild(e);
  }
  return svg;
}

export interface MarkerPickerOptions {
  anchor: HTMLElement;
  /** Marker ids on the current selection (highlighted). */
  active: ReadonlySet<string>;
  onToggle(markerId: string): void;
  onClearAll(): void;
}

/** Grid popover of markers. Stays open so several markers can be set; closes with Esc or an outside press. */
export function openMarkerPicker(o: MarkerPickerOptions): () => void {
  const { el, close } = openPopover(o.anchor, 'mw-marker-picker');
  const doc = el.ownerDocument;
  el.style.maxWidth = '280px';
  el.style.maxHeight = '60vh';
  el.style.overflowY = 'auto';
  for (const g of MARKER_GROUPS) {
    const row = el.createDiv({ cls: 'mw-marker-row' });
    row.style.display = 'flex';
    row.style.flexWrap = 'wrap';
    row.style.gap = '2px';
    row.style.marginBottom = '4px';
    for (const id of g.ids) {
      const b = row.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': id, 'aria-pressed': String(o.active.has(id)) } });
      b.style.width = '32px';
      b.style.height = '32px';
      if (o.active.has(id)) b.addClass('is-active');
      b.appendChild(iconSvg(doc, markerIcon(id)));
      b.addEventListener('click', () => {
        o.onToggle(id);
        close();
      });
    }
  }
  const clear = el.createEl('button', { text: t('menu.removeMarkers'), attr: { type: 'button' } });
  clear.addEventListener('click', () => {
    o.onClearAll();
    close();
  });
  reposition(el, o.anchor);
  return close;
}
