import { setIcon } from 'obsidian';
import { t } from '../i18n';

export interface SheetTabInfo {
  id: string;
  title: string;
}

export interface SheetTabsHandlers {
  select(id: string): void;
  add(): void;
  /** Right click or long press on a tab. */
  menu(id: string, clientX: number, clientY: number): void;
}

const LONG_PRESS_MS = 500;

/** Bottom tab strip of the sheets. Redrawn as a whole whenever sheets change (few elements). */
export function renderSheetTabs(host: HTMLElement, sheets: readonly SheetTabInfo[], activeId: string, h: SheetTabsHandlers): void {
  host.empty();
  const prev = host.createEl('button', { cls: 'mw-sheet-tab-nav clickable-icon', attr: { type: 'button', 'aria-label': t('sheet.scrollLeft'), title: t('sheet.scrollLeft') } });
  setIcon(prev, 'chevron-left');
  // Only the list scrolls; the arrows and the plus button stay in view however many sheets there are.
  const list = host.createDiv({ cls: 'mw-sheet-tab-list', attr: { role: 'tablist' } });
  const next = host.createEl('button', { cls: 'mw-sheet-tab-nav clickable-icon', attr: { type: 'button', 'aria-label': t('sheet.scrollRight'), title: t('sheet.scrollRight') } });
  setIcon(next, 'chevron-right');
  const step = (dir: number): void => list.scrollBy({ left: dir * Math.max(120, list.clientWidth * 0.8), behavior: 'smooth' });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  const update = (): void => {
    const overflow = list.scrollWidth > list.clientWidth + 1;
    prev.toggleClass('is-hidden', !overflow);
    next.toggleClass('is-hidden', !overflow);
    prev.toggleClass('is-disabled', list.scrollLeft <= 0);
    next.toggleClass('is-disabled', list.scrollLeft + list.clientWidth >= list.scrollWidth - 1);
  };
  list.addEventListener('scroll', update, { passive: true });
  for (const s of sheets) {
    const tab = list.createDiv({ cls: 'mw-sheet-tab', text: s.title || t('sheet.newTitle', { n: sheets.indexOf(s) + 1 }), attr: { role: 'tab', 'aria-selected': String(s.id === activeId), tabindex: '0' } });
    tab.toggleClass('is-active', s.id === activeId);
    tab.addEventListener('click', () => h.select(s.id));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        h.select(s.id);
      }
    });
    tab.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      h.menu(s.id, e.clientX, e.clientY);
    });
    // Long press on touch screens (contextmenu is not fired on iOS).
    let timer: number | undefined;
    const clear = (): void => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    tab.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const { clientX, clientY } = e;
      timer = window.setTimeout(() => {
        timer = undefined;
        h.menu(s.id, clientX, clientY);
      }, LONG_PRESS_MS);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointermove', 'pointerleave'] as const) tab.addEventListener(ev, clear);
  }
  const add = host.createEl('button', { cls: 'mw-sheet-tab-add clickable-icon', attr: { type: 'button', 'aria-label': t('sheet.add'), title: t('sheet.add') } });
  setIcon(add, 'plus');
  add.addEventListener('click', () => h.add());
  window.requestAnimationFrame(() => {
    const cur = list.querySelector<HTMLElement>('.is-active');
    if (cur) {
      if (cur.offsetLeft < list.scrollLeft) list.scrollLeft = cur.offsetLeft;
      else if (cur.offsetLeft + cur.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = cur.offsetLeft + cur.offsetWidth - list.clientWidth;
    }
    update();
  });
}
