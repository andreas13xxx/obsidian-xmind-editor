/** Sets dynamic CSS properties (positions, sizes). Plain `style`, so it also works outside Obsidian. */
export function css(el: HTMLElement | SVGElement, props: Record<string, string>): void {
  for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v);
}

/** Moves a floating element to (left, top) in viewport coordinates, keeping it inside the window. */
export function placeInViewport(el: HTMLElement, left: number, top: number): void {
  const win = el.ownerDocument.defaultView;
  const maxL = (win?.innerWidth ?? 1024) - el.offsetWidth - 4;
  const maxT = (win?.innerHeight ?? 768) - el.offsetHeight - 4;
  css(el, { left: `${Math.max(4, Math.min(left, maxL))}px`, top: `${Math.max(4, Math.min(top, maxT))}px` });
}

/**
 * Lets the user drag `el` by `handle`. Works for `position: fixed` and `position: absolute`
 * elements; the new place is kept inside the offset parent (or the window for fixed ones).
 * Returns true through `moved()` once the user has dragged it, so callers stop auto-placing it.
 */
export function makeDraggable(el: HTMLElement, handle: HTMLElement): { moved: () => boolean } {
  let wasMoved = false;
  handle.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, select, [role="button"], [role="tab"]')) return;
    const win = el.ownerDocument.defaultView;
    const fixed = win?.getComputedStyle(el).position === 'fixed';
    const box = fixed ? { left: 0, top: 0, width: win?.innerWidth ?? 1024, height: win?.innerHeight ?? 768 } : (el.offsetParent ?? el.parentElement)?.getBoundingClientRect() ?? { left: 0, top: 0, width: 1024, height: 768 };
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent): void => {
      if (Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) > 3) wasMoved = true;
      if (!wasMoved) return;
      const l = Math.max(0, Math.min(ev.clientX - dx - box.left, box.width - el.offsetWidth));
      const t = Math.max(0, Math.min(ev.clientY - dy - box.top, box.height - el.offsetHeight));
      css(el, { left: `${l}px`, top: `${t}px`, right: 'auto', bottom: 'auto', transform: 'none' });
    };
    const up = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
    e.preventDefault();
  });
  handle.classList.add('mw-drag-handle');
  return { moved: () => wasMoved };
}

/**
 * Popover next to `anchor`; closes on outside press, Escape, or when `close()` is called.
 * Returns the content element and the close function.
 */
export function openPopover(anchor: HTMLElement, cls = ''): { el: HTMLElement; close: () => void } {
  const doc = anchor.ownerDocument;
  const el = doc.body.createDiv({ cls: `mw-popover menu ${cls}`.trim() });
  css(el, { position: 'fixed', 'z-index': 'var(--layer-popover, 40)', padding: 'var(--size-4-2)' });
  const onDown = (e: Event): void => {
    if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  function close(): void {
    doc.removeEventListener('pointerdown', onDown, true);
    doc.removeEventListener('keydown', onKey, true);
    el.remove();
  }
  doc.addEventListener('pointerdown', onDown, true);
  doc.addEventListener('keydown', onKey, true);
  const grip = el.createDiv({ cls: 'mw-popover-grip', attr: { 'aria-hidden': 'true' } });
  popoverDrag.set(el, makeDraggable(el, grip));
  const r = anchor.getBoundingClientRect();
  // Position after content is added by the caller: place now, callers may call placePopover again.
  css(el, { left: `${r.left}px`, top: `${r.bottom + 2}px` });
  return { el, close };
}

const popoverDrag = new WeakMap<HTMLElement, { moved: () => boolean }>();

export function reposition(el: HTMLElement, anchor: HTMLElement): void {
  if (popoverDrag.get(el)?.moved()) return;
  const r = anchor.getBoundingClientRect();
  placeInViewport(el, r.left, r.bottom + 2);
}
