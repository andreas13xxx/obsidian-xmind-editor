import { PluginSettingTab } from 'obsidian';
import type { App, Plugin, SettingDefinitionItem } from 'obsidian';
import { getLang, t } from '../i18n';
import { COMMAND_DEFS, SUPPORTED_STRUCTURES } from './deps';
import type { Keymap } from './deps';
import type { MapWeaverContext } from './host';
import { AUTOSAVE_DELAY_RANGE } from './settings';
import type { MapWeaverSettings } from './settings';

type SettingKey = Exclude<keyof MapWeaverSettings, 'keymapOverrides' | 'extensionConflict'>;

function rangeCheck(min: number, max: number): (v: number) => string | undefined {
  return (v) => (Number.isFinite(v) && v >= min && v <= max ? undefined : `${min} – ${max}`);
}

export class MapWeaverSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly ctx: MapWeaverContext,
    private readonly keymap: Keymap,
  ) {
    super(app, plugin);
  }

  override getControlValue(key: string): unknown {
    return this.ctx.settings[key as SettingKey];
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    (this.ctx.settings as unknown as Record<string, unknown>)[key] = value;
    await this.ctx.saveSettings();
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const s = this.ctx.settings;
    const lang = getLang();
    const structures: Record<string, string> = {};
    for (const st of SUPPORTED_STRUCTURES) structures[st.id] = st.label;
    return [
      {
        type: 'group',
        items: [
          {
            name: t('settings.title'),
            visible: () => !!s.extensionConflict,
            render: (setting) => {
              const c = s.extensionConflict;
              if (!c) return;
              setting
                .setName(t('settings.title'))
                .setDesc(t('settings.conflictWarning', { plugin: c.plugin }))
                .addButton((b) =>
                  b.setButtonText(t('settings.conflictDismiss')).onClick(async () => {
                    s.extensionConflict = null;
                    await this.ctx.saveSettings();
                    this.update();
                  }),
                );
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('settings.saving'),
        items: [
          { name: t('settings.autosave'), desc: t('settings.autosaveDesc'), control: { type: 'toggle', key: 'autosave' } },
          {
            name: t('settings.autosaveDelay'),
            desc: t('settings.autosaveDelayDesc'),
            control: { type: 'number', key: 'autosaveDelayMs', min: AUTOSAVE_DELAY_RANGE.min, max: AUTOSAVE_DELAY_RANGE.max, validate: rangeCheck(AUTOSAVE_DELAY_RANGE.min, AUTOSAVE_DELAY_RANGE.max) },
          },
          { name: t('settings.warnExternal'), desc: t('settings.warnExternalDesc'), control: { type: 'toggle', key: 'warnOnExternalChange' } },
        ],
      },
      {
        type: 'group',
        heading: t('settings.newMaps'),
        items: [
          { name: t('settings.defaultStructure'), desc: t('settings.defaultStructureDesc'), control: { type: 'dropdown', key: 'defaultStructure', options: structures } },
          { name: t('settings.brainstormMinutes'), control: { type: 'number', key: 'brainstormMinutes', min: 1, max: 180, validate: rangeCheck(1, 180) } },
          { name: t('settings.loadWebFonts'), desc: t('settings.loadWebFontsDesc'), control: { type: 'toggle', key: 'loadWebFonts' } },
        ],
      },
      {
        type: 'group',
        heading: t('settings.embeds'),
        items: [{ name: t('settings.embedHeight'), desc: t('settings.embedHeightDesc'), control: { type: 'number', key: 'embedHeight', min: 100, max: 2000, validate: rangeCheck(100, 2000) } }],
      },
      {
        type: 'group',
        heading: t('settings.keymap'),
        items: COMMAND_DEFS.map((def) => {
          const keys = this.keymap.hotkeysFor(def.id).map((k) => this.keymap.format(k));
          return { name: def.label[lang], desc: keys.length ? keys.join(', ') : t('settings.noKey') };
        }),
      },
    ];
  }
}
