import { describe, expect, it } from 'vitest';
import { addBoundary, addRelationship, addSummary, createCommandStack, findTopic, setExtendedStyle, setLegendVisible, setMapBackground, setNumbering, numberingTargets, setObjectStyle, setTheme } from '../../src/model';
import { THEME_PRESETS } from '../../src/features/themes';
import { expectUndoRedo, makeWorkbook, sheetOf } from './helpers';

const S = 's1';

describe('sidebar operations', () => {
  it('finds nothing to number for a topic that has no list (so no empty undo entry is made)', () => {
    const wb = makeWorkbook();
    const sheet = sheetOf(wb);
    expect(numberingTargets(sheet, ['a1'], false).map((t) => t.id)).toEqual(['a1']);
    expect(numberingTargets(sheet, ['does-not-exist-as-attached'], false)).toEqual([]);
  });

  it('numbers the selected topic only and removes it again', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, setNumbering(S, ['a1'], { format: 'numeral-arabic', tiered: true }), stack);
    expect(findTopic(sheetOf(wb), 'a1')!.numbering).toMatchObject({ format: 'numeral-arabic', tiered: true });
    expect(findTopic(sheetOf(wb), 'a2')!.numbering).toBeUndefined();
    expect(findTopic(sheetOf(wb), 'a')!.numbering).toBeUndefined();
    expectUndoRedo(wb, setNumbering(S, ['a1'], undefined), stack);
    expect(findTopic(sheetOf(wb), 'a1')!.numbering).toBeUndefined();
  });

  it('numbers the siblings too when asked, and each sibling can be formatted differently afterwards', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, setNumbering(S, ['a1'], { format: 'numeral-arabic', tiered: false }, true), stack);
    expect(findTopic(sheetOf(wb), 'a1')!.numbering?.format).toBe('numeral-arabic');
    expect(findTopic(sheetOf(wb), 'a2')!.numbering?.format).toBe('numeral-arabic');
    expect(findTopic(sheetOf(wb), 'b1')!.numbering).toBeUndefined();
    stack.execute(setNumbering(S, ['a2'], { format: 'numeral-roman', tiered: false }));
    expect(findTopic(sheetOf(wb), 'a1')!.numbering?.format).toBe('numeral-arabic');
    expect(findTopic(sheetOf(wb), 'a2')!.numbering?.format).toBe('numeral-roman');
    expectUndoRedo(wb, setNumbering(S, ['a2'], undefined, true), stack);
    expect(findTopic(sheetOf(wb), 'a1')!.numbering).toBeUndefined();
  });

  it('numbers the main topics when the central topic is selected', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    stack.execute(setNumbering(S, ['r'], { format: 'numeral-arabic', tiered: false }, true));
    expect(findTopic(sheetOf(wb), 'r')!.numbering).toBeUndefined();
    expect(findTopic(sheetOf(wb), 'a')!.numbering?.format).toBe('numeral-arabic');
  });

  it('styles a boundary, a summary and a relationship', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const b = addBoundary(S, 'a');
    stack.execute(b);
    const sm = addSummary(S, 'a', { start: 0, end: 1 });
    stack.execute(sm);
    const rel = addRelationship(S, { end1Id: 'b', end2Id: 'c' });
    stack.execute(rel);
    expectUndoRedo(wb, setObjectStyle(S, { kind: 'boundary', ownerId: 'a', id: b.boundaryId }, { 'line-color': '#ff0000', 'shape-class': 'org.xmind.boundaryShape.rect' }), stack);
    expect(findTopic(sheetOf(wb), 'a')!.boundaries[0]!.style!.properties['line-color']).toBe('#ff0000');
    expectUndoRedo(wb, setObjectStyle(S, { kind: 'summary', ownerId: 'a', id: sm.summaryId }, { 'shape-class': 'org.xmind.summaryShape.square' }), stack);
    expectUndoRedo(wb, setObjectStyle(S, { kind: 'relationship', id: rel.relationshipId }, { 'line-pattern': 'dash' }), stack);
    expect(sheetOf(wb).relationships[0]!.style!.properties['line-pattern']).toBe('dash');
    expectUndoRedo(wb, setObjectStyle(S, { kind: 'relationship', id: rel.relationshipId }, { 'line-pattern': null }), stack);
  });

  it('sets the columns of a grid in the extended style and keeps other values', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expectUndoRedo(wb, setExtendedStyle(S, ['a'], 'grid-number-of-columns', '4'), stack);
    expectUndoRedo(wb, setExtendedStyle(S, ['a'], 'grid-cell-fill-pattern', 'none'), stack);
    const exts = findTopic(sheetOf(wb), 'a')!.extra['extensions'] as Array<{ provider: string; content: Record<string, string> }>;
    expect(exts).toHaveLength(1);
    expect(exts[0]!.content).toEqual({ 'grid-number-of-columns': '4', 'grid-cell-fill-pattern': 'none' });
    stack.execute(setExtendedStyle(S, ['a'], 'grid-number-of-columns', undefined));
    expect(exts[0]!.content).not.toHaveProperty('grid-number-of-columns');
  });

  it('sets and removes the map background without a theme', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    expect(sheetOf(wb).theme).toBeUndefined();
    expectUndoRedo(wb, setMapBackground(S, '#112233'), stack);
    expect(sheetOf(wb).theme?.roles['map']?.properties['svg:fill']).toBe('#112233');
    stack.execute(setMapBackground(S, undefined));
    expect(sheetOf(wb).theme?.roles['map']?.properties['svg:fill']).toBeUndefined();
  });

  it('shows and hides the legend and keeps its other data', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    sheetOf(wb).extra['legend'] = { position: { x: 1, y: 2 } };
    expectUndoRedo(wb, setLegendVisible(S, true), stack);
    expect(sheetOf(wb).extra['legend']).toEqual({ position: { x: 1, y: 2 }, visibility: 'visible' });
    stack.execute(setLegendVisible(S, false));
    expect((sheetOf(wb).extra['legend'] as { visibility: string }).visibility).toBe('hidden');
  });

  it('sets and removes the theme', () => {
    const wb = makeWorkbook();
    const stack = createCommandStack(wb);
    const preset = THEME_PRESETS[0]!;
    stack.execute(setTheme(S, preset.theme));
    expect(sheetOf(wb).theme?.id).toBe(preset.theme.id);
    stack.undo();
    expect(sheetOf(wb).theme).toBeUndefined();
    stack.redo();
    stack.execute(setTheme(S, undefined));
    expect(sheetOf(wb).theme).toBeUndefined();
  });
});
