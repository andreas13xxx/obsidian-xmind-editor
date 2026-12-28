import { describe, expect, it } from 'vitest';
import { pickSheet, parseEmbedSize, sheetFromSubpath } from '../../src/obsidian/embed';
import { uniquePath } from '../../src/obsidian/export';
import type { Workbook } from '../../src/model/index';

describe('parseEmbedSize', () => {
  it('uses the default height', () => {
    expect(parseEmbedSize({}, 400)).toEqual({ height: 400 });
  });
  it('reads |400 as height', () => {
    expect(parseEmbedSize({ alt: '400' }, 300)).toEqual({ height: 400 });
    expect(parseEmbedSize({ alt: 'My map|250' }, 300)).toEqual({ height: 250 });
  });
  it('reads |600x300', () => {
    expect(parseEmbedSize({ alt: '600x300' }, 400)).toEqual({ width: 600, height: 300 });
  });
  it('accepts width/height attributes', () => {
    expect(parseEmbedSize({ width: '500' }, 400)).toEqual({ height: 500 });
    expect(parseEmbedSize({ width: '500', height: '200' }, 400)).toEqual({ width: 500, height: 200 });
  });
  it('ignores text that is not a size', () => {
    expect(parseEmbedSize({ alt: 'caption' }, 400)).toEqual({ height: 400 });
  });
});

describe('sheet selection', () => {
  const wb = { sheets: [{ id: 'a', title: 'First' }, { id: 'b', title: 'Second Sheet' }], activeSheetId: 'b' } as unknown as Workbook;
  it('decodes the subpath', () => {
    expect(sheetFromSubpath('#Second%20Sheet')).toBe('Second Sheet');
    expect(sheetFromSubpath('#100%')).toBe('100%');
    expect(sheetFromSubpath('')).toBeUndefined();
  });
  it('picks by title, case-insensitive, and reports a missing one', () => {
    expect(pickSheet(wb, 'second sheet')).toMatchObject({ missing: false, sheet: { id: 'b' } });
    expect(pickSheet(wb, 'nope')).toMatchObject({ missing: true, sheet: { id: 'a' } });
    expect(pickSheet(wb, undefined)).toMatchObject({ missing: false, sheet: { id: 'b' } });
  });
});

describe('uniquePath', () => {
  it('adds a counter until free', () => {
    const taken = new Set(['dir/m.png', 'dir/m 1.png']);
    expect(uniquePath((p) => taken.has(p), 'dir', 'm', 'png')).toBe('dir/m 2.png');
    expect(uniquePath(() => false, '/', 'm', 'png')).toBe('m.png');
  });
});
