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
