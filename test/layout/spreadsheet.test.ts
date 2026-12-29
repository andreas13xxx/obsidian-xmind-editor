import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { layoutSheetWithWarnings } from '../../src/layout';
import { options, overlappingPairs, sheetOf, T } from './helpers';

describe('spreadsheet cells with sub-topics', () => {
  it('hang them to the right of the cell inside the grid, without a warning', () => {
    const root = T('table', [T('row', [T('cell', [T('c1'), T('c2')])])], { structureClass: 'org.xmind.ui.spreadsheet' });
    const { result, warnings } = layoutSheetWithWarnings(sheetOf(root), options);
    expect(warnings).toEqual([]);
    const cell = result.topics.get('cell')!.rect;
    const c1 = result.topics.get('c1')!.rect;
    const grid = result.grids[0]!.rect;
    expect(c1.x).toBeGreaterThan(cell.x + cell.width);
    expect(c1.x + c1.width).toBeLessThanOrEqual(grid.x + grid.width);
    expect(overlappingPairs(result)).toEqual([]);
  });
});

describe('grid structure', () => {
  const ext = (n: string): Record<string, unknown> => ({ extensions: [{ provider: 'org.xmind.ui.extended-style', content: { 'grid-number-of-columns': n } }] });
  const cells = Array.from({ length: 7 }, (_, i) => T(`c${i}`));
  const root = T('Title', cells, { structureClass: 'org.xmind.ui.grid', extra: ext('3') });
  const { result, warnings } = layoutSheetWithWarnings(sheetOf(root), options);

  it('is known and has no warnings', () => {
    expect(warnings).toEqual([]);
    expect(result.grids[0]?.kind).toBe('grid');
  });

  it('fills rows left to right in the given number of columns', () => {
    const at = (i: number) => result.topics.get(`c${i}`)!.rect;
    expect(at(1).x).toBeGreaterThan(at(0).x);
    expect(at(3).x).toBe(at(0).x);
    expect(at(3).y).toBeGreaterThan(at(0).y);
    expect(result.grids[0]?.lines).toHaveLength(9);
  });

  it('puts the title above the cells and centres it on the grid', () => {
    const title = result.topics.get('Title')!.rect;
    expect(title.y + title.height).toBeCloseTo(result.grids[0]!.lines![0]!.y);
    expect(title.x + title.width / 2).toBeCloseTo(0);
  });

  it('leaves a floating topic where the file puts it', () => {
    const f = T('bar', [], { position: { x: 10, y: 100 } });
    const r = T('Title', cells, { structureClass: 'org.xmind.ui.grid', extra: ext('3') });
    r.children.detached = [f];
    const out = layoutSheetWithWarnings(sheetOf(r), options).result.topics.get('bar')!.rect;
    expect(out.y + out.height / 2).toBeCloseTo(100);
  });
});

describe('grid cell with sub-topics', () => {
  it('hangs them to the right of the cell inside the grid', () => {
    const root = T('Title', [T('a', [T('a1'), T('a2')]), T('b')], { structureClass: 'org.xmind.ui.grid', extra: { extensions: [{ provider: 'org.xmind.ui.extended-style', content: { 'grid-number-of-columns': '2' } }] } });
    const { result, warnings } = layoutSheetWithWarnings(sheetOf(root), options);
    expect(warnings).toEqual([]);
    const a = result.topics.get('a')!.rect;
    const a1 = result.topics.get('a1')!.rect;
    const b = result.topics.get('b')!.rect;
    expect(a1.x).toBeGreaterThan(a.x + a.width);
    expect(a1.x + a1.width).toBeLessThanOrEqual(b.x + 1);
  });
});

describe('spreadsheet as a branch of a map', () => {
  const cell = (t: string): ReturnType<typeof T> => T(t, [], { labels: ['Date'] });
  const table = T('Schedule', [T('r1', [cell('c1')]), T('r2', [cell('c2')])], { structureClass: 'org.xmind.ui.spreadsheet' });
  const root = T('Root', [T('A', [T('a1')]), table, T('B', [T('b1')]), T('C')], { structureClass: 'org.xmind.ui.map.unbalanced' });
  const { result } = layoutSheetWithWarnings(sheetOf(root), options);

  it('does not overlap the other branches', () => {
    expect(overlappingPairs(result)).toEqual([]);
  });

  it('takes its column names from the labels of its cells', () => {
    expect(result.grids[0]?.columns.map((c) => c.title)).toEqual(['Date']);
  });
});

describe('tables of every kind as branches of one map', () => {
  const cell = (t: string, col: string): ReturnType<typeof T> => T(t, [], { labels: [col] });
  const ext = { extensions: [{ provider: 'org.xmind.ui.spreadsheet', content: [{ name: 'columns', content: [{ name: 'column', content: 'A' }] }] }] };
  const root = T('Root', [
    T('tree', [T('mo', [T('9')])], { structureClass: 'org.xmind.ui.treetable.toptitle' }),
    T('list', [T('r1', [cell('x', 'A')])], { structureClass: 'org.xmind.ui.spreadsheet', extra: ext }),
    T('grid', [T('g1'), T('g2'), T('g3')], { structureClass: 'org.xmind.ui.grid' }),
  ], { structureClass: 'org.xmind.ui.map.unbalanced' });
  const { result } = layoutSheetWithWarnings(sheetOf(root), options);

  it('keeps one grid per table', () => {
    expect(result.grids.map((g) => [g.owner, g.kind])).toEqual([['tree', 'tree-table'], ['list', undefined], ['grid', 'grid']]);
  });

  it('reserves room for each of them', () => {
    expect(overlappingPairs(result)).toEqual([]);
  });

  it('draws the branch line to the title of the table', () => {
    for (const id of ['tree', 'list', 'grid']) {
      const title = result.topics.get(id)!.rect;
      const end = result.connectors.find((c) => c.toId === id)!.points.at(-1)!;
      expect(end.y).toBeGreaterThanOrEqual(title.y - 0.5);
      expect(end.y).toBeLessThanOrEqual(title.y + title.height + 0.5);
    }
  });
});

describe('grid without a column count', () => {
  it('uses 2 columns, like XMind 27', () => {
    const root = T('Title', Array.from({ length: 7 }, (_, i) => T(`c${i}`)), { structureClass: 'org.xmind.ui.grid' });
    const { result } = layoutSheetWithWarnings(sheetOf(root), options);
    const at = (i: number) => result.topics.get(`c${i}`)!.rect;
    expect(at(2).x).toBe(at(0).x);
    expect(at(2).y).toBeGreaterThan(at(1).y);
    expect(result.grids[0]?.lines).toHaveLength(8);
  });

  it('makes each column as wide as its widest cell', () => {
    const root = T('Title', [T('a long cell title'), T('b')], { structureClass: 'org.xmind.ui.grid' });
    const lines = layoutSheetWithWarnings(sheetOf(root), options).result.grids[0]!.lines!;
    expect(lines[0]!.width).toBeGreaterThan(lines[1]!.width);
  });
});

describe('spreadsheet column widths', () => {
  const ext = (names: string[]) => ({ extensions: [{ provider: 'org.xmind.ui.spreadsheet', content: [{ name: 'columns', content: names.map((n) => ({ name: 'column', content: n })) }] }] });
  it('fit the column name or the widest cell, and every body cell is outlined', () => {
    const root = T('t', [T('r', [T('a rather long cell text', [], { labels: ['B'] })]), T('s')], { structureClass: 'org.xmind.ui.spreadsheet', extra: ext(['A', 'B']) });
    const grid = layoutSheetWithWarnings(sheetOf(root), options).result.grids[0]!;
    const [a, b] = grid.columns.map((c) => c.rect.width);
    expect(b!).toBeGreaterThan(a!);
    expect(grid.lines).toHaveLength(4);
  });
});
