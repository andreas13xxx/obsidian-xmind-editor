// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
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

  it('requests each font once and adds its faces', async () => {
    const added: unknown[] = [];
    (document as unknown as { fonts: unknown }).fonts = { add: (f: unknown) => added.push(f), load: async () => [{}] };
    (globalThis as Record<string, unknown>).FontFace = class {
      constructor(public family: string) {}
    };
    vi.mocked(requestUrl).mockClear();
    expect(await loadWebFonts(['montserrat'])).toBe(true);
    expect(await loadWebFonts(['montserrat'])).toBe(false);
    expect(requestUrl).toHaveBeenCalledTimes(1);
    expect(added.length).toBe(1);
  });
});
