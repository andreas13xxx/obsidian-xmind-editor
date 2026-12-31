import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from '../../src/i18n';
import { isHiddenStructure, pickerStructure, structureName, variantName } from '../../src/i18n/structures';
import { SUPPORTED_STRUCTURES } from '../../src/layout';

afterEach(() => setLang('en'));

describe('structure names', () => {
  it('has a German name for every structure', () => {
    setLang('de');
    for (const s of SUPPORTED_STRUCTURES) expect(structureName(s.id, s.label), s.id).not.toBe(s.label === 'Grid' || s.label === 'Matrix' ? '' : s.label);
  });

  it('keeps the English name in English', () => {
    setLang('en');
    expect(structureName('org.xmind.ui.map', 'Map')).toBe('Map');
  });
});

describe('structure variants', () => {
  it('names every structure the picker lists, in both languages, without repeating the kind', () => {
    for (const lang of ['en', 'de'] as const) {
      setLang(lang);
      for (const s of SUPPORTED_STRUCTURES) {
        if (isHiddenStructure(s.id)) continue;
        const name = variantName(s.id, s.label);
        expect(name, s.id).not.toBe('');
        expect(name.includes('('), `${s.id}: ${name}`).toBe(false);
      }
    }
  });

  it('hides only structures that are drawn like another one', () => {
    for (const s of SUPPORTED_STRUCTURES) {
      if (isHiddenStructure(s.id)) expect(isHiddenStructure(pickerStructure(s.id))).toBe(false);
    }
  });
});

describe('hidden structures', () => {
  it('are laid out exactly like the structure the picker shows instead', async () => {
    const { STRUCTURE_DEFS } = await import('../../src/layout/engines');
    const spec = (id: string) => STRUCTURE_DEFS.find((d) => d.id === id)?.spec;
    for (const s of SUPPORTED_STRUCTURES) {
      if (!isHiddenStructure(s.id)) continue;
      expect(spec(s.id), s.id).toBeDefined();
      expect(spec(s.id), s.id).toEqual(spec(pickerStructure(s.id)));
    }
  });
});
