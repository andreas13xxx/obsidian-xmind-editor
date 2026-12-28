import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import { t } from '../i18n';
import type { ConflictChoice } from '../obsidian/save-controller';

/**
 * Shown when the file changed on disk while the editor holds unsaved edits. Closing the dialog without
 * a choice (Esc) resolves as `null`: nothing is written or replaced, the editor stays in the conflict
 * state and the next save asks again.
 */
export class ConflictModal extends Modal {
  private chosen = false;

  constructor(
    app: App,
    private readonly fileName: string,
    private readonly onResolve: (choice: ConflictChoice | null) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText(t('conflict.title'));
    this.contentEl.createEl('p', { text: t('conflict.body', { name: this.fileName }) });
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    const add = (label: string, choice: ConflictChoice, cta = false): void => {
      row.createEl('button', { text: label, cls: cta ? 'mod-cta' : '' }).addEventListener('click', () => {
        this.chosen = true;
        this.close();
        this.onResolve(choice);
      });
    };
    add(t('conflict.keepMine'), 'keep-mine', true);
    add(t('conflict.loadTheirs'), 'load-theirs');
    add(t('conflict.saveCopy'), 'save-copy');
  }

  override onClose(): void {
    this.contentEl.empty();
    if (!this.chosen) this.onResolve(null);
  }
}
