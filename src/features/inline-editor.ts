import { css } from './dom';

export interface InlineEditorOptions {
  /** Positioned element the editor is added to (the canvas). */
  host: HTMLElement;
  /** Box of the topic in host pixels. */
  box: { left: number; top: number; width: number; height: number };
  text: string;
  /** Replace the title with this text and put the caret behind it. */
  initialText?: string;
  selectAll?: boolean;
  fontSizePx: number;
  /** Look of the topic's own text: the editor then sits on the text itself, without a box. */
  look?: { fontFamily: string; fontWeight: string; fontStyle: string; color: string; align: 'left' | 'center' | 'right'; lineHeightPx: number; decoration: string };
  /** Enter / blur commit; Tab commits with followUp "child". */
  onCommit(text: string, followUp?: 'child'): void;
  onCancel(): void;
  /** Called after every change of the text (the topic can grow while typing). */
  onInput?(text: string): void;
}

export interface InlineEditorHandle {
  /** Cancels the edit (Escape semantics). */
  close(): void;
  /** Commits the current text, as when the field loses focus. */
  commit(): void;
  /** Moves the editor to a new text box (the topic was laid out again). */
  place(box: { left: number; top: number; width: number; height: number }, lineHeightPx?: number): void;
  readonly isOpen: boolean;
}

/**
 * contenteditable div over a topic. Enter commits, Shift+Enter inserts a line break, Esc cancels,
 * leaving the field commits. IME composition is respected (Enter during composition does nothing).
 */
export function openInlineEditor(o: InlineEditorOptions): InlineEditorHandle {
  const doc = o.host.ownerDocument;
  const ed = o.host.createDiv({ cls: 'mw-inline-editor' });
  // plaintext-only keeps pasted markup out; browsers without it fall back to "true" and we read innerText.
  ed.setAttribute('contenteditable', 'plaintext-only');
  if (ed.contentEditable !== 'plaintext-only') ed.setAttribute('contenteditable', 'true');
  ed.setAttribute('role', 'textbox');
  ed.setAttribute('aria-multiline', 'true');
  css(ed, {
    left: `${o.box.left}px`,
    top: `${o.box.top}px`,
    'min-width': `${o.box.width}px`,
    'min-height': `${o.box.height}px`,
    'font-size': `${Math.max(10, o.fontSizePx)}px`,
  });
  if (o.look) {
    const l = o.look;
    ed.classList.add('mw-inline-editor-inplace');
    // the box grows around the anchor point of the text (left edge, middle or right edge)
    const anchorX = l.align === 'center' ? o.box.left + o.box.width / 2 : l.align === 'right' ? o.box.left + o.box.width : o.box.left;
    css(ed, {
      left: `${anchorX}px`,
      transform: l.align === 'center' ? 'translateX(-50%)' : l.align === 'right' ? 'translateX(-100%)' : 'none',
      'font-family': l.fontFamily,
      'font-weight': l.fontWeight,
      'font-style': l.fontStyle,
      'text-decoration': l.decoration,
      color: l.color,
      'caret-color': l.color,
      'text-align': l.align,
      'line-height': `${l.lineHeightPx}px`,
    });
  }
  ed.textContent = o.initialText ?? o.text;

  let open = true;
  const finish = (fn: () => void): void => {
    if (!open) return;
    open = false;
    ed.remove();
    fn();
  };
  const value = (): string => (ed.innerText ?? ed.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\n+$/, '');

  ed.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the view's keyboard handler must not see typing
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      finish(() => o.onCommit(value()));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      finish(() => o.onCommit(value(), 'child'));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(() => o.onCancel());
    }
  });
  if (o.onInput) ed.addEventListener('input', () => o.onInput?.(value()));
  ed.addEventListener('pointerdown', (e) => e.stopPropagation());
  ed.addEventListener('blur', () => finish(() => o.onCommit(value())));

  ed.focus();
  const sel = doc.getSelection();
  if (sel) {
    const range = doc.createRange();
    range.selectNodeContents(ed);
    if (!(o.selectAll && o.initialText === undefined)) range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return {
    place: (box, lineHeightPx) => {
      if (!open) return;
      const align = o.look?.align ?? 'left';
      css(ed, { left: `${align === 'center' ? box.left + box.width / 2 : align === 'right' ? box.left + box.width : box.left}px`, top: `${box.top}px`, 'min-width': `${box.width}px`, 'min-height': `${box.height}px`, ...(lineHeightPx ? { 'line-height': `${lineHeightPx}px` } : {}) });
    },
    close: () => finish(() => o.onCancel()),
    commit: () => finish(() => o.onCommit(value())),
    get isOpen() {
      return open;
    },
  };
}
