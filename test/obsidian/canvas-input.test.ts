// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { CanvasInput, hitFromTarget } from '../../src/obsidian/canvas-input';
import type { CanvasInputCallbacks } from '../../src/obsidian/canvas-input';
import { Viewport } from '../../src/obsidian/viewport';

function fixture(): { svg: SVGSVGElement; topic: Element; fold: Element; ind: Element } {
  const host = document.createElement('div');
  host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
    <g class="mw-topic" data-topic-id="t1"><rect/><g class="mw-fold" data-fold-id="t1"><circle/></g><g data-indicator="note"><path/></g></g>
    <g class="mw-relationship" data-rel-id="r1"><path/></g>
    <g class="mw-boundary" data-boundary-id="b1" data-owner-id="t1"><rect/></g>
    <path class="mw-summary" data-summary-id="s1"/></svg>`;
  const svg = host.querySelector('svg')!;
  return { svg, topic: svg.querySelector('rect')!, fold: svg.querySelector('circle')!, ind: svg.querySelector('path')! };
}

describe('hitFromTarget', () => {
  it('maps render data attributes to hits', () => {
    const f = fixture();
    expect(hitFromTarget(f.topic)).toEqual({ kind: 'topic', id: 't1' });
    expect(hitFromTarget(f.fold)).toEqual({ kind: 'fold', id: 't1' });
    expect(hitFromTarget(f.ind)).toEqual({ kind: 'indicator', id: 't1', indicator: 'note' });
    expect(hitFromTarget(f.svg.querySelector('.mw-relationship path'))).toEqual({ kind: 'relationship', id: 'r1' });
    expect(hitFromTarget(f.svg.querySelector('.mw-boundary rect'))).toEqual({ kind: 'boundary', id: 'b1', ownerId: 't1' });
    expect(hitFromTarget(f.svg.querySelector('.mw-summary'))).toEqual({ kind: 'summary', id: 's1' });
    expect(hitFromTarget(f.svg)).toEqual({ kind: 'background' });
    expect(hitFromTarget(null)).toEqual({ kind: 'background' });
  });
});

function pe(type: string, init: Record<string, unknown>): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0, ...init });
  return e;
}

describe('CanvasInput', () => {
  function setup(over: Partial<CanvasInputCallbacks> = {}) {
    const canvas = document.createElement('div');
    document.body.appendChild(canvas);
    const vp = new Viewport();
    const cb: CanvasInputCallbacks = {
      viewportChanged: vi.fn(),
      onClick: vi.fn(),
      onDoubleClick: vi.fn(),
      onContextMenu: vi.fn(),
      canDrag: vi.fn(() => false),
      dragStart: vi.fn(),
      dragMove: vi.fn(),
      dragEnd: vi.fn(),
      dragCancel: vi.fn(),
      ...over,
    };
    const input = new CanvasInput(canvas, vp, cb);
    return { canvas, vp, cb, input };
  }

  it('click on the background', () => {
    const { canvas, cb } = setup();
    canvas.dispatchEvent(pe('pointerdown', { clientX: 5, clientY: 5 }));
    canvas.dispatchEvent(pe('pointerup', { clientX: 5, clientY: 5 }));
    expect(cb.onClick).toHaveBeenCalledWith({ kind: 'background' }, { additive: false, range: false, alt: false });
  });

  it('dragging the background pans', () => {
    const { canvas, vp, cb } = setup();
    canvas.dispatchEvent(pe('pointerdown', { clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(pe('pointermove', { clientX: 30, clientY: 10 }));
    canvas.dispatchEvent(pe('pointerup', { clientX: 30, clientY: 10 }));
    expect(vp.x).toBe(-30);
    expect(vp.y).toBe(-10);
    expect(cb.onClick).not.toHaveBeenCalled();
  });

  it('dragging a draggable topic starts a drag instead', () => {
    const f = fixture();
    const { canvas, cb } = setup({ canDrag: vi.fn(() => true) });
    canvas.appendChild(f.svg);
    f.topic.dispatchEvent(pe('pointerdown', { clientX: 0, clientY: 0 }));
    f.topic.dispatchEvent(pe('pointermove', { clientX: 20, clientY: 0 }));
    f.topic.dispatchEvent(pe('pointerup', { clientX: 20, clientY: 0 }));
    expect(cb.dragStart).toHaveBeenCalled();
    expect(cb.dragMove).toHaveBeenCalledWith(20, 0, 20, 0);
    expect(cb.dragEnd).toHaveBeenCalled();
  });

  it('Mod+wheel zooms, plain wheel pans', () => {
    const { canvas, vp } = setup();
    canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -100, deltaX: 0, deltaMode: 0, ctrlKey: true, clientX: 0, clientY: 0 }));
    expect(vp.scale).toBeGreaterThan(1);
    const s = vp.scale;
    canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: 40, deltaX: 0, deltaMode: 0, clientX: 0, clientY: 0 }));
    expect(vp.scale).toBe(s);
    expect(vp.y).toBeGreaterThan(0);
  });

  it('touch long press opens the context menu', () => {
    vi.useFakeTimers();
    try {
      const { canvas, cb } = setup();
      canvas.dispatchEvent(pe('pointerdown', { pointerType: 'touch', clientX: 3, clientY: 4 }));
      vi.advanceTimersByTime(600);
      expect(cb.onContextMenu).toHaveBeenCalledWith({ kind: 'background' }, 3, 4);
      canvas.dispatchEvent(pe('pointerup', { pointerType: 'touch' }));
      expect(cb.onClick).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('two fingers pinch-zoom', () => {
    const { canvas, vp } = setup();
    canvas.dispatchEvent(pe('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 }));
    canvas.dispatchEvent(pe('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 100 }));
    canvas.dispatchEvent(pe('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 100 }));
    expect(vp.scale).toBeGreaterThan(1.5);
  });
});
