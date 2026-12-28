import { t } from '../i18n';
import type { StringKey } from '../i18n';
import { openPopover, reposition } from './dom';

/** XMind property names used by the quick style menu. null removes the property. */
export type StylePatch = Record<string, string | null>;

const COLORS = ['#000000', '#495057', '#868e96', '#e5484d', '#f08c00', '#f5c400', '#2f9e44', '#1c7ed6', '#7048e8', '#d6336c', '#ffffff', '#ffe3e3', '#fff3bf', '#d3f9d8', '#d0ebff', '#e5dbff'];

const SHAPES: readonly { value: string; label: StringKey }[] = [
  { value: 'rect', label: 'style.shape.rect' },
  { value: 'roundedRect', label: 'style.shape.roundedRect' },
  { value: 'ellipse', label: 'style.shape.ellipse' },
  { value: 'diamond', label: 'style.shape.diamond' },
  { value: 'underline', label: 'style.shape.underline' },
  { value: 'none', label: 'style.shape.none' },
];

export interface StyleMenuOptions {
  anchor: HTMLElement;
  /** Style properties of the primary selected topic, to toggle bold/italic correctly. */
  current: Record<string, string>;
  apply(patch: StylePatch): void;
}

/** Quick style popover: bold, italic, strikethrough, colors, shape. */
export function openStyleMenu(o: StyleMenuOptions): () => void {
  const { el, close } = openPopover(o.anchor, 'mw-style-menu');
  const toggle = (label: StringKey, prop: string, on: string, isOn: boolean): void => {
    const b = el.createEl('button', { text: t(label), attr: { type: 'button', 'aria-pressed': String(isOn) } });
    b.style.marginRight = '4px';
    if (isOn) b.addClass('mod-cta');
    b.addEventListener('click', () => {
      o.apply({ [prop]: isOn ? null : on });
      close();
    });
  };
  const cur = o.current;
  toggle('style.bold', 'fo:font-weight', 'bold', cur['fo:font-weight'] === 'bold' || cur['fo:font-weight'] === '700');
  toggle('style.italic', 'fo:font-style', 'italic', cur['fo:font-style'] === 'italic');
  toggle('style.strike', 'fo:text-decoration', 'line-through', (cur['fo:text-decoration'] ?? '').includes('line-through'));

  const swatches = (label: StringKey, prop: string): void => {
    el.createDiv({ text: t(label), cls: 'mw-panel-title' }).style.marginTop = '8px';
    const row = el.createDiv();
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(8, 24px)';
    row.style.gap = '4px';
    for (const c of COLORS) {
      const b = row.createEl('button', { attr: { type: 'button', 'aria-label': c } });
      b.style.width = '24px';
      b.style.height = '24px';
      b.style.padding = '0';
      b.style.background = c;
      b.style.border = '1px solid var(--background-modifier-border)';
      b.addEventListener('click', () => {
        o.apply({ [prop]: c });
        close();
      });
    }
    const reset = row.createEl('button', { text: '×', attr: { type: 'button', 'aria-label': t('style.reset') } });
    reset.addEventListener('click', () => {
      o.apply({ [prop]: null });
      close();
    });
  };
  swatches('style.textColor', 'fo:color');
  swatches('style.fillColor', 'svg:fill');
  swatches('style.lineColor', 'line-color');

  el.createDiv({ text: t('style.shape'), cls: 'mw-panel-title' }).style.marginTop = '8px';
  const shapes = el.createDiv();
  for (const s of SHAPES) {
    const b = shapes.createEl('button', { text: t(s.label), attr: { type: 'button' } });
    b.style.margin = '2px';
    b.addEventListener('click', () => {
      o.apply({ 'shape-class': `org.xmind.topicShape.${s.value}` });
      close();
    });
  }
  reposition(el, o.anchor);
  return close;
}
