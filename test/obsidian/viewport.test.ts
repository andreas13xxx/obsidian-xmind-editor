import { describe, expect, it } from 'vitest';
import { MAX_SCALE, MIN_SCALE, Viewport } from '../../src/obsidian/viewport';

describe('Viewport', () => {
  it('converts between screen and sheet', () => {
    const v = new Viewport();
    v.x = 100;
    v.y = -50;
    v.scale = 2;
    expect(v.toSheet(20, 40)).toEqual({ x: 110, y: -30 });
    expect(v.toScreen(110, -30)).toEqual({ x: 20, y: 40 });
  });

  it('zoomAt keeps the point under the cursor fixed', () => {
    const v = new Viewport();
    v.x = 10;
    v.y = 20;
    const before = v.toSheet(300, 200);
    v.zoomAt(300, 200, 1.5);
    const after = v.toSheet(300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(v.scale).toBe(1.5);
  });

  it('clamps the scale', () => {
    const v = new Viewport();
    v.zoomAt(0, 0, 1000);
    expect(v.scale).toBe(MAX_SCALE);
    v.zoomAt(0, 0, 1e-9);
    expect(v.scale).toBe(MIN_SCALE);
  });

  it('pans in screen pixels', () => {
    const v = new Viewport();
    v.scale = 2;
    v.panBy(20, -10);
    expect(v.x).toBe(-10);
    expect(v.y).toBe(5);
  });

  it('fit centers the bounds and does not zoom in past 100%', () => {
    const v = new Viewport();
    v.fit({ x: -50, y: -25, width: 100, height: 50 }, 1000, 800);
    expect(v.scale).toBe(1);
    expect(v.toScreen(0, 0)).toEqual({ x: 500, y: 400 });
  });

  it('fit shrinks big maps into the canvas', () => {
    const v = new Viewport();
    v.fit({ x: 0, y: 0, width: 4000, height: 1000 }, 800, 600, 0);
    expect(v.scale).toBeCloseTo(0.2);
  });

  it('reveal moves minimally', () => {
    const v = new Viewport();
    v.reveal({ x: 10, y: 10, width: 20, height: 20 }, 500, 500);
    expect(v.x).toBe(10 - 24);
    v.reveal({ x: 700, y: 10, width: 100, height: 20 }, 500, 500, 24);
    expect(v.x).toBe(700 + 100 - 500 + 24);
  });

  it('formats a viewBox', () => {
    const v = new Viewport();
    v.scale = 2;
    expect(v.viewBox(400, 200)).toBe('0 0 200 100');
  });
});
