import { describe, expect, it } from 'vitest';
import { layoutSheet, layoutSheetWithWarnings } from '../../src/layout';
import { options, overlappingPairs, sheetOf, T } from './helpers';

const TABLE = 'org.xmind.ui.treetable.toptitle';
const TIMELINE_H = 'org.xmind.ui.timeline.sided.horizontal';

describe('tree table (title at the left)', () => {
  it('puts the title in a column as high as the table, the cells to its right', () => {
    const root = T('title', [T('a', [T('a1'), T('a2')]), T('b')], { structureClass: 'org.xmind.ui.treetable' });
    const r = layoutSheet(sheetOf(root), options);
    const g = (id: string) => r.topics.get(id)!.rect;
    const body = g('a').height + g('b').height;
    expect(g('title').height).toBeCloseTo(body, 5);
    expect(g('a').x).toBeCloseTo(g('title').x + g('title').width, 5);
    expect(g('a').y).toBeCloseTo(g('title').y, 5);
    expect(overlappingPairs(r)).toEqual([]);
  });
});

describe('tree table (title on top)', () => {
  // two rows under a blank cell, one row with a chain of two cells
  const root = () => T('title', [
    T('blank', [T('r1', [T('r1b', [], { customWidth: 200 })], { customWidth: 100 }), T('r2')], { structureClass: TABLE }),
    T('x', [T('y')]),
  ], { structureClass: TABLE });

  it('puts every depth in its own column and the children of a topic in rows', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const g = (id: string) => r.topics.get(id)!.rect;
    expect(g('blank').x).toBe(g('x').x); // column 0
    expect(g('r1').x).toBeCloseTo(g('blank').x + g('blank').width, 5); // column 1 starts where column 0 ends
    expect(g('r2').y).toBeGreaterThan(g('r1').y); // rows below each other
    expect(g('blank').height).toBeCloseTo(g('r1').height + g('r2').height, 5); // a topic spans the rows of its children
    expect(g('r1').y).toBeCloseTo(g('blank').y, 5);
  });

  it('uses the widest customWidth as column width; leaves reach the right edge', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const g = (id: string) => r.topics.get(id)!.rect;
    expect(g('r1').width).toBe(100);
    expect(g('r1b').width).toBe(200);
    const table = r.grids[0]!.rect;
    expect(g('r2').x + g('r2').width).toBeCloseTo(table.x + table.width, 5);
    expect(g('y').x + g('y').width).toBeCloseTo(table.x + table.width, 5);
  });

  it('title bar spans the table, rows do not overlap, and the grid is marked as a tree table', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const t = r.topics.get('title')!.rect;
    expect(t.width).toBeCloseTo(r.grids[0]!.rect.width, 5);
    expect(r.grids[0]!.kind).toBe('tree-table');
    expect(overlappingPairs(r)).toEqual([]);
    expect(r.connectors).toHaveLength(0);
  });
});

describe('horizontal timeline (sided)', () => {
  const root = () => T('head', [
    T('a', [T('a1', [T('a2')], { structureClass: 'org.xmind.ui.org-chart.up' })]),
    T('b', [T('b1', [], { structureClass: 'org.xmind.ui.org-chart.down' })]),
    T('c'),
  ], { structureClass: TIMELINE_H });

  it('alternates the stops above and below the axis, first one above, left to right', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const cyOf = (id: string) => r.topics.get(id)!.rect.y + r.topics.get(id)!.rect.height / 2;
    const cxOf = (id: string) => r.topics.get(id)!.rect.x + r.topics.get(id)!.rect.width / 2;
    const axisY = cyOf('head');
    expect(cyOf('a')).toBeLessThan(axisY);
    expect(cyOf('b')).toBeGreaterThan(axisY);
    expect(cyOf('c')).toBeLessThan(axisY);
    expect(cxOf('a')).toBeLessThan(cxOf('b'));
    expect(cxOf('b')).toBeLessThan(cxOf('c'));
  });

  it('hangs the children of a stop beyond it, on the same side', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const rect = (id: string) => r.topics.get(id)!.rect;
    expect(rect('a1').y + rect('a1').height).toBeLessThanOrEqual(rect('a').y); // above the upper stop
    expect(rect('a2').y + rect('a2').height).toBeLessThanOrEqual(rect('a1').y); // its own child further out
    expect(rect('b1').y).toBeGreaterThanOrEqual(rect('b').y + rect('b').height); // below the lower stop
    expect(overlappingPairs(r)).toEqual([]);
  });

  it('draws the axis in the colour of the last stop, with a dot and arrow per stop', () => {
    const r = layoutSheet(sheetOf(root()), options);
    const axis = r.connectors.find((c) => c.fixed && !c.marks)!;
    expect(axis.toId).toBe('c');
    expect(axis.points[0]!.y).toBe(axis.points[1]!.y);
    expect(r.connectors.filter((c) => c.marks).map((c) => c.toId)).toEqual(['a', 'b', 'c']);
  });
});

describe('a floating topic with its own timeline', () => {
  it('lays its items out as a column below it (not as a logic chart)', () => {
    const root = T('root', []);
    const head = T('head', [T('i1'), T('i2')], { structureClass: 'org.xmind.ui.timeline.through.vertical', position: { x: 300, y: 0 } });
    root.children.detached.push(head);
    const r = layoutSheet(sheetOf(root), options);
    const x = (id: string) => r.topics.get(id)!.rect.x + r.topics.get(id)!.rect.width / 2;
    expect(x('i1')).toBeCloseTo(x('head'), 5);
    expect(x('i2')).toBeCloseTo(x('head'), 5);
    expect(r.topics.get('i2')!.rect.y).toBeGreaterThan(r.topics.get('i1')!.rect.y);
  });

  it('keeps the side of the head for the children of the items', () => {
    const root = T('root', []);
    const head = T('head', [T('i1', [T('note')])], { structureClass: 'org.xmind.ui.timeline.through.vertical', position: { x: -300, y: 0 } });
    root.children.detached.push(head);
    const r = layoutSheet(sheetOf(root), options);
    expect(r.topics.get('note')!.rect.x).toBeLessThan(r.topics.get('i1')!.rect.x);
  });
});

describe('fishbone', () => {
  it('lists the subtopics below the spine bottom-up, the mirror image of the bones above', () => {
    const root = T('head', [T('up', [T('u1'), T('u2')]), T('down', [T('d1'), T('d2')])], { structureClass: 'org.xmind.ui.fishbone.leftHeaded' });
    const r = layoutSheet(sheetOf(root), options);
    const y = (id: string) => r.topics.get(id)!.rect.y;
    expect(y('u1')).toBeLessThan(y('u2'));
    expect(y('d2')).toBeLessThan(y('d1'));
  });
});

describe('fishbone sub-topics', () => {
  it('hang on the bone between the spine and the main topic, pointing away from the head', () => {
    const root = T('head', [T('up', [T('u1'), T('u2')])], { structureClass: 'org.xmind.ui.fishbone.leftHeaded' });
    const r = layoutSheet(sheetOf(root), options);
    const spineY = r.topics.get('head')!.rect.y + r.topics.get('head')!.rect.height / 2;
    const up = r.topics.get('up')!.rect;
    for (const id of ['u1', 'u2']) {
      const c = r.topics.get(id)!.rect;
      expect(c.y + c.height).toBeLessThan(spineY);
      expect(c.y).toBeGreaterThan(up.y + up.height);
    }
    const stub = r.connectors.find((x) => x.toId === 'u1')!;
    expect(stub.points).toHaveLength(2);
    expect(stub.points[0]!.y).toBeCloseTo(stub.points[1]!.y, 5); // level
    // leftHeaded: the bone runs right, so the stub starts on the bone and ends at the sub-topic to its right
    expect(stub.points[1]!.x).toBeGreaterThan(stub.points[0]!.x);
  });
});

describe('fishbone with many bones', () => {
  for (const id of ['org.xmind.ui.fishbone.rightHeaded', 'org.xmind.ui.fishbone.leftHeaded']) {
    it(`${id}: sub-topics of different bones do not overlap`, () => {
      const bones = ['a', 'b', 'c', 'd', 'e'].map((n) => T(n, [T(`${n}1 a rather long sub-topic title`, [T(`${n}11`)]), T(`${n}2`)]));
      const r = layoutSheet(sheetOf(T('head', bones, { structureClass: id })), options);
      expect(overlappingPairs(r)).toEqual([]);
    });
  }
});

describe('review fixes', () => {
  it('timeline stop: a child without own structure keeps its grandchildren apart from it', () => {
    const root = T('head', [T('a', [T('a1', [T('a2')])])], { structureClass: TIMELINE_H });
    const r = layoutSheet(sheetOf(root), options);
    expect(overlappingPairs(r)).toEqual([]);
    expect(r.topics.get('a2')!.rect.x).toBeGreaterThan(r.topics.get('a1')!.rect.x);
  });

  it('fishbone: a boundary on a lower bone surrounds the topics it covers after the order flips', () => {
    const down = T('down', [T('d1'), T('d2'), T('d3')]);
    down.boundaries.push({ id: 'b', range: { start: 0, end: 0 }, extra: {} });
    const root = T('head', [T('up'), down], { structureClass: 'org.xmind.ui.fishbone.leftHeaded' });
    const r = layoutSheet(sheetOf(root), options);
    const b = r.boundaries.find((x) => x.id === 'b')!.rect;
    const d1 = r.topics.get('d1')!.rect;
    expect(b.y).toBeLessThanOrEqual(d1.y);
    expect(b.y + b.height).toBeGreaterThanOrEqual(d1.y + d1.height);
  });

  it('tree table warns about parts it cannot show', () => {
    const cell = T('c');
    cell.children.callout.push(T('call'));
    const root = T('t', [cell], { structureClass: TABLE });
    const sheet = sheetOf(root);
    const w = layoutSheetWithWarnings(sheet, options).warnings;
    expect(w.some((m) => m.includes('not shown'))).toBe(true);
  });
});

describe('tree tables inside another structure', () => {
  it('keeps the grid lines of every table, not only the last one', () => {
    const table = (name: string) => T(name, [T(`${name}-a`, [T(`${name}-a1`)]), T(`${name}-b`)], { structureClass: TABLE });
    const r = layoutSheet(sheetOf(T('plan', [table('mo'), table('di'), table('mi')], { structureClass: 'org.xmind.ui.org-chart.down' })), options);
    expect(r.grids.map((g) => g.owner)).toEqual(['mo', 'di', 'mi']);
    // every table has 3 cells (a, a1, b)
    expect(r.grids.map((g) => g.lines?.length)).toEqual([3, 3, 3]);
    expect(overlappingPairs(r)).toEqual([]);
  });
});

describe('cells of a table under a main topic', () => {
  it('are subtopics; under the central topic the first column is main topics', () => {
    const inner = T('mo', [T('mo-a', [T('mo-a1')])], { structureClass: TABLE });
    const nested = layoutSheet(sheetOf(T('plan', [inner], { structureClass: 'org.xmind.ui.org-chart.down' })), options);
    expect(nested.topics.get('mo-a')?.role).toBe('sub');
    const top = layoutSheet(sheetOf(T('title', [T('x', [T('y')])], { structureClass: TABLE })), options);
    expect(top.topics.get('x')?.role).toBe('main');
  });
});

describe('align by level', () => {
  const style = { id: 'st', properties: { 'alignment-by-level': 'actived' }, extra: {} };
  const root = (on: boolean) => T('root', [T('short', [T('a'), T('a-longer-one')]), T('a much longer main topic', [T('b')]), T('third')], on ? { style } : {});

  it('makes the topics of one level and side equally wide and keeps the text at the edge', () => {
    const r = layoutSheet(sheetOf(root(true)), options);
    const g = (id: string) => r.topics.get(id)!;
    expect(g('short').rect.width).toBeCloseTo(g('a much longer main topic').rect.width, 5);
    expect(g('a').rect.width).toBeCloseTo(g('a-longer-one').rect.width, 5);
    expect(g('short').alignStart).toBe(true);
    expect(overlappingPairs(r)).toEqual([]);
  });

  it('leaves the widths alone when the sheet does not ask for it', () => {
    const r = layoutSheet(sheetOf(root(false)), options);
    expect(r.topics.get('short')!.rect.width).toBeLessThan(r.topics.get('a much longer main topic')!.rect.width);
  });
});
