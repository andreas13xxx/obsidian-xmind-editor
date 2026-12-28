import { setIcon } from 'obsidian';
import { t } from '../i18n';
import type { BrainstormSession, BrainstormSummary } from '../obsidian/deps';
import { css } from './dom';

export interface BrainstormUiOptions {
  /** Positioned element the overlay is added to (the canvas). */
  host: HTMLElement;
  session: BrainstormSession;
  targetTitle: string;
  /** Called after each new idea so the view can relayout and reveal it. */
  onIdea(topicId: string): void;
  /** Called once when the session ended (time, user, or close()). The overlay is already removed. */
  onEnd(summary: BrainstormSummary): void;
}

export interface BrainstormUiHandle {
  close(): void;
}

const RING_R = 26;
const RING_C = 2 * Math.PI * RING_R;
const SVG_NS = 'http://www.w3.org/2000/svg';

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Brainstorm overlay: big input, timer ring, idea count, last ideas. The map stays visible above it
 * and grows with every idea. Keys are interpreted by BrainstormSession.handleKey.
 */
export function openBrainstormUi(o: BrainstormUiOptions): BrainstormUiHandle {
  const { session } = o;
  const root = o.host.createDiv({ cls: 'mw-brainstorm' });
  css(root, { position: 'absolute', left: '0', right: '0', bottom: '0', 'max-height': '55%', 'z-index': '20', 'box-shadow': 'var(--shadow-s)' });
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', t('toolbar.brainstorm'));

  const header = root.createDiv({ cls: 'mw-brainstorm-header' });
  const left = header.createDiv();
  css(left, { display: 'flex', 'align-items': 'center', gap: 'var(--size-4-3)' });
  const ring = document.createElementNS(SVG_NS, 'svg');
  ring.setAttribute('viewBox', '0 0 64 64');
  ring.setAttribute('width', '56');
  ring.setAttribute('height', '56');
  const track = document.createElementNS(SVG_NS, 'circle');
  const arc = document.createElementNS(SVG_NS, 'circle');
  for (const c of [track, arc]) {
    c.setAttribute('cx', '32');
    c.setAttribute('cy', '32');
    c.setAttribute('r', String(RING_R));
    c.setAttribute('fill', 'none');
    c.setAttribute('stroke-width', '5');
  }
  track.setAttribute('stroke', 'var(--background-modifier-border)');
  arc.setAttribute('stroke', 'var(--interactive-accent)');
  arc.setAttribute('stroke-linecap', 'round');
  arc.setAttribute('stroke-dasharray', String(RING_C));
  arc.setAttribute('transform', 'rotate(-90 32 32)');
  ring.append(track, arc);
  left.appendChild(ring);
  const info = left.createDiv();
  const timer = info.createDiv({ cls: 'mw-brainstorm-timer' });
  const count = info.createDiv({ cls: 'mw-status' });
  css(count, { padding: '0', 'text-align': 'left' });

  const buttons = header.createDiv();
  css(buttons, { display: 'flex', gap: 'var(--size-2-3)' });
  const btn = (label: string, icon: string): HTMLButtonElement => {
    const b = buttons.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': label } });
    setIcon(b, icon);
    return b;
  };
  const pauseBtn = btn(t('brainstorm.pause'), 'pause');
  const moreBtn = buttons.createEl('button', { text: t('brainstorm.moreTime'), attr: { type: 'button' } });
  const endBtn = btn(t('brainstorm.end'), 'square');

  root.createDiv({ cls: 'mw-status', text: t('brainstorm.target', { title: o.targetTitle }) }).style.padding = '0';
  const input = root.createEl('input', { type: 'text', cls: 'mw-brainstorm-input', attr: { placeholder: t('brainstorm.placeholder'), 'aria-label': t('brainstorm.placeholder') } });
  input.style.fontSize = 'var(--font-ui-larger)';
  input.style.padding = 'var(--size-4-2)';
  const list = root.createEl('ul', { cls: 'mw-brainstorm-list' });
  root.createDiv({ cls: 'mw-status', text: t('brainstorm.hint') }).style.padding = '0';

  let total = session.remainingMs + session.elapsedMs;
  const paint = (): void => {
    const remaining = session.remainingMs;
    total = Math.max(total, remaining + session.elapsedMs);
    timer.setText(formatClock(remaining));
    timer.toggleClass('is-low', remaining <= 10_000);
    arc.setAttribute('stroke-dashoffset', String(RING_C * (1 - (total > 0 ? remaining / total : 0))));
    count.setText(t('brainstorm.count', { count: session.ideaCount }));
    const paused = session.state === 'paused';
    pauseBtn.setAttribute('aria-label', paused ? t('brainstorm.resume') : t('brainstorm.pause'));
    setIcon(pauseBtn, paused ? 'play' : 'pause');
  };

  let pendingText = '';
  const offIdea = session.onIdea((id, level) => {
    const li = list.createEl('li', { cls: 'mw-brainstorm-item', text: pendingText });
    li.style.marginLeft = `${level * 16}px`;
    list.prepend(li);
    paint();
    o.onIdea(id);
  });
  const offTick = session.onTick(paint);
  let finished = false;
  const offEnd = session.onEnd((summary) => {
    if (finished) return;
    finished = true;
    offIdea();
    offTick();
    offEnd();
    root.remove();
    o.onEnd(summary);
  });

  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing must not reach the view's shortcut handler
    if (e.isComposing) return;
    if (session.state === 'paused' && e.key === 'Enter') return;
    pendingText = input.value;
    const r = session.handleKey(e, input.value);
    if (r.handled) {
      e.preventDefault();
      if (r.added) input.value = '';
      paint();
    }
  });
  pauseBtn.addEventListener('click', () => {
    if (session.state === 'paused') session.resume();
    else session.pause();
    paint();
    input.focus();
  });
  moreBtn.addEventListener('click', () => {
    session.extend(60_000);
    input.focus();
  });
  endBtn.addEventListener('click', () => session.end('user'));

  session.start();
  paint();
  input.focus();
  return {
    close: () => {
      if (!finished) session.end('user');
    },
  };
}
