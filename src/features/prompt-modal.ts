import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import { t } from '../i18n';

/** Small text prompt (rename sheet, relationship title). Enter confirms, Esc cancels. */
export class PromptModal extends Modal {
  private done = false;

  constructor(
    app: App,
    private readonly heading: string,
    private readonly initial: string,
    private readonly onSubmit: (value: string) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText(this.heading);
    const input = this.contentEl.createEl('input', { type: 'text', cls: 'mw-prompt-input' });
    input.value = this.initial;
    input.style.width = '100%';
    const submit = (): void => {
      this.done = true;
      this.onSubmit(input.value);
      this.close();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    row.createEl('button', { text: t('editor.ok'), cls: 'mod-cta' }).addEventListener('click', submit);
    row.createEl('button', { text: t('editor.cancel') }).addEventListener('click', () => this.close());
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  }

  override onClose(): void {
    this.contentEl.empty();
    void this.done;
  }
}
