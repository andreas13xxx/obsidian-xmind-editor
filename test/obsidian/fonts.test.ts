// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import { WEB_FONTS, loadWebFonts, missingWebFonts, parseFontFaces, usedFamilies } from '../../src/obsidian/fonts';

vi.mock('obsidian', () => ({
  requestUrl: vi.fn(async () => ({
    text: "@font-face { font-family: 'Montserrat'; font-style: normal; font-weight: 400; src: url(https://x/m.woff2) format('woff2'); }",
  })),
}));

describe('web fonts', () => {
  it('reads the first families of a rendered svg', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('font-family', '"Arvo", sans-serif');
    svg.appendChild(t);
    expect(usedFamilies(svg)).toEqual(expect.arrayContaining(['arvo', 'sans-serif']));
  });

  it('only knows open fonts', () => {
    expect(WEB_FONTS['avenir']).toBeUndefined();
    expect(missingWebFonts(['avenir', 'sans-serif'])).toEqual([]);
  });

  it('parses font-face rules', () => {
    const css = "@font-face { font-family: 'Arvo'; font-style: normal; font-weight: 400; src: url(https://x/a.woff2) format('woff2'); unicode-range: U+0000-00FF; }";
    expect(parseFontFaces(css)).toEqual([
      { family: 'Arvo', style: 'normal', weight: '400', src: "url(https://x/a.woff2) format('woff2')", unicodeRange: 'U+0000-00FF' },
    ]);
  });

  describe('loading', () => {
    const doc = document as unknown as { fonts?: unknown };
    const g = globalThis as Record<string, unknown>;
    const oldFonts = doc.fonts;
    const oldFace = g.FontFace;
    afterEach(() => {
      doc.fonts = oldFonts;
      g.FontFace = oldFace;
    });
    const stub = (loaded: unknown[]): unknown[] => {
      const added: unknown[] = [];
      doc.fonts = { add: (f: unknown) => added.push(f), load: async () => loaded };
      g.FontFace = class {
        constructor(public family: string) {}
      };
      return added;
    };

    it('requests each font once and adds its faces', async () => {
      const added = stub([{}]);
      vi.mocked(requestUrl).mockClear();
      expect(await loadWebFonts(['arvo'])).toBe(true);
      expect(await loadWebFonts(['arvo'])).toBe(false);
      expect(requestUrl).toHaveBeenCalledTimes(1);
      expect(added.length).toBe(1);
    });

    it('tries again after a failed download', async () => {
      stub([{}]);
      vi.mocked(requestUrl).mockRejectedValueOnce(new Error('offline'));
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await loadWebFonts(['lato'])).toBe(false);
      expect(await loadWebFonts(['lato'])).toBe(true);
      err.mockRestore();
    });
  });
});
