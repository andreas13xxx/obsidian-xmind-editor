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
  host.setAttribute('role', 'tablist');
  for (const s of sheets) {
    const tab = host.createDiv({ cls: 'mw-sheet-tab', text: s.title || t('sheet.newTitle', { n: sheets.indexOf(s) + 1 }), attr: { role: 'tab', 'aria-selected': String(s.id === activeId), tabindex: '0' } });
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
}
