export interface ExtensionConflict {
  /** Display name of the other plugin (or its view type when the plugin is unknown). */
  plugin: string;
  viewType: string;
}

export interface MapWeaverSettings {
  autosave: boolean;
  autosaveDelayMs: number;
  warnOnExternalChange: boolean;
  /** structureClass of the central topic in new maps. */
  defaultStructure: string;
  brainstormMinutes: number;
  /** Embed height in px when the embed gives none. */
  embedHeight: number;
  /** Load known open fonts (Arvo, Montserrat, …) from Google Fonts when a map uses them. Off by default. */
  loadWebFonts: boolean;
  /** commandId -> hotkeys, overrides DEFAULT_KEYMAP for the in-view keyboard handler. */
  keymapOverrides: Record<string, string[]>;
  /** Set when another plugin owned the .xmind extension and was replaced. */
  extensionConflict: ExtensionConflict | null;
}

export const DEFAULT_SETTINGS: Readonly<MapWeaverSettings> = {
  autosave: true,
  autosaveDelayMs: 1000,
  warnOnExternalChange: true,
  defaultStructure: 'org.xmind.ui.map.unbalanced',
  brainstormMinutes: 5,
  embedHeight: 400,
  loadWebFonts: false,
  keymapOverrides: {},
  extensionConflict: null,
};

export const AUTOSAVE_DELAY_RANGE = { min: 200, max: 60000 } as const;

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Merges stored data over the defaults; wrong types and out-of-range numbers fall back to defaults. */
export function normalizeSettings(raw: unknown): MapWeaverSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const overrides: Record<string, string[]> = {};
  if (r.keymapOverrides && typeof r.keymapOverrides === 'object') {
    for (const [k, v] of Object.entries(r.keymapOverrides as Record<string, unknown>)) {
      if (Array.isArray(v) && v.every((x) => typeof x === 'string')) overrides[k] = v;
    }
  }
  const c = r.extensionConflict as Partial<ExtensionConflict> | null | undefined;
  return {
    autosave: bool(r.autosave, DEFAULT_SETTINGS.autosave),
    autosaveDelayMs: num(r.autosaveDelayMs, DEFAULT_SETTINGS.autosaveDelayMs, AUTOSAVE_DELAY_RANGE.min, AUTOSAVE_DELAY_RANGE.max),
    warnOnExternalChange: bool(r.warnOnExternalChange, DEFAULT_SETTINGS.warnOnExternalChange),
    defaultStructure: typeof r.defaultStructure === 'string' && r.defaultStructure ? r.defaultStructure : DEFAULT_SETTINGS.defaultStructure,
    brainstormMinutes: num(r.brainstormMinutes, DEFAULT_SETTINGS.brainstormMinutes, 1, 180),
    embedHeight: num(r.embedHeight, DEFAULT_SETTINGS.embedHeight, 100, 2000),
    loadWebFonts: bool(r.loadWebFonts, DEFAULT_SETTINGS.loadWebFonts),
    keymapOverrides: overrides,
    extensionConflict: c && typeof c.plugin === 'string' && typeof c.viewType === 'string' ? { plugin: c.plugin, viewType: c.viewType } : null,
  };
}
