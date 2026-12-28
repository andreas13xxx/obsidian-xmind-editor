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
  /** Enter / blur commit; Tab commits with followUp "child". */
  onCommit(text: string, followUp?: 'child'): void;
  onCancel(): void;
}

export interface InlineEditorHandle {
  /** Cancels the edit (Escape semantics). */
  close(): void;
  /** Commits the current text, as when the field loses focus. */
  commit(): void;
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
    close: () => finish(() => o.onCancel()),
    commit: () => finish(() => o.onCommit(value())),
    get isOpen() {
      return open;
    },
  };
}
