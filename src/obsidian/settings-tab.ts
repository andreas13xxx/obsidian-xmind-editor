import { PluginSettingTab, Setting } from 'obsidian';
import type { App, Plugin } from 'obsidian';
import { getLang, t } from '../i18n';
import { COMMAND_DEFS, SUPPORTED_STRUCTURES } from './deps';
import type { Keymap } from './deps';
import type { MapWeaverContext } from './host';
import { AUTOSAVE_DELAY_RANGE } from './settings';

export class MapWeaverSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly ctx: MapWeaverContext,
    private readonly keymap: Keymap,
  ) {
    super(app, plugin);
  }

  override display(): void {
    const { containerEl } = this;
    const s = this.ctx.settings;
    containerEl.empty();

    const conflict = s.extensionConflict;
    if (conflict) {
      const box = containerEl.createDiv({ cls: 'callout mw-conflict-warning', attr: { 'data-callout': 'warning' } });
      box.createDiv({ cls: 'callout-title', text: t('settings.title') });
      box.createDiv({ cls: 'callout-content' }).createEl('p', { text: t('settings.conflictWarning', { plugin: conflict.plugin }) });
      new Setting(containerEl).addButton((b) =>
        b.setButtonText(t('settings.conflictDismiss')).onClick(async () => {
          s.extensionConflict = null;
          await this.ctx.saveSettings();
          this.display();
        }),
      );
    }

    new Setting(containerEl).setName(t('settings.saving')).setHeading();
    new Setting(containerEl)
      .setName(t('settings.autosave'))
      .setDesc(t('settings.autosaveDesc'))
      .addToggle((tg) =>
        tg.setValue(s.autosave).onChange(async (v) => {
          s.autosave = v;
          await this.ctx.saveSettings();
        }),
      );
    new Setting(containerEl)
      .setName(t('settings.autosaveDelay'))
      .setDesc(t('settings.autosaveDelayDesc'))
      .addText((tx) =>
        tx.setValue(String(s.autosaveDelayMs)).onChange(async (v) => {
          const n = Number.parseInt(v, 10);
          if (!Number.isFinite(n) || n < AUTOSAVE_DELAY_RANGE.min || n > AUTOSAVE_DELAY_RANGE.max) return; // keep typing; applied once valid
          s.autosaveDelayMs = n;
          await this.ctx.saveSettings();
        }),
      );
    new Setting(containerEl)
      .setName(t('settings.warnExternal'))
      .setDesc(t('settings.warnExternalDesc'))
      .addToggle((tg) =>
        tg.setValue(s.warnOnExternalChange).onChange(async (v) => {
          s.warnOnExternalChange = v;
          await this.ctx.saveSettings();
        }),
      );

    new Setting(containerEl).setName(t('settings.newMaps')).setHeading();
    new Setting(containerEl)
      .setName(t('settings.defaultStructure'))
      .setDesc(t('settings.defaultStructureDesc'))
      .addDropdown((d) => {
        for (const st of SUPPORTED_STRUCTURES) d.addOption(st.id, st.label);
        d.setValue(s.defaultStructure).onChange(async (v) => {
          s.defaultStructure = v;
          await this.ctx.saveSettings();
        });
      });
    new Setting(containerEl).setName(t('settings.brainstormMinutes')).addText((tx) =>
      tx.setValue(String(s.brainstormMinutes)).onChange(async (v) => {
        const n = Number.parseInt(v, 10);
        if (!Number.isFinite(n) || n < 1 || n > 180) return;
        s.brainstormMinutes = n;
        await this.ctx.saveSettings();
      }),
    );

    new Setting(containerEl).setName(t('settings.loadWebFonts')).setDesc(t('settings.loadWebFontsDesc')).addToggle((tg) =>
      tg.setValue(s.loadWebFonts).onChange(async (v) => {
        s.loadWebFonts = v;
        await this.ctx.saveSettings();
      }),
    );

    new Setting(containerEl).setName(t('settings.embeds')).setHeading();
    new Setting(containerEl)
      .setName(t('settings.embedHeight'))
      .setDesc(t('settings.embedHeightDesc'))
      .addText((tx) =>
        tx.setValue(String(s.embedHeight)).onChange(async (v) => {
          const n = Number.parseInt(v, 10);
          if (!Number.isFinite(n) || n < 100 || n > 2000) return;
          s.embedHeight = n;
          await this.ctx.saveSettings();
        }),
      );

    new Setting(containerEl).setName(t('settings.keymap')).setDesc(t('settings.keymapDesc')).setHeading();
    const lang = getLang();
    const table = containerEl.createEl('table', { cls: 'mw-keymap-table' });
    for (const def of COMMAND_DEFS) {
      const row = table.createEl('tr');
      row.createEl('td', { text: def.label[lang] });
      const keys = this.keymap.hotkeysFor(def.id).map((k) => this.keymap.format(k));
      row.createEl('td', { text: keys.length ? keys.join(', ') : t('settings.noKey') }).addClass('mw-keymap-keys');
    }
  }
}
