export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

/**
 * Pan/zoom state in sheet coordinates. (x, y) is the sheet point at the top-left corner of the
 * canvas, `scale` is screen px per sheet unit. Pure math, applied by the view as an SVG viewBox.
 */
export class Viewport {
  x = 0;
  y = 0;
  scale = 1;

  clampScale(s: number): number {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
  }

  /** Canvas pixel -> sheet point. */
  toSheet(px: number, py: number): { x: number; y: number } {
    return { x: this.x + px / this.scale, y: this.y + py / this.scale };
  }

  /** Sheet point -> canvas pixel. */
  toScreen(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.x) * this.scale, y: (sy - this.y) * this.scale };
  }

  panBy(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.scale;
    this.y -= dyPx / this.scale;
  }

  /** Multiplies the scale, keeping the sheet point under the canvas pixel (px, py) fixed. */
  zoomAt(px: number, py: number, factor: number): void {
    this.setScaleAt(px, py, this.scale * factor);
  }

  setScaleAt(px: number, py: number, scale: number): void {
    const next = this.clampScale(scale);
    const p = this.toSheet(px, py);
    this.scale = next;
    this.x = p.x - px / next;
    this.y = p.y - py / next;
  }

  /** Fits `bounds` (plus padding) into a canvas of the given size, centered. Does not zoom in past 100%. */
  fit(bounds: Box, width: number, height: number, padding = 40, maxScale = 1): void {
    if (width <= 0 || height <= 0) return;
    const w = Math.max(1, bounds.width + padding * 2);
    const h = Math.max(1, bounds.height + padding * 2);
    this.scale = this.clampScale(Math.min(width / w, height / h, maxScale));
    this.x = bounds.x + bounds.width / 2 - width / this.scale / 2;
    this.y = bounds.y + bounds.height / 2 - height / this.scale / 2;
  }

  /** Moves the viewport so the given sheet rect is fully visible, panning as little as possible. */
  reveal(rect: Box, width: number, height: number, margin = 24): void {
    const vw = width / this.scale;
    const vh = height / this.scale;
    const m = margin / this.scale;
    if (rect.x < this.x + m) this.x = rect.x - m;
    else if (rect.x + rect.width > this.x + vw - m) this.x = rect.x + rect.width - vw + m;
    if (rect.y < this.y + m) this.y = rect.y - m;
    else if (rect.y + rect.height > this.y + vh - m) this.y = rect.y + rect.height - vh + m;
  }

  viewBox(width: number, height: number): string {
    return `${this.x} ${this.y} ${width / this.scale} ${height / this.scale}`;
  }
}
