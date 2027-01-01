import type { Viewport } from './viewport';

export type Hit =
  | { kind: 'topic'; id: string }
  | { kind: 'fold'; id: string }
  | { kind: 'indicator'; id: string; indicator: string }
  | { kind: 'relationship'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'zone-fold'; id: string }
  | { kind: 'zone-grip'; id: string }
  | { kind: 'boundary'; id: string; ownerId: string }
  | { kind: 'summary'; id: string }
  | { kind: 'legend' }
  | { kind: 'background' };

/** Maps a DOM event target to what the renderer drew there (data-* attributes of the render layer). */
export function hitFromTarget(target: EventTarget | null): Hit {
  const el = target instanceof Element ? target : null;
  if (!el) return { kind: 'background' };
  const fold = el.closest('[data-fold-id]');
  if (fold) return { kind: 'fold', id: fold.getAttribute('data-fold-id') ?? '' };
  const topic = el.closest('[data-topic-id]');
  const ind = el.closest('[data-indicator]');
  if (ind && topic) return { kind: 'indicator', id: topic.getAttribute('data-topic-id') ?? '', indicator: ind.getAttribute('data-indicator') ?? '' };
  if (topic) return { kind: 'topic', id: topic.getAttribute('data-topic-id') ?? '' };
  const rel = el.closest('[data-rel-id]');
  if (rel) return { kind: 'relationship', id: rel.getAttribute('data-rel-id') ?? '' };
  const zf = el.closest('[data-zone-fold]');
  if (zf) return { kind: 'zone-fold', id: zf.getAttribute('data-zone-fold') ?? '' };
  const zg = el.closest('[data-zone-grip]');
  if (zg) return { kind: 'zone-grip', id: zg.getAttribute('data-zone-grip') ?? '' };
  const z = el.closest('[data-zone-id]');
  if (z) return { kind: 'zone', id: z.getAttribute('data-zone-id') ?? '' };
  const b = el.closest('[data-boundary-id]');
  if (b) return { kind: 'boundary', id: b.getAttribute('data-boundary-id') ?? '', ownerId: b.getAttribute('data-owner-id') ?? '' };
  const s = el.closest('[data-summary-id]');
  if (s) return { kind: 'summary', id: s.getAttribute('data-summary-id') ?? '' };
  if (el.closest('.mw-legend')) return { kind: 'legend' };
  return { kind: 'background' };
}

export interface PointerMods {
  additive: boolean;
  range: boolean;
  alt: boolean;
}

export interface CanvasInputCallbacks {
  /** Pan/zoom changed (viewport already updated). */
  viewportChanged(): void;
  onClick(hit: Hit, mods: PointerMods): void;
  onDoubleClick(hit: Hit, clientX: number, clientY: number): void;
  onContextMenu(hit: Hit, clientX: number, clientY: number): void;
  /** Return true to let a drag that starts on this hit move a topic instead of panning. */
  canDrag(hit: Hit, pointerType: string): boolean;
  dragStart(hit: Hit): void;
  dragMove(dxPx: number, dyPx: number, clientX: number, clientY: number): void;
  dragEnd(clientX: number, clientY: number, mods: PointerMods): void;
  dragCancel(): void;
}

const MOVE_THRESHOLD = 5;
const TOUCH_MOVE_THRESHOLD = 9;
const LONG_PRESS_MS = 500;
const DOUBLE_MS = 350;

type Mode = 'idle' | 'pending' | 'pan' | 'drag' | 'pinch' | 'consumed';

/**
 * Pointer, wheel and touch handling of the canvas: pan (drag background, wheel, trackpad), zoom
 * (Mod+wheel, trackpad pinch, two-finger pinch), click / double click, long press = context menu,
 * and the drag gesture of topics. Everything it knows about the map goes through callbacks.
 */
export class CanvasInput {
  private pointers = new Map<number, { x: number; y: number }>();
  private mode: Mode = 'idle';
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private startHit: Hit = { kind: 'background' };
  private pointerType = 'mouse';
  private longPress: number | undefined;
  private suppressContextUntil = 0;
  private lastClick: { time: number; key: string } | undefined;
  private pinchDist = 0;
  private cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLElement,
    private readonly viewport: Viewport,
    private readonly cb: CanvasInputCallbacks,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void => {
      canvas.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => canvas.removeEventListener(type, fn as EventListener, opts));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.cancel(e));
    on('wheel', (e) => this.wheel(e), { passive: false });
    on('contextmenu', (e) => this.contextMenu(e));
  }

  destroy(): void {
    this.clearLongPress();
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  /** Abort a running topic drag (e.g. Escape). */
  abort(): void {
    if (this.mode === 'drag') this.cb.dragCancel();
    this.mode = this.pointers.size ? 'consumed' : 'idle';
    this.clearLongPress();
  }

  private mods(e: PointerEvent | MouseEvent): PointerMods {
    return { additive: !!(e.ctrlKey || e.metaKey), range: !!e.shiftKey, alt: !!e.altKey };
  }

  private clearLongPress(): void {
    if (this.longPress !== undefined) {
      window.clearTimeout(this.longPress);
      this.longPress = undefined;
    }
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Let inputs / the inline editor inside the canvas keep their pointer behavior.
    if ((e.target as Element).closest?.('.mw-inline-editor, button, input, textarea')) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture is an optimization (keeps receiving moves outside the canvas); not available in every environment
    }
    if (this.pointers.size === 2) {
      this.clearLongPress();
      if (this.mode === 'drag') this.cb.dragCancel();
      this.mode = 'pinch';
      this.pinchDist = this.pinchDistance();
      return;
    }
    if (this.pointers.size > 2) return;
    this.pointerType = e.pointerType;
    this.startX = this.lastX = e.clientX;
    this.startY = this.lastY = e.clientY;
    this.startHit = hitFromTarget(e.target);
    this.mode = 'pending';
    this.clearLongPress();
    if (e.pointerType !== 'mouse') {
      const hit = this.startHit;
      const x = e.clientX;
      const y = e.clientY;
      this.longPress = window.setTimeout(() => {
        this.longPress = undefined;
        if (this.mode !== 'pending') return;
        this.mode = 'consumed';
        this.suppressContextUntil = Date.now() + 800;
        this.cb.onContextMenu(hit, x, y);
      }, LONG_PRESS_MS);
    }
  }

  private move(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const prevX = p.x;
    const prevY = p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.mode === 'pinch' && this.pointers.size === 2) {
      const d = this.pinchDistance();
      const mid = this.pinchMid();
      const r = this.canvas.getBoundingClientRect();
      if (this.pinchDist > 0 && d > 0) this.viewport.zoomAt(mid.x - r.left, mid.y - r.top, d / this.pinchDist);
      this.pinchDist = d;
      // Two fingers moving together pan: apply this pointer's half of the movement.
      this.viewport.panBy((e.clientX - prevX) / 2, (e.clientY - prevY) / 2);
      this.cb.viewportChanged();
      return;
    }
    if (this.pointers.size !== 1) return;
    if (this.mode === 'pending') {
      const limit = this.pointerType === 'mouse' ? MOVE_THRESHOLD : TOUCH_MOVE_THRESHOLD;
      if (Math.hypot(e.clientX - this.startX, e.clientY - this.startY) < limit) return;
      this.clearLongPress();
      if (this.cb.canDrag(this.startHit, this.pointerType)) {
        this.mode = 'drag';
        this.cb.dragStart(this.startHit);
      } else this.mode = 'pan';
    }
    if (this.mode === 'pan') {
      this.viewport.panBy(e.clientX - this.lastX, e.clientY - this.lastY);
      this.cb.viewportChanged();
    } else if (this.mode === 'drag') {
      this.cb.dragMove(e.clientX - this.startX, e.clientY - this.startY, e.clientX, e.clientY);
    }
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.delete(e.pointerId)) return;
    this.clearLongPress();
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    const mode = this.mode;
    if (this.pointers.size > 0) {
      // one finger of a pinch lifted: the other one must not start a click or a pan
      this.mode = 'consumed';
      return;
    }
    this.mode = 'idle';
    if (mode === 'drag') this.cb.dragEnd(e.clientX, e.clientY, this.mods(e));
    else if (mode === 'pending') this.click(e);
  }

  private click(e: PointerEvent): void {
    const hit = this.startHit;
    const key = hit.kind === 'background' ? 'bg' : `${hit.kind}:${'id' in hit ? hit.id : ''}`;
    const now = Date.now();
    if (this.lastClick && now - this.lastClick.time < DOUBLE_MS && this.lastClick.key === key) {
      this.lastClick = undefined;
      this.cb.onDoubleClick(hit, e.clientX, e.clientY);
      return;
    }
    this.lastClick = { time: now, key };
    this.cb.onClick(hit, this.mods(e));
  }

  private cancel(e: PointerEvent): void {
    if (!this.pointers.delete(e.pointerId)) return;
    this.clearLongPress();
    if (this.mode === 'drag') this.cb.dragCancel();
    this.mode = this.pointers.size ? 'consumed' : 'idle';
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) {
      // Mod+wheel and trackpad pinch (browsers report pinch as ctrl+wheel).
      const r = this.canvas.getBoundingClientRect();
      this.viewport.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * 0.01));
    } else if (e.shiftKey && dx === 0) this.viewport.panBy(-dy, 0);
    else this.viewport.panBy(-dx, -dy);
    this.cb.viewportChanged();
  }

  private contextMenu(e: MouseEvent): void {
    e.preventDefault();
    if (Date.now() < this.suppressContextUntil) return; // already shown by long press
    if ((e.target as Element).closest?.('.mw-inline-editor')) return;
    this.cb.onContextMenu(hitFromTarget(e.target), e.clientX, e.clientY);
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private pinchMid(): { x: number; y: number } {
    const [a, b] = [...this.pointers.values()];
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 0, y: 0 };
  }
}
