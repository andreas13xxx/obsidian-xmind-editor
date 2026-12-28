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
  const r = anchor.getBoundingClientRect();
  // Position after content is added by the caller: place now, callers may call placePopover again.
  css(el, { left: `${r.left}px`, top: `${r.bottom + 2}px` });
  return { el, close };
}

export function reposition(el: HTMLElement, anchor: HTMLElement): void {
  const r = anchor.getBoundingClientRect();
  placeInViewport(el, r.left, r.bottom + 2);
}
