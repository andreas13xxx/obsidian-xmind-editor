import { afterEach, describe, expect, it } from 'vitest';
import { detectLang, setLang, t } from '../../src/i18n';
import { de, en } from '../../src/i18n/strings';

afterEach(() => setLang('en'));

describe('i18n', () => {
  it('detects German from moment, then localStorage, then the browser', () => {
    expect(detectLang({ momentLocale: 'de' })).toBe('de');
    expect(detectLang({ momentLocale: 'de-at' })).toBe('de');
    expect(detectLang({ momentLocale: 'fr', stored: 'de' })).toBe('en');
    expect(detectLang({ stored: 'de' })).toBe('de');
    expect(detectLang({ navigatorLanguage: 'de-DE' })).toBe('de');
    expect(detectLang({})).toBe('en');
  });

  it('translates and substitutes placeholders', () => {
    expect(t('notice.saved', { name: 'a' })).toBe('Saved "a"');
    setLang('de');
    expect(t('notice.saved', { name: 'a' })).toBe('„a“ gespeichert');
    expect(t('cmd.newMap')).toBe('Neue Mind Map');
  });

  it('German has the same placeholders as English for every key', () => {
    const ph = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(ph(de[k]), k).toEqual(ph(en[k]));
      expect(de[k].length, k).toBeGreaterThan(0);
    }
  });
});
