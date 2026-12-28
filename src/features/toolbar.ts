import { setIcon } from 'obsidian';

export type ToolbarItem =
  | { id: string; icon: string; label: string; onClick(button: HTMLElement, ev: MouseEvent): void }
  | { sep: true }
  | { spacer: true };

export interface ToolbarHandle {
  el: HTMLElement;
  setDisabled(id: string, disabled: boolean): void;
  setPressed(id: string, pressed: boolean): void;
  button(id: string): HTMLElement | undefined;
}

/**
 * Top toolbar. Plain buttons with Obsidian icons (`clickable-icon` is touch sized on mobile).
 * Every action is a visible button; nothing depends on hover.
 */
export function buildToolbar(parent: HTMLElement, items: readonly ToolbarItem[]): ToolbarHandle {
  const el = parent.createDiv({ cls: 'mw-toolbar', attr: { role: 'toolbar' } });
  const buttons = new Map<string, HTMLElement>();
  for (const it of items) {
    if ('sep' in it) el.createDiv({ cls: 'mw-toolbar-sep' });
    else if ('spacer' in it) el.createDiv({ cls: 'mw-toolbar-spacer' });
    else {
      const b = el.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': it.label, title: it.label } });
      setIcon(b, it.icon);
      b.addEventListener('click', (ev) => it.onClick(b, ev));
      // Keep keyboard focus on the map when clicking a toolbar button.
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      buttons.set(it.id, b);
    }
  }
  return {
    el,
    button: (id) => buttons.get(id),
    setDisabled(id, disabled) {
      const b = buttons.get(id);
      if (!b) return;
      b.toggleClass('is-disabled', disabled);
      b.setAttribute('aria-disabled', String(disabled));
    },
    setPressed(id, pressed) {
      const b = buttons.get(id);
      if (!b) return;
      b.toggleClass('is-active', pressed);
      b.setAttribute('aria-pressed', String(pressed));
    },
  };
}
