import { de, en } from './strings';
import type { StringKey } from './strings';

export type { StringKey } from './strings';
export type UiLang = 'en' | 'de';

let current: UiLang = 'en';

/**
 * Picks the UI language from the sources Obsidian offers: `moment.locale()` first, then the
 * `language` entry of localStorage, then the browser language. Anything but German is English.
 */
export function detectLang(src: { momentLocale?: string | undefined; stored?: string | null | undefined; navigatorLanguage?: string | undefined } = {}): UiLang {
  for (const c of [src.momentLocale, src.stored, src.navigatorLanguage]) {
    if (c && c.trim()) return c.toLowerCase().startsWith('de') ? 'de' : 'en';
  }
  return 'en';
}

export function setLang(lang: UiLang): void {
  current = lang;
}

export function getLang(): UiLang {
  return current;
}

/** Translates a key; `{name}` placeholders are replaced from `vars`. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const table: Record<StringKey, string> = current === 'de' ? de : en;
  let s = table[key] ?? en[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
