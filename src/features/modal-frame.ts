/**
 * Lets a modal be moved by its title bar and resized by a handle in its bottom-right corner. The first move or resize
 * takes the modal out of the host's centring (fixed position, explicit size); after that it stays where the user put it.
 * Both are kept inside the window.
 */
export function makeMovableResizable(modalEl: HTMLElement, handleEl: HTMLElement, opts: { minWidth?: number; minHeight?: number } = {}): void {
  const minW = opts.minWidth ?? 420;
  const minH = opts.minHeight ?? 260;
  handleEl.addClass('mw-frame-handle');
  const grip = modalEl.createDiv({ cls: 'mw-frame-grip', attr: { 'aria-hidden': 'true' } });

  /** Pin the modal to its current box so that it can be moved and sized freely. */
  const detach = (): void => {
    if (modalEl.classList.contains('is-floating')) return;
    const r = modalEl.getBoundingClientRect();
    modalEl.addClass('is-floating');
    modalEl.setCssProps({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };

  const track = (start: PointerEvent, onMove: (dx: number, dy: number, r: DOMRect) => void): void => {
    start.preventDefault();
    detach();
    const origin = modalEl.getBoundingClientRect();
    const win = modalEl.ownerDocument.defaultView ?? window;
    const move = (e: PointerEvent): void => onMove(e.clientX - start.clientX, e.clientY - start.clientY, origin);
    const end = (): void => {
      win.removeEventListener('pointermove', move);
      win.removeEventListener('pointerup', end);
      win.removeEventListener('pointercancel', end);
    };
    win.addEventListener('pointermove', move);
    win.addEventListener('pointerup', end);
    win.addEventListener('pointercancel', end);
  };

  handleEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target as Element | null)?.closest('button, input, select, a')) return;
    track(e, (dx, dy, r) => {
      const win = modalEl.ownerDocument.defaultView ?? window;
      const left = Math.max(0, Math.min(win.innerWidth - 80, r.left + dx));
      const top = Math.max(0, Math.min(win.innerHeight - 40, r.top + dy));
      modalEl.setCssProps({ left: `${left}px`, top: `${top}px` });
    });
  });

  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    track(e, (dx, dy, r) => {
      const win = modalEl.ownerDocument.defaultView ?? window;
      const width = Math.max(minW, Math.min(win.innerWidth - r.left, r.width + dx));
      const height = Math.max(minH, Math.min(win.innerHeight - r.top, r.height + dy));
      modalEl.setCssProps({ width: `${width}px`, height: `${height}px` });
    });
  });
}
