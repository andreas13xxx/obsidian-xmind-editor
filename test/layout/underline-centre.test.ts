import { describe, expect, it } from 'vitest';
import { layoutSheet } from '../../src/layout';
import { options, sheetOf, T, cy } from './helpers';

const underlined = { ...options, measure: (t: { title: string }) => ({ width: 20 + 8 * t.title.length, height: 30, underline: t.title.startsWith('U') }) };

/** The bottom edge of a child is where its branch line ends. */
const lineY = (r: ReturnType<typeof layoutSheet>, id: string): number => {
  const p = r.topics.get(id)!;
  return p.rect.y + p.rect.height;
};

describe('branch lines end centred on the parent (XMind)', () => {
  it('two underlined sub-topics: their underlines are level around the parent middle', () => {
    const r = layoutSheet(sheetOf(T('root', [T('Haupt', [T('U1'), T('U2')])])), underlined);
    const mid = (lineY(r, 'U1') + lineY(r, 'U2')) / 2;
    expect(mid).toBeCloseTo(cy(r.topics.get('Haupt')!), 5);
  });

  it('one underlined sub-topic: its underline is level with the parent middle', () => {
    const r = layoutSheet(sheetOf(T('root', [T('Haupt', [T('U1')])])), underlined);
    expect(lineY(r, 'U1')).toBeCloseTo(cy(r.topics.get('Haupt')!), 5);
  });

  it('boxed sub-topics stay centred by their middle', () => {
    const r = layoutSheet(sheetOf(T('root', [T('Haupt', [T('B1')])])), underlined);
    expect(cy(r.topics.get('B1')!)).toBeCloseTo(cy(r.topics.get('Haupt')!), 5);
  });
});
