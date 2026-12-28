// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { WEB_FONTS, loadWebFonts, missingWebFonts, usedFamilies } from '../../src/obsidian/fonts';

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

  it('adds one stylesheet link per font, once', async () => {
    await loadWebFonts(['montserrat']);
    await loadWebFonts(['montserrat']);
    expect(document.head.querySelectorAll('link[href*="Montserrat"]').length).toBe(1);
  });
});
