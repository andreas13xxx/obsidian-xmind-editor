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
const observers = new WeakMap<HTMLElement, ResizeObserver>();

export function renderSheetTabs(host: HTMLElement, sheets: readonly SheetTabInfo[], activeId: string, h: SheetTabsHandlers): void {
  observers.get(host)?.disconnect();
  // The bar is rebuilt on every selection: keep the scroll position, or the list jumps back and the active tab ends at the edge.
  const keepLeft = host.querySelector<HTMLElement>('.mw-sheet-tab-list')?.scrollLeft ?? 0;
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
  // the list has no width yet when a file opens: measure again whenever it is resized
  const ro = new ResizeObserver(update);
  ro.observe(list);
  ro.observe(host);
  observers.set(host, ro);
  for (const s of sheets) {
    const tab = list.createDiv({ cls: 'mw-sheet-tab', text: s.title || t('sheet.newTitle', { n: sheets.indexOf(s) + 1 }), attr: { role: 'tab', 'aria-selected': String(s.id === activeId), tabindex: '0' } });
    tab.toggleClass('is-active', s.id === activeId);
    let fired = false; // a long press already opened the menu: the release must not also select
    tab.addEventListener('click', () => {
      if (fired) {
        fired = false;
        return;
      }
      h.select(s.id);
    });
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        h.select(s.id);
      }
    });
    tab.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (fired) return; // the long press timer was first
      if (timer !== undefined) fired = true; // touch: the release must not select
      clear();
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
      fired = false;
      timer = window.setTimeout(() => {
        timer = undefined;
        fired = true;
        h.menu(s.id, clientX, clientY);
      }, LONG_PRESS_MS);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointermove', 'pointerleave'] as const) tab.addEventListener(ev, clear);
  }
  const add = host.createEl('button', { cls: 'mw-sheet-tab-add clickable-icon', attr: { type: 'button', 'aria-label': t('sheet.add'), title: t('sheet.add') } });
  setIcon(add, 'plus');
  add.addEventListener('click', () => h.add());
  window.requestAnimationFrame(() => {
    list.scrollLeft = keepLeft;
    const cur = list.querySelector<HTMLElement>('.is-active');
    if (cur) {
      const lr = list.getBoundingClientRect();
      const cr = cur.getBoundingClientRect();
      if (cr.left < lr.left) list.scrollLeft += cr.left - lr.left;
      else if (cr.right > lr.right) list.scrollLeft += cr.right - lr.right;
    }
    update();
  });
}
