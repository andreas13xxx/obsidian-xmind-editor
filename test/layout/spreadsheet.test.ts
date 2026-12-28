import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../src/format';
import { layoutSheetWithWarnings } from '../../src/layout';
import { options, overlappingPairs, sheetOf, T } from './helpers';
import { describeFixtures } from '../helpers/fixtures';

describeFixtures(['Stimmungsverfolger einer Woche'], 'spreadsheet structure', () => {
  const wb = readWorkbook(new Uint8Array(readFileSync('test/fixtures/Stimmungsverfolger einer Woche.xmind')));
  const sheet = wb.sheets[0]!;
  const { result, warnings } = layoutSheetWithWarnings(sheet, options);

  it('has no warnings and no overlap', () => {
    expect(warnings).toEqual([]);
    expect(overlappingPairs(result)).toEqual([]);
  });

  it('builds seven columns and five rows', () => {
    expect(result.grid?.columns.map((c) => c.title)).toEqual(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']);
    expect(result.grid?.rows).toHaveLength(5);
  });

  it('puts a cell into the column named by its label', () => {
    const row = sheet.rootTopic.children.attached[2]!;
    const cell = row.children.attached.find((c) => c.title === 'Nichts Schlimmes!')!;
    const col = result.grid!.columns.find((c) => c.title === 'Freitag')!;
    const r = result.topics.get(cell.id)!.rect;
    expect(r.x).toBeGreaterThanOrEqual(col.rect.x);
    expect(r.x + r.width).toBeLessThanOrEqual(col.rect.x + col.rect.width);
  });

  it('keeps every cell inside its row', () => {
    for (const row of result.grid!.rows) {
      const owner = sheet.rootTopic.children.attached.find((t) => t.id === row.topicId)!;
      for (const cell of owner.children.attached) {
        const r = result.topics.get(cell.id)!.rect;
        expect(r.y).toBeGreaterThanOrEqual(row.rect.y);
        expect(r.y + r.height).toBeLessThanOrEqual(row.rect.y + row.rect.height);
      }
    }
  });
});

describe('spreadsheet cells with sub-topics', () => {
  it('hang them to the right of the cell inside the grid, without a warning', () => {
    const root = T('table', [T('row', [T('cell', [T('c1'), T('c2')])])], { structureClass: 'org.xmind.ui.spreadsheet' });
    const { result, warnings } = layoutSheetWithWarnings(sheetOf(root), options);
    expect(warnings).toEqual([]);
    const cell = result.topics.get('cell')!.rect;
    const c1 = result.topics.get('c1')!.rect;
    const grid = result.grid!.rect;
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
    expect(result.grid?.kind).toBe('grid');
  });

  it('fills rows left to right in the given number of columns', () => {
    const at = (i: number) => result.topics.get(`c${i}`)!.rect;
    expect(at(1).x).toBeGreaterThan(at(0).x);
    expect(at(3).x).toBe(at(0).x);
    expect(at(3).y).toBeGreaterThan(at(0).y);
    expect(result.grid?.lines).toHaveLength(9);
  });

  it('puts the title above the cells and centres it on the grid', () => {
    const title = result.topics.get('Title')!.rect;
    expect(title.y + title.height).toBeCloseTo(result.topics.get('c0')!.rect.y);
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
    expect(result.grid?.columns.map((c) => c.title)).toEqual(['Date']);
  });
});
