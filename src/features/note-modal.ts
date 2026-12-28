import { Modal, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import { t } from '../i18n';
import { fillNoteHtml, fillNotePlain, noteHtmlToPlain, sanitizeNoteHtml } from './note-html';

export interface NoteValue {
  plain?: string;
  html?: string;
}

/**
 * Note editor: plain text with simple rich text (bold, italic, bullet list) in a contenteditable.
 * An empty result removes the note (onSubmit(undefined)). Mod+Enter saves, Esc cancels.
 */
export class NoteModal extends Modal {
  constructor(
    app: App,
    private readonly initial: NoteValue | undefined,
    private readonly onSubmit: (note: NoteValue | undefined) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    const doc = this.contentEl.ownerDocument;
    this.titleEl.setText(t('editor.noteTitle'));
    const bar = this.contentEl.createDiv({ cls: 'mw-note-toolbar' });
    const editor = this.contentEl.createDiv({ cls: 'mw-note-editor' });
    editor.contentEditable = 'true';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    if (this.initial?.html) fillNoteHtml(editor, this.initial.html, doc);
    else if (this.initial?.plain) fillNotePlain(editor, this.initial.plain, doc);

    const cmd = (label: string, icon: string, command: string): void => {
      const b = bar.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label, type: 'button' } });
      setIcon(b, icon);
      // mousedown keeps the selection inside the editor.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      // execCommand is deprecated but is the only built-in way to format a contenteditable on all targets.
      b.addEventListener('click', () => {
        editor.focus();
        (doc as unknown as { execCommand(c: string): boolean }).execCommand(command);
      });
    };
    cmd(t('editor.noteBold'), 'bold', 'bold');
    cmd(t('editor.noteItalic'), 'italic', 'italic');
    cmd(t('editor.noteList'), 'list', 'insertUnorderedList');

    const save = (): void => {
      const html = sanitizeNoteHtml(editor.innerHTML, doc);
      const plain = noteHtmlToPlain(html, doc).replace(/\s+$/, '');
      if (!plain.trim()) this.onSubmit(undefined);
      else {
        const rich = /<(b|strong|i|em|u|s|strike|del|ul|ol|li)\b/i.test(html);
        this.onSubmit(rich ? { plain, html } : { plain });
      }
      this.close();
    };
    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        save();
      }
    });
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    row.createEl('button', { text: t('editor.save'), cls: 'mod-cta' }).addEventListener('click', save);
    row.createEl('button', { text: t('editor.cancel') }).addEventListener('click', () => this.close());
    window.setTimeout(() => editor.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
