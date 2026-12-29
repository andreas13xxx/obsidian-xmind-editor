import { Notice, getLanguage, moment } from 'obsidian';
import type { Plugin } from 'obsidian';
import { detectLang, getLang, setLang, t } from '../i18n';
import { COMMAND_DEFS, Keymap, commandLabel } from './deps';
import { registerEmbeds } from './embed';
import type { ExportKind } from './export';
import { EXTENSION, VIEW_TYPE } from './host';
import type { MapWeaverContext } from './host';
import { createNewMap } from './new-map';
import { MapWeaverSettingTab } from './settings-tab';
import { normalizeSettings } from './settings';
import type { MapWeaverSettings } from './settings';
import { currentOwner, takeOverExtension } from './takeover';
import type { PluginInfo, ViewRegistryLike } from './takeover';
import { MindMapView } from './view';

interface AppInternals {
  viewRegistry?: ViewRegistryLike;
  plugins?: { plugins?: Record<string, { manifest?: { id?: string; name?: string } } | undefined> };
}

/** Everything Map Weaver registers with Obsidian. Called once from `onload`. */
export async function setupPlugin(plugin: Plugin): Promise<void> {
  const settings: MapWeaverSettings = normalizeSettings(await plugin.loadData());
  setLang(
    detectLang({
      momentLocale: typeof moment?.locale === 'function' ? moment.locale() : undefined,
      stored: getLanguage(),
      navigatorLanguage: navigator.language,
    }),
  );

  const keymap = new Keymap({ overrides: settings.keymapOverrides });
  const noticed = new Set<string>();
  const ctx: MapWeaverContext = {
    app: plugin.app,
    plugin,
    settings,
    keymap,
    saveSettings: () => plugin.saveData(settings),
    noticeOnce(key, message) {
      if (noticed.has(key)) return;
      noticed.add(key);
      new Notice(message, 10_000);
    },
  };

  plugin.addSettingTab(new MapWeaverSettingTab(plugin.app, plugin, ctx, keymap));
  plugin.registerView(VIEW_TYPE, (leaf) => new MindMapView(leaf, ctx));

  registerExtension(ctx);
  plugin.registerEvent(plugin.app.workspace.on('layout-change', () => reclaimExtension(ctx)));
  plugin.app.workspace.onLayoutReady(() => reclaimExtension(ctx));

  registerEmbeds(ctx);
  registerCommands(ctx);
  plugin.addRibbonIcon('network', t('ribbon.newMap'), () => void createNewMap(ctx));

  // Obsidian waits for these tasks on quit: unsaved edits are written before the window closes.
  plugin.registerEvent(
    plugin.app.workspace.on('quit', (tasks) => {
      for (const leaf of plugin.app.workspace.getLeavesOfType(VIEW_TYPE)) {
        const view = leaf.view;
        if (view instanceof MindMapView) tasks.add(() => view.flush());
      }
    }),
  );
}

function pluginInfos(ctx: MapWeaverContext): PluginInfo[] {
  const list = (ctx.app as unknown as AppInternals).plugins?.plugins ?? {};
  const out: PluginInfo[] = [];
  for (const [id, p] of Object.entries(list)) {
    if (id === ctx.plugin.manifest.id) continue;
    out.push({ id, name: p?.manifest?.name ?? id });
  }
  return out;
}

/**
 * Registers `.xmind` for our view. When another plugin already owns the extension its registration is
 * removed first; the user gets a Notice now and a warning in the settings.
 */
function registerExtension(ctx: MapWeaverContext): void {
  const registry = (ctx.app as unknown as AppInternals).viewRegistry;
  const result = takeOverExtension(registry, EXTENSION, VIEW_TYPE, pluginInfos(ctx));
  if (result.previousViewType) {
    const name = result.previousPlugin ?? result.previousViewType;
    ctx.settings.extensionConflict = { plugin: name, viewType: result.previousViewType };
    void ctx.saveSettings();
    ctx.noticeOnce('takeover', result.blocked ? t('notice.takeoverFailed', { plugin: name }) : t('notice.takeover', { plugin: name }));
    if (result.blocked) {
      console.error('[map-weaver] another plugin owns .xmind and could not be replaced:', result.previousViewType);
      return;
    }
  } else if (ctx.settings.extensionConflict) {
    // The other plugin is gone: the warning is obsolete.
    ctx.settings.extensionConflict = null;
    void ctx.saveSettings();
  }
  try {
    ctx.plugin.registerExtensions([EXTENSION], VIEW_TYPE);
  } catch (e) {
    console.error('[map-weaver] registering .xmind failed', e);
    ctx.noticeOnce('register-failed', t('notice.takeoverFailed', { plugin: String(e instanceof Error ? e.message : e) }));
  }
}

/**
 * Another plugin that unloads removes the `.xmind` registration, ours included (Obsidian unregisters by
 * extension). Re-register when the extension is free again.
 */
function reclaimExtension(ctx: MapWeaverContext): void {
  const registry = (ctx.app as unknown as AppInternals).viewRegistry;
  if (!registry) return;
  const owner = currentOwner(registry, EXTENSION);
  if (owner === VIEW_TYPE) return;
  if (!owner) {
    try {
      ctx.plugin.registerExtensions([EXTENSION], VIEW_TYPE);
    } catch (e) {
      console.error('[map-weaver] re-registering .xmind failed', e);
    }
    return;
  }
  registerExtension(ctx);
}

function registerCommands(ctx: MapWeaverContext): void {
  const { plugin } = ctx;
  const activeView = (): MindMapView | null => plugin.app.workspace.getActiveViewOfType(MindMapView);

  plugin.addCommand({ id: 'new-mind-map', name: t('cmd.newMap'), icon: 'network', callback: () => void createNewMap(ctx) });

  /** Command that is only available while one of our views is the active view. */
  const inView = (id: string, name: string, run: (v: MindMapView) => void, extra: { icon?: string; hotkeys?: { modifiers: ('Mod' | 'Shift' | 'Alt')[]; key: string }[] } = {}): void => {
    plugin.addCommand({
      id,
      name,
      ...(extra.icon ? { icon: extra.icon } : {}),
      ...(extra.hotkeys ? { hotkeys: extra.hotkeys } : {}),
      checkCallback: (checking) => {
        const v = activeView();
        if (!v) return false;
        if (!checking) run(v);
        return true;
      },
    });
  };

  inView('save', t('cmd.save'), (v) => void v.saveNow(true), { icon: 'save', hotkeys: [{ modifiers: ['Mod'], key: 's' }] });
  const exp = (kind: ExportKind, key: 'cmd.exportPng' | 'cmd.exportSvg' | 'cmd.exportMarkdown'): void =>
    inView(`export-${kind}`, t(key), (v) => void v.exportAs(kind), { icon: 'download' });
  exp('png', 'cmd.exportPng');
  exp('svg', 'cmd.exportSvg');
  exp('markdown', 'cmd.exportMarkdown');
  inView('toggle-brainstorm', t('cmd.brainstorm'), (v) => v.toggleBrainstorm(), { icon: 'lightbulb' });
  inView('open-gantt', t('toolbar.gantt'), (v) => v.openGantt(), { icon: 'gantt-chart' });
  inView('toggle-outline', t('toolbar.outline'), (v) => v.toggleOutline(), { icon: 'list-tree' });
  inView('zoom-in', t('cmd.zoomIn'), (v) => v.zoomBy(1.25));
  inView('zoom-out', t('cmd.zoomOut'), (v) => v.zoomBy(0.8));
  inView('zoom-reset', t('cmd.zoomReset'), (v) => v.zoomReset());
  inView('fit', t('cmd.fit'), (v) => v.fit(), { icon: 'maximize' });

  // All editor commands of the keymap, so users can bind keys in Obsidian's Hotkeys settings.
  // No default hotkeys here: the view applies the keymap itself while the map has focus.
  for (const def of COMMAND_DEFS) {
    inView(def.id, commandLabel(def.id, getLang()), (v) => void v.runEditorCommand(def.id));
  }
}
