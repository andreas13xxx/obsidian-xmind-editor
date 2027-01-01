// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { makeMovableResizable } from '../../src/features/modal-frame';
import { installDomHelpers } from '../mocks/obsidian';
import { ganttImageCss } from '../../src/features/gantt';

installDomHelpers();

function setup() {
  const modal = document.createElement('div');
  const title = document.createElement('div');
  document.body.append(modal);
  modal.append(title);
  modal.getBoundingClientRect = () => ({ left: 100, top: 80, width: 600, height: 400, right: 700, bottom: 480, x: 100, y: 80, toJSON: () => ({}) }) as DOMRect;
  makeMovableResizable(modal, title);
  return { modal, title };
}
const fire = (target: EventTarget, type: string, x: number, y: number): void => {
  target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }));
};

describe('makeMovableResizable', () => {
  it('moves the modal with its title bar and pins it on the first drag', () => {
    const { modal, title } = setup();
    expect(modal.classList.contains('is-floating')).toBe(false);
    fire(title, 'pointerdown', 200, 90);
    fire(window, 'pointermove', 250, 130);
    fire(window, 'pointerup', 250, 130);
    expect(modal.classList.contains('is-floating')).toBe(true);
    expect(modal.style.left).toBe('150px');
    expect(modal.style.top).toBe('120px');
  });

  it('resizes with the grip and keeps a minimum size', () => {
    const { modal } = setup();
    const grip = modal.querySelector('.mw-frame-grip') as HTMLElement;
    fire(grip, 'pointerdown', 700, 480);
    fire(window, 'pointermove', 740, 500);
    expect(modal.style.width).toBe('640px');
    expect(modal.style.height).toBe('420px');
    fire(window, 'pointermove', 0, 0);
    expect(modal.style.width).toBe('420px');
    expect(modal.style.height).toBe('260px');
    fire(window, 'pointerup', 0, 0);
  });

  it('stops following the pointer after it is released', () => {
    const { modal, title } = setup();
    fire(title, 'pointerdown', 200, 90);
    fire(window, 'pointerup', 200, 90);
    fire(window, 'pointermove', 400, 400);
    expect(modal.style.left).toBe('100px');
  });
});

describe('ganttImageCss', () => {
  it('writes the theme colours in, with no CSS variables left', () => {
    const css = ganttImageCss({ bg: '#fff', head: '#111', hover: '#222', border: '#333', borderHover: '#444', text: '#555', muted: '#666', font: 'Inter' });
    expect(css).toContain('.mw-gantt-head{fill:#111}');
    expect(css).toContain('font-family:Inter');
    expect(css).not.toContain('var(');
  });
});
